import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { request as httpRequest } from 'node:http';
import { test } from 'node:test';
import { load } from 'cheerio';
import { createWebsite } from '../server.mjs';

const site='https://www.themoralcoalition.org';
const portal='https://portal.themoralcoalition.org';
const key='website-analytics-integration-key-testing';
const secret='not-a-real-measurement-secret';
const baseHeaders={Host:'www.themoralcoalition.org','X-Forwarded-Proto':'https'};
const mockResponse=async()=>Response.json({items:[]});

async function serve(t,options){
 const website=createWebsite({editorKey:key,fetcher:mockResponse,...options});
 const server=website.app.listen(0,'127.0.0.1');
 await once(server,'listening');
 t.after(async()=>{
  await new Promise(resolve=>server.close(resolve));
  website.store.close();
 });
 return 'http://127.0.0.1:'+server.address().port;
}

function forwardedFetch(url,{method='GET',headers={},body}={}){
 return new Promise((resolve,reject)=>{
  const outgoing=httpRequest(url,{method,headers},incoming=>{
   const chunks=[];
   incoming.on('data',bytes=>chunks.push(bytes));
   incoming.on('end',()=>{
    const headers=new Headers();
    for(let i=0;i<incoming.rawHeaders.length;i+=2)headers.append(incoming.rawHeaders[i],incoming.rawHeaders[i+1]);
    const status=incoming.statusCode;
    resolve(new Response(status===204?null:Buffer.concat(chunks),{status,headers}));
   });
   incoming.on('error',reject);
  });
  outgoing.on('error',reject);
  outgoing.end(body);
 });
}

function receipt(subscribed,at=Date.now()){
 const data=['v1',at,randomUUID(),subscribed?'2':'1'].join('.');
 const signature=createHmac('sha256',key).update('tmc-analytics-verification-v1\n'+data).digest('hex');
 return data+'.'+signature;
}

test('GA4 honors consent, rejects untrusted fields and collects each real conversion once',async t=>{
 const calls=[];
 const base=await serve(t,{mode:'production',analyticsSecret:secret,
  delivery:{siteKey:'fixture',verify:async token=>token==='test-verification'},
  analyticsFetcher:async(url,options)=>{
    calls.push({url:String(url),headers:options.headers,payload:JSON.parse(options.body)});
    return new Response(null,{status:204});
  }});
 let cookie='';
 const request=(path,{body,requestOrigin=site,headers={},method=body?'POST':'GET'}={})=>forwardedFetch(base+path,{
   method,headers:{...baseHeaders,Origin:requestOrigin,Cookie:cookie,Referer:site+'/apply?private=applicant@example.test',
     ...headers,...(body?{'Content-Type':'application/json'}:{})},body:JSON.stringify(body)
 });
 const remember=response=>{
   cookie=response.headers.getSetCookie().filter(value=>!value.includes('1970')).map(value=>value.split(';')[0]).join('; ');
 };
 const view=await request('/apply?email=applicant@example.test#temporary');
 const html=load(await view.text());
 assert.equal(html('[data-analytics-panel]').attr('data-page'),'/apply');
 assert.equal(html('script[src="/analytics.js"]').length,1);
 assert.equal(html('[src*="googletagmanager.com"]').length,0);
 assert.equal((await request('/analytics/consent')).headers.getSetCookie().length,0);
 const page={id:randomUUID(),name:'page_view',page:'/apply',referrer:'google'};
 assert.equal((await request('/analytics/event',{body:page})).status,204);
 assert.deepEqual(calls,[]);

 const consent=await request('/analytics/consent',{body:{choice:'allow'}});
 assert.ok(consent.headers.getSetCookie().every(value=>/HttpOnly/.test(value)&&/Secure/.test(value)&&/SameSite=Lax/.test(value)));
 remember(consent);
 assert.equal(await (await request('/analytics/consent')).json().then(body=>body.choice),'allow');
 assert.equal((await request('/analytics/event',{body:{...page,email:'applicant@example.test'}})).status,400);
 assert.equal((await request('/analytics/event',{body:{...page,referrer:site+'/apply?email=applicant@example.test'}})).status,400);
 assert.equal((await request('/analytics/event',{body:{...page,page:'/apply?private=applicant@example.test'}})).status,400);
 assert.equal((await request('/analytics/event',{body:{...page,name:'newsletter_subscription_confirmed'}})).status,400);
 assert.equal((await request('/analytics/event',{body:page,requestOrigin:'https://elsewhere.example'})).status,403);
 assert.equal((await request('/analytics/event',{body:page})).status,204);
 assert.equal((await request('/analytics/event',{body:page})).status,204);
 const donation={page:page.page,id:randomUUID(),name:'donation_link_clicked'};
 assert.equal((await request('/analytics/event',{body:donation})).status,204);
 const engagement={...donation,id:randomUUID(),name:'site_engagement',engagement:2400};
 assert.equal((await request('/analytics/event',{body:{...engagement,engagement:10_000_000}})).status,400);
 assert.equal((await request('/analytics/event',{body:engagement,headers:{
   'User-Agent':'Mozilla/5.0 (iPhone) CriOS/123 private-device-fixture'
 }})).status,204);
 assert.deepEqual(calls[2].payload.device,{category:'mobile',operating_system:'iOS',browser:'Chrome',model:'Unspecified'});
 assert.equal(calls[2].payload.events[0].params.engagement_time_msec,2400);
 assert.equal(calls[0].payload.events[0].params.page_referrer,'https://www.google.com');

 const form={key:randomUUID(),firstName:'Synthetic',lastName:'Visitor',email:'applicant@example.test',inquiry:'Other',
   message:'Sensitive fixture content',website:'',captcha:'test-verification'};
 assert.equal((await request('/submit/contact',{body:{...form,captcha:'invalid'}})).status,400);
 assert.equal((await request('/submit/contact',{body:form})).status,202);
 assert.equal((await request('/submit/contact',{body:form})).status,202);

 const preflight=await request('/analytics/verification',{method:'OPTIONS',requestOrigin:portal});
 assert.equal(preflight.status,204);
 assert.equal(preflight.headers.get('access-control-allow-credentials'),'true');
 assert.equal(preflight.headers.get('access-control-allow-origin'),portal);
 const signed=receipt(true);
 assert.equal((await request('/analytics/verification',{body:{receipt:signed}})).status,403);
 assert.equal((await request('/analytics/verification',{body:{receipt:receipt(true,Date.now()-16*60_000)},requestOrigin:portal})).status,400);
 assert.equal((await request('/analytics/verification',{body:{receipt:signed.slice(0,-1)+'z'},requestOrigin:portal})).status,400);
 for(let i=0;i<2;i++)assert.equal((await request('/analytics/verification',{body:{receipt:signed},requestOrigin:portal})).status,204);
 assert.equal((await request('/analytics/verification',{body:{receipt:receipt(false)},requestOrigin:portal})).status,204);
 assert.equal((await request('/analytics/event',{body:{...page,id:randomUUID()},headers:{'Sec-GPC':'1'}})).status,204);

 assert.deepEqual(calls.flatMap(item=>item.payload.events.map(event=>event.name)),[
   'page_view','donation_link_clicked','site_engagement','contact_submission_completed','membership_application_completed',
   'newsletter_subscription_confirmed','membership_application_completed'
 ]);
 assert.ok(calls.every(({url})=>new URL(url).searchParams.get('measurement_id')==='G-ZEL3RRECJP'));
 for(const {headers,payload} of calls){
   assert.deepEqual(Object.keys(headers),['Content-Type']);
   assert.deepEqual(Object.keys(payload),['client_id','consent','device','events']);
   assert.deepEqual(payload.consent,{ad_user_data:'DENIED',ad_personalization:'DENIED'});
   for(const event of payload.events){
     const expected=['session_id','engagement_time_msec','page_location'];
     if(event.name==='page_view')expected.push('page_referrer');
     assert.deepEqual(Object.keys(event.params),expected);
     assert.ok([site+'/',site+'/apply'].includes(event.params.page_location));
   }
 }
 assert.doesNotMatch(JSON.stringify(calls),/applicant|Sensitive fixture|test-verification|private-device-fixture/);

 const declined=await request('/analytics/consent',{body:{choice:'decline'}});
 assert.match(declined.headers.getSetCookie().join(' '),/1970/);
 remember(declined);
 assert.equal((await request('/analytics/event',{body:{...page,id:randomUUID()}})).status,204);
 assert.equal(calls.length,6);
});

test('analytics stays disabled in previews, unconfigured production and alternate hostnames',async t=>{
 const forbidden=()=>assert.fail('Google must never be contacted');
 for(const config of [{mode:'preview',analyticsSecret:secret},{mode:'production'},{mode:'production',analyticsSecret:secret,otherHost:true}]){
   const url=await serve(t,{...config,analyticsFetcher:forbidden});
   const headers=config.otherHost?{...baseHeaders,Host:'preview.themoralcoalition.org'}:baseHeaders;
   const html=await(await forwardedFetch(url+'/',{headers})).text();
   assert.doesNotMatch(html,/analytics\.js|data-analytics-panel/);
   assert.equal((await forwardedFetch(url+'/analytics/consent',{headers})).status,404);
 }
});
