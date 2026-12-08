import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';

export const measurementId='G-ZEL3RRECJP';
const origin='https://www.themoralcoalition.org';
const portalOrigin='https://portal.themoralcoalition.org';
const choiceCookie='__Host-tmc-analytics-choice';
const clientCookie='__Host-tmc-analytics-client';
const sessionCookie='__Host-tmc-analytics-session';
const consentAge=180*86400_000;
const sessionAge=30*60_000;
const receiptWindow=10*60_000;
const cookieOptions={httpOnly:true,secure:true,sameSite:'lax',path:'/'};
const paths=['/','/our-mission','/our-team','/10-moral-points','/apply','/events','/media','/event-galleries','/blog',
  '/blog/post','/blog/category','/privacy-policy','/terms-conditions','/404','/page'];
const referrers={
  internal:origin,google:'https://www.google.com',bing:'https://www.bing.com',
  facebook:'https://www.facebook.com',instagram:'https://www.instagram.com',linkedin:'https://www.linkedin.com'
};
const browserBase={id:z.uuid(),page:z.enum(paths)};
const browserEvent=z.discriminatedUnion('name',[
  z.strictObject({...browserBase,name:z.literal('page_view'),
    referrer:z.enum([...Object.keys(referrers),'other']).optional()}),
  z.strictObject({...browserBase,name:z.literal('donation_link_clicked')}),
  z.strictObject({...browserBase,name:z.literal('site_engagement'),engagement:z.int().min(1000).max(1_800_000)})
]);
const consentChoice=z.strictObject({ choice:z.enum(['allow','decline']) });
const verificationEvent=z.strictObject({ receipt:z.string().max(180) });
const receiptPattern=/^v1\.(\d{13})\.([0-9a-f-]{36})\.([12])\.([a-f0-9]{64})$/;
const sessionPattern=/^\d{10}$/;
const clientPattern=/^\d{9,10}\.\d{10}$/;
const signature=(key,data)=>createHmac('sha256',key).update('tmc-analytics-verification-v1\n'+data).digest();
const transientHash=value=>createHash('sha256').update(value).digest('hex');

function readReceipt(receipt,key,now){
  const match=receipt.match(receiptPattern);
  if(!match||key.length<32||Math.abs(now-Number(match[1]))>receiptWindow||!z.uuid().safeParse(match[2]).success)return null;
  const signable=receipt.slice(0,-65);
  if(!timingSafeEqual(Buffer.from(match[4],'hex'),signature(key,signable)))return null;
  return {id:match[2],subscribed:match[3]==='2'};
}

function cookies(req){
  const values=new Map();
  for(const cookie of (req.get('cookie')??'').split(';')){
    const position=cookie.indexOf('=');
    if(position===-1)continue;
    const name=cookie.slice(0,position).trim();
    if(!values.has(name))values.set(name,cookie.slice(position+1).trim());
  }
  return values;
}
const optedIn=(req,values)=>req.get('sec-gpc')!=='1'&&values.get(choiceCookie)==='allow';

export function analyticsPath(page){
  if(page.id==='/error404')return '/404';
  if(page.article)return '/blog/post';
  if(page.id.startsWith('/blog/category/'))return '/blog/category';
  return paths.includes(page.path)?page.path:'/page';
}

function deviceCategory(agent){
  const category=/iPad|Tablet|Android(?!.*Mobile)/i.test(agent)?'tablet':
    /Mobile|iPhone|Android/i.test(agent)?'mobile':'desktop';
  const operating_system=/iPhone|iPad|iPod/i.test(agent)?'iOS':/Android/i.test(agent)?'Android':
    /Windows/i.test(agent)?'Windows':/CrOS/i.test(agent)?'Chrome OS':
    /Macintosh|Mac OS/i.test(agent)?'Macintosh':/Linux/i.test(agent)?'Linux':undefined;
  const browser=/Edg(?:e|A|iOS)?\//.test(agent)?'Edge':/OPR\//.test(agent)?'Opera':
    /Firefox\/|FxiOS\//.test(agent)?'Firefox':/Chrome\/|CriOS\//.test(agent)?'Chrome':
    /Safari\//.test(agent)?'Safari':undefined;
  // Google validates model and browser together. Keep the model generic rather than collecting hardware details.
  return {category,operating_system,browser:browser??'Unspecified',model:'Unspecified'};
}

export function registerAnalytics(app,{mode,secret='',receiptKey='',store,fetcher=fetch}){
  const enabled=mode==='production'&&/^[A-Za-z0-9_-]{16,150}$/.test(secret);
  const available=req=>enabled&&req.get('host')?.toLowerCase()===new URL(origin).host&&req.secure;
  const endpoint=new URL('https://www.google-analytics.com/mp/collect');
  if(enabled)endpoint.search=new URLSearchParams({measurement_id:measurementId,api_secret:secret});
  const router=Router();
  const requests=new Map();
  let pending=0;

  function overLimit(req){
    const now=Date.now();
    if(requests.size>=2000)for(const [key,value] of requests)if(value.until<=now)requests.delete(key);
    let record=requests.get(req.ip);
    if(!record||record.until<=now){
      if(requests.size>=2000&&!record)return true;
      record={until:now+60_000,hits:0};
      requests.set(req.ip,record);
    }
    return ++record.hits>120;
  }

  function track(req,res,page,names,{referrer,engagement=1}={}){
    if(!available(req)||pending>=16)return;
    const values=cookies(req);
    const clientId=values.get(clientCookie);
    if(!optedIn(req,values)||!clientPattern.test(clientId??''))return;
    const previous=values.get(sessionCookie);
    const sessionId=sessionPattern.test(previous??'')?Number(previous):Math.floor(Date.now()/1000);
    res.cookie(sessionCookie,String(sessionId),{...cookieOptions,maxAge:sessionAge});
    const events=names.map(name=>({name,params:{session_id:sessionId,engagement_time_msec:engagement,
      page_location:origin+page,page_referrer:referrer&&referrers[referrer]}}));
    pending++;
    void Promise.resolve().then(()=>fetcher(endpoint,{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(5500),
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({client_id:clientId,consent:{ad_user_data:'DENIED',ad_personalization:'DENIED'},
        device:deviceCategory(req.get('user-agent')??''),events})
    })).then(async response=>{
      if(!response.ok)console.error('GA4 collection returned HTTP',response.status);
      await response.body?.cancel();
    }).catch(()=>console.error('GA4 collection unavailable')).finally(()=>{pending--;});
  }

  app.use('/analytics',router);
  router.use((req,res,next)=>{
    res.set({'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'});
    if(!available(req))return res.sendStatus(404);
    if(overLimit(req))return res.sendStatus(429);
    next();
  });
  router.get('/consent',(req,res)=>{
    const values=cookies(req);
    const choice=values.get(choiceCookie);
    if(req.get('sec-gpc')==='1'){
      res.clearCookie(clientCookie,cookieOptions).clearCookie(sessionCookie,cookieOptions);
      return res.json({choice:'blocked'});
    }
    const valid=choice==='allow'&&clientPattern.test(values.get(clientCookie)??'');
    return res.json({choice:valid?'allow':choice==='decline'?'decline':null});
  });
  router.post('/consent',(req,res)=>{
    if(req.get('origin')!==origin)return res.sendStatus(403);
    const update=consentChoice.safeParse(req.body);
    if(!req.is('application/json')||!update.success)return res.sendStatus(400);
    const choice=req.get('sec-gpc')==='1'?'decline':update.data.choice;
    const existing=cookies(req);
    res.cookie(choiceCookie,choice,{...cookieOptions,maxAge:consentAge});
    if(choice==='allow'){
      const prior=existing.get(clientCookie);
      const id=optedIn(req,existing)&&clientPattern.test(prior??'')?prior:
        randomInt(100_000_000,9_999_999_999)+'.'+Math.floor(Date.now()/1000);
      res.cookie(clientCookie,id,{...cookieOptions,maxAge:consentAge});
    }else{
      res.clearCookie(clientCookie,cookieOptions).clearCookie(sessionCookie,cookieOptions);
    }
    return res.json({choice:req.get('sec-gpc')==='1'?'blocked':choice});
  });
  router.post('/event',(req,res)=>{
    if(req.get('origin')!==origin)return res.sendStatus(403);
    const event=browserEvent.safeParse(req.body);
    if(!req.is('application/json')||!event.success)return res.sendStatus(400);
    const {id,name,page}=event.data;
    const client=cookies(req);
    if(optedIn(req,client)&&clientPattern.test(client.get(clientCookie)??'')&&
      store.claimAnalyticsEvent(transientHash('web:'+name+':'+id),Date.now())){
      track(req,res,page,[name],event.data);
    }
    return res.sendStatus(204);
  });
  function verificationCors(req,res,next){
    res.vary('Origin');
    if(req.get('origin')!==portalOrigin)return res.sendStatus(403);
    res.set({'Access-Control-Allow-Origin':portalOrigin,'Access-Control-Allow-Credentials':'true'});
    next();
  }
  router.options('/verification',verificationCors,(_req,res)=>res.set({
    'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type'
  }).sendStatus(204));
  router.post('/verification',verificationCors,(req,res)=>{
    const input=verificationEvent.safeParse(req.body);
    const now=Date.now();
    if(!req.is('application/json')||!input.success)return res.sendStatus(400);
    const receipt=readReceipt(input.data.receipt,receiptKey,now);
    if(!receipt)return res.sendStatus(400);
    // The receipt is single-use even if the visitor declines analytics.
    if(store.claimAnalyticsEvent(transientHash('verification:'+receipt.id),now)){
      const names=['membership_application_completed'];
      if(receipt.subscribed)names.push('newsletter_subscription_confirmed');
      track(req,res,'/apply',names);
    }
    return res.sendStatus(204);
  });
  router.use((_req,res)=>res.sendStatus(404));
  return {available,trackContact:(req,res)=>track(req,res,'/',['contact_submission_completed'])};
}
