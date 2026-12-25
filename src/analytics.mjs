import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Router, json, urlencoded } from 'express';
import { z } from 'zod';

const enabledCookie='__Host-tmc-ga4-choice';
const age=180*86400_000;
const cookie={httpOnly:true,secure:true,sameSite:'lax',path:'/'};
const decision=z.strictObject({choice:z.enum(['allow','analytics','decline'])});
const receiptPattern=/^v1\.(\d{13})\.([0-9a-f-]{36})\.([123])\.([a-f0-9]{64})$/;
const origin='https://www.themoralcoalition.org';
const portal='https://portal.themoralcoalition.org';

const fixedPages=new Set(['/','/our-mission','/our-team','/10-moral-points','/apply','/events','/media',
  '/event-galleries','/blog','/privacy-policy','/terms-conditions']);
export function analyticsPath(page){
  if(fixedPages.has(page.path)&&page.path===page.id)return page.path;
  const group=page.article?'article':page.id.startsWith('/blog/category/')?'category':'page';
  const id=createHash('sha256').update(page.id).digest('hex').slice(0,20);
  return '/'+group+'/'+id;
}

export function analyticsCampaigns(config=''){
  return [...new Set(config.split(',').map(name=>name.trim()).filter(name=>/^[a-z0-9][a-z0-9_-]{0,39}$/.test(name)))].slice(0,50);
}

function verification(receipt,key){
  const match=typeof receipt==='string'&&receipt.length<180&&receipt.match(receiptPattern);
  if(!match||key.length<32||Math.abs(Date.now()-Number(match[1]))>600_000||!z.uuid().safeParse(match[2]).success)return null;
  const signable=receipt.slice(0,-65);
  const signature=createHmac('sha256',key).update('tmc-analytics-verification-v1\n'+signable).digest();
  if(!timingSafeEqual(Buffer.from(match[4],'hex'),signature))return null;
  return {id:createHash('sha256').update('verification:'+match[2]).digest('hex'),verification:{
    '1':'membership','2':'newsletter','3':'standalone-newsletter'
  }[match[3]]};
}

export function registerAnalyticsPreferences(app,{enabled,receiptKey,store,countryLookup}){
  function preference(req){
    if(req.get('sec-gpc')==='1')return {choice:'blocked'};
    const values=(req.get('cookie')??'').split(';').map(value=>value.trim());

    // Only the configured direct Caddy ingress may make the geographic decision.
    const direct=req.get('x-tmc-geo-client-ip');
    const proxied=req.get('cf-ray')||req.get('cf-connecting-ip')||req.get('via');
    const country=!proxied&&direct&&direct===req.ip?countryLookup?.(direct):undefined;
    if(values.includes(enabledCookie+'=decline'))return {choice:'decline',explicit:true};
    if(values.includes(enabledCookie+'=analytics'))return {choice:'allow',explicit:true,ads:false};
    if(values.includes(enabledCookie+'=measure'))return {choice:'allow',explicit:true,ads:true};
    // Existing analytics-only grants stay analytics-only outside verified US traffic.
    if(values.includes(enabledCookie+'=allow'))return {choice:'allow',explicit:true,ads:country==='US'};
    if(country==='US')return {choice:'allow',automatic:true,ads:true};
    return {choice:'decline',offer:Boolean(country)};
  }
  const available=req=>enabled&&req.secure&&req.get('host')?.toLowerCase()===new URL(origin).host;
  const router=Router();
  app.use('/analytics',router);
  router.use((req,res,next)=>{
    res.set({'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'});
    if(!available(req))return res.sendStatus(404);
    next();
  });
  router.get('/consent',(req,res)=>res.json(preference(req)));
  const requireOrigin=expected=>(req,res,next)=>req.get('origin')===expected?next():res.sendStatus(403);
  router.post('/consent',requireOrigin(origin),json({limit:'1kb',strict:true}),(req,res)=>{
    const change=decision.safeParse(req.body);
    if(!req.is('application/json')||!change.success)return res.sendStatus(400);
    const selected=req.get('sec-gpc')==='1'?'blocked':change.data.choice;
    res.cookie(enabledCookie,selected==='blocked'?'decline':selected==='allow'?'measure':selected,{...cookie,maxAge:age});
    return res.json({choice:selected==='analytics'?'allow':selected,
      explicit:selected!=='blocked',ads:selected==='allow'});
  });
  router.post('/verification',requireOrigin(portal),urlencoded({extended:false,limit:'1kb',parameterLimit:1}),(req,res)=>{
    const result=verification(req.body?.receipt,receiptKey);
    if(!result)return res.sendStatus(400);
    const setting=preference(req);
    if(setting.choice!=='allow'||!setting.explicit||!store.claimAnalyticsEvent(result.id,Date.now()))return res.sendStatus(204);
    res.removeHeader('X-Frame-Options');
    res.set({
      'Referrer-Policy':'no-referrer',
      'Content-Security-Policy':"default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors "+portal+
        "; script-src 'self' https://www.googletagmanager.com; img-src https://*.google-analytics.com https://*.googletagmanager.com; connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com"
    });
    const standalone=result.verification==='standalone-newsletter';
    return res.type('html').send('<!doctype html><html lang="en"><meta charset="utf-8"><title>'+
      (standalone?'Newsletter subscription':'Membership application')+'</title><script src="/analytics.js" data-ga-path="'+
      (standalone?'/newsletter-signup':'/apply')+'" data-verification="'+result.verification+'" defer></script></html>');
  });
  router.use((_req,res)=>res.sendStatus(404));
  return available;
}
