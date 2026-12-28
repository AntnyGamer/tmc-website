import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { request as httpRequest } from 'node:http';
import { test } from 'node:test';
import { load } from 'cheerio';
import { createWebsite } from '../server.mjs';
import { emptyDocument } from '../src/document.mjs';

const site='https://www.themoralcoalition.org';
const portal='https://portal.themoralcoalition.org';
const key='website-analytics-integration-key-testing';
const headers={Host:'www.themoralcoalition.org','X-Forwarded-Proto':'https'};

async function serve(t,options,setup){
 const website=createWebsite({editorKey:key,fetcher:async()=>Response.json({items:[]}),...options});
 setup?.(website.store);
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
   incoming.on('end',()=>resolve(new Response(incoming.statusCode===204?null:Buffer.concat(chunks),
     {status:incoming.statusCode,headers:incoming.headers})));
   incoming.on('error',reject);
  });
  outgoing.on('error',reject);
  outgoing.end(body);
 });
}

function receipt(subscribed,at=Date.now()){
 const data=['v1',at,randomUUID(),subscribed==='standalone'?'3':subscribed?'2':'1'].join('.');
 return data+'.'+createHmac('sha256',key).update('tmc-analytics-verification-v1\n'+data).digest('hex');
}

test('production serves safe analytics page paths and verifies the cross-site outcome once',async t=>{
 const article='/blog/post/private-analytics-slug-fixture',articleId='new-page-analytics-fixture';
 const base=await serve(t,{mode:'production',ga4:true,campaigns:['winter-news'],delivery:{
  siteKey:'fixture',verify:async token=>token==='valid-fixture'
 }},store=>store.createPublished(articleId,{...emptyDocument(),page:{
  slug:article,title:'Analytics fixture',visibility:'public',navigation:false,navOrder:100,
  article:{author:'The Moral Coalition',date:'2026-01-01',summary:'Synthetic article',cover:'',categories:[],tags:[]}
 }},'fixture'));
 const request=(path,options={})=>forwardedFetch(base+path,{...options,headers:{...headers,...options.headers}});
 const $=load(await(await request('/privacy-policy')).text());
 assert.equal($('[data-ga-consent]').length,1);
 assert.equal($('script[data-ga-path]').attr('data-campaigns'),'winter-news');
 assert.equal($('[src*=googletagmanager]').length,0);
 const articleResponse=await request(article);
 assert.equal(articleResponse.status,200);
 const page=load(await articleResponse.text());
 assert.equal(page('[data-ga-prompt] div[data-nosnippet] button[data-choice]').length,3);
 assert.equal(page('main [data-nosnippet]').length,0);
 const analyticsPath=page('script[data-ga-path]').attr('data-ga-path');
 assert.ok(analyticsPath);
 assert.ok(!analyticsPath.includes(article.split('/').at(-1))&&!analyticsPath.includes(articleId),'Analytics must not expose the article slug or internal ID.');
 assert.equal((await request('/analytics/event')).status,404);

 const choice=await request('/analytics/consent',{method:'POST',headers:{Origin:site,'Content-Type':'application/json'},
  body:JSON.stringify({choice:'allow'})});
 const cookie=choice.headers.getSetCookie()[0].split(';')[0];
 assert.match(choice.headers.getSetCookie()[0],/HttpOnly/);
 assert.equal(cookie,'__Host-tmc-ga4-choice=measure');
 assert.deepEqual(await(await request('/analytics/consent',{headers:{Cookie:cookie}})).json(),
  {choice:'allow',explicit:true,ads:true});
 const verified=(value,{origin=portal,extra={}}={})=>request('/analytics/verification',{method:'POST',headers:{
  Origin:origin,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded',...extra
 },body:new URLSearchParams({receipt:value}).toString()});
 const signed=receipt(true);
 assert.equal((await verified(signed,{origin:site})).status,403);
 assert.equal((await verified(receipt(true,Date.now()-700_000))).status,400);
 assert.equal((await verified(signed,{extra:{'Sec-GPC':'1'}})).status,204);
 const frame=await verified(signed);
 assert.equal(frame.status,200);
 assert.equal(frame.headers.get('x-frame-options'),null);
 assert.match(frame.headers.get('content-security-policy'),/frame-ancestors https:\/\/portal\.themoralcoalition\.org/);
 const html=await frame.text();
 assert.match(html,/data-verification="newsletter"/);
 assert.ok(!html.includes(signed));
 assert.equal((await verified(signed)).status,204);
 assert.match(await(await verified(receipt(false))).text(),/data-verification="membership"/);
 const standalone=receipt('standalone');
 const standalonePage=load(await(await verified(standalone)).text());
 assert.ok(standalonePage('[data-ga-path="/newsletter-signup"][data-verification="standalone-newsletter"]').length);
 assert.equal((await verified(standalone)).status,204);

 const fields={key:randomUUID(),firstName:'Synthetic',lastName:'Caller',email:'caller@example.test',inquiry:'Other',
  message:'Private fixture content',website:'',captcha:'valid-fixture'};
 const contact=()=>request('/submit/contact',{method:'POST',headers:{Origin:site,'Content-Type':'application/json'},body:JSON.stringify(fields)});
 assert.deepEqual(await(await contact()).json(),{preview:false,stored:true});
 assert.deepEqual(await(await contact()).json(),{preview:false,stored:false});
});

test('ordinary U.S. traffic can opt out and ambiguous or overseas traffic waits for permission',async t=>{
 const us='192.0.2.7', uk='198.51.100.8';
 const base=await serve(t,{mode:'production',ga4:true,countryLookup:ip=>({[us]:'US',[uk]:'GB'})[ip]});
 const get=async(address,extra={})=>(await forwardedFetch(base+'/analytics/consent',{headers:{
  ...headers,'X-Forwarded-For':address,'X-TMC-Geo-Client-IP':address,...extra
 }})).json();
 assert.deepEqual(await get(us),{choice:'allow',automatic:true,ads:true});
 assert.deepEqual(await get(uk),{choice:'decline',offer:true});
 assert.deepEqual(await get('203.0.113.4'),{choice:'decline',offer:false});
 assert.deepEqual(await get(uk,{'X-TMC-Geo-Client-IP':us}),{choice:'decline',offer:false});
 assert.deepEqual(await get(us,{'CF-Ray':'fixture'}),{choice:'decline',offer:false});
 assert.deepEqual(await get(us,{'Sec-GPC':'1'}),{choice:'blocked'});
 assert.deepEqual(await get(us,{Cookie:'__Host-tmc-ga4-choice=decline'}),{choice:'decline',explicit:true});
 assert.deepEqual(await get(uk,{Cookie:'__Host-tmc-ga4-choice=allow'}),{choice:'allow',explicit:true,ads:false});
 assert.deepEqual(await get(us,{Cookie:'__Host-tmc-ga4-choice=allow'}),{choice:'allow',explicit:true,ads:true});
 assert.deepEqual(await get(uk,{Cookie:'__Host-tmc-ga4-choice=measure'}),{choice:'allow',explicit:true,ads:true});
 assert.deepEqual(await get(uk,{Cookie:'__Host-tmc-ga4-choice=analytics'}),{choice:'allow',explicit:true,ads:false});
 const membership=await forwardedFetch(base+'/analytics/verification',{method:'POST',headers:{
  ...headers,Origin:portal,'X-Forwarded-For':us,'X-TMC-Geo-Client-IP':us,
  'Content-Type':'application/x-www-form-urlencoded'
 },body:new URLSearchParams({receipt:receipt(true)}).toString()});
 assert.equal(membership.status,204);
});

test('browser analytics remains unavailable in previews, disabled production, HTTP and alternate hosts',async t=>{
 for(const options of [
  {mode:'preview',ga4:true},{mode:'production'},{mode:'production',ga4:true,http:true},
  {mode:'production',ga4:true,otherHost:true}
 ]){
  const base=await serve(t,options);
  const activeHeaders={...headers};
  if(options.http)delete activeHeaders['X-Forwarded-Proto'];
  if(options.otherHost)activeHeaders.Host='preview.themoralcoalition.org';
  const get=path=>forwardedFetch(base+path,{headers:activeHeaders});
  const page=await get('/');
  assert.doesNotMatch(await page.text(),/analytics\.js|data-ga-consent/);
  assert.doesNotMatch(page.headers.get('Content-Security-Policy')??'',/googletagmanager/);
  assert.equal((await get('/analytics/consent')).status,404);
 }
});
