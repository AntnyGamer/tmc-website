import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { load } from 'cheerio';
import { createWebsite } from '../server.mjs';
import { emptyDocument } from '../src/document.mjs';
import { seed,sharedSettings } from '../src/render.mjs';

let server, host, store;
const eventFeed = async () => Response.json({ items: [] });
before(async () => {
  const website = createWebsite({ fetcher:eventFeed });
  store = website.store;
  server = website.app.listen(0,'127.0.0.1');
  await once(server,'listening');
  host = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  store?.close();
});

const get = async path => await fetch(host + path);
const post = (path, body, from = host) => fetch(host + path,{
  method:'POST', headers:{'Content-Type':'application/json',Origin:from}, body:JSON.stringify(body)
});
test('Public URLs have local HTML and canonical metadata', async () => {
  const xml=load(await (await get('/sitemap.xml')).text(),{xmlMode:true});
  const urls=xml('loc').map((_,node)=>xml(node).text()).get();
  const expected=Object.values(seed.pages).filter(page=>page.indexable&&page.path!=='/error404').map(page=>'https://www.themoralcoalition.org'+page.path);
  assert.deepEqual(urls.toSorted(),expected.toSorted());
  const posts=new Map(seed.posts.map(post=>['/blog/post/'+post.slug,post]));
  const rendered=new Map();
  for (const path of Object.keys(seed.pages)) {
    if (path==='/error404') continue;
    const response = await get(path);
    assert.equal(response.status,200,path);
    assert.equal(response.headers.get('x-robots-tag'),'noindex, nofollow');
    const $ = load(await response.text());
    rendered.set(path,$);
    $('a[href^="mailto:themoralcoalition@gmail.com"]').each((_,node)=>{
      assert.equal(node.prev?.type,'comment',path);
      assert.equal(node.prev?.data,'email_off',path);
      assert.equal(node.next?.type,'comment',path);
      assert.equal(node.next?.data,'/email_off',path);
    });
    assert.ok($('footer a[href="mailto:themoralcoalition@gmail.com"]').length,path);
    assert.ok($('title').text().trim(),path);
    const canonical='https://www.themoralcoalition.org'+path;
    assert.equal($('link[rel="canonical"]').length,1,path);
    assert.equal($('link[rel="canonical"]').attr('href'),canonical);
    const post=posts.get(path);
    if(post){
      assert.equal($('h1').text().trim(),post.title);
      assert.equal($('img:not([src]):not([srcset])').length,0);
      posts.delete(path);
    }
    $('script[type="application/ld+json"]').each((_,node)=>assert.doesNotThrow(()=>JSON.parse($(node).text()),path));
    assert.ok(!$('[src*=".wixstatic.com"],[src*=".parastorage.com"],[src*=".wix.com"]').length,path);
  }
  assert.equal(posts.size,0);
  const reachable=new Set(['/']);
  const pending=['/'];
  while(pending.length){
    const path=pending.pop(),$=rendered.get(path);
    for(const link of $('a[href]').toArray()){
      const url=new URL($(link).attr('href'),'https://www.themoralcoalition.org'+path);
      if(!['www.themoralcoalition.org','themoralcoalition.org'].includes(url.hostname))continue;
      const destination=new Map(seed.redirects).get(url.pathname)??url.pathname;
      if(!rendered.has(destination)||reachable.has(destination))continue;
      reachable.add(destination);
      pending.push(destination);
    }
  }
  for(const url of urls)assert.ok(reachable.has(new URL(url).pathname),'Orphaned sitemap page: '+url);
  for(const [path,$] of rendered){
    $('a[href]').each((_,node)=>{
      const href=$(node).attr('href');
      assert.ok(href&&href!=='#',path+' contains a placeholder link');
      const url=new URL(href,'https://www.themoralcoalition.org'+path);
      if(!['www.themoralcoalition.org','themoralcoalition.org'].includes(url.hostname))return;
      if(/^\/(?:media|uploads|crops|posters|fonts)\//.test(url.pathname))return;
      const destination=rendered.get(url.pathname)??rendered.get(new Map(seed.redirects).get(url.pathname));
      assert.ok(destination,path+' links to missing page '+href);
      if(url.hash){
        const id=decodeURIComponent(url.hash.slice(1));
        assert.ok(destination('[id],a[name]').toArray().some(element=>element.attribs.id===id||element.attribs.name===id),
          path+' links to missing anchor '+href);
      }
    });
  }
  const faq=rendered.get('/faq');
  assert.match(faq('main').text(),/\$TheMoralCoalition/);
  assert.ok(faq('main a[href="https://cash.app/$TheMoralCoalition"]').length);
  assert.doesNotMatch(faq('main').text(),/\$MoralCoalition\b/);
  assert.equal(faq('a[href="https://cash.app/$MoralCoalition"]').length,0);
  assert.ok(faq('main a[href*="gofundme.com"]').length);
  assert.equal((await get('/missing-route')).status,404);
  assert.equal((await get('/error404')).status,404);
});

test('existing saved FAQ content receives the corrected public Cash App contact',()=>{
  const settings={faq:[{id:'donations',label:'Donations',questions:[
    {title:'How do I donate?',answer:'Use Cash App ($MoralCoalition) or X (@MoralCoalition).'}
  ]}]};
  const corrected=sharedSettings(settings,null);
  assert.equal(corrected.faq[0].questions[0].answer,'Use Cash App ($TheMoralCoalition) or X (@MoralCoalition).');
  assert.match(settings.faq[0].questions[0].answer,/\$MoralCoalition/);
});

test('redirects retain their public URLs',async()=>{
  for (const [from,to] of new Map([...seed.redirects,['/home','/']])) {
    const moved=await fetch(host+from,{redirect:'manual'});
    assert.equal(moved.status,301,from);
    assert.equal(moved.headers.get('location'),to,from);
  }
  assert.equal((await get('/blank')).status,404);
});

test('draft isolation, version checks, atomic publish and rollback',async()=>{
  for(const headers of [{'X-Forwarded-Host':'localhost'},{'X-Forwarded-Proto':'https'},
    {'Forwarded':'for=203.0.113.10;host=localhost'},{'X-Forwarded-For':'203.0.113.10'}]){
    assert.equal((await fetch(host+'/_manage/draft?path=%2F',{headers})).status,404);
  }
  const initial = load(await (await get('/')).text());
  const id = initial('main h1').attr('data-component');
  const doc=emptyDocument();
  doc.changes[id]={text:'Preview draft <strong>literal text</strong>',styles:{mobile:{width:'85%'}}};
  const hero=initial('main h1').closest('[data-page-section]').attr('data-page-section');
  const hidden=emptyDocument();
  hidden.changes[hero]={removed:true};
  assert.equal((await post('/_manage/draft',{path:'/',version:0,document:hidden})).status,200);
  const request={path:'/',version:1,document:doc};
  assert.equal((await post('/_manage/draft',request,'https://example.test')).status,403);
  assert.equal((await post('/_manage/draft',request)).status,200);
  assert.equal((await post('/_manage/draft',request)).status,409);
  assert.doesNotMatch(await (await get('/')).text(),/Preview draft/);
  const canvas=await get('/_manage/canvas?path=%2F');
  assert.ok(load(await canvas.text())('main').text().includes(doc.changes[id].text));
  assert.equal((await post('/_manage/publish',{path:'/',version:0,revision:0})).status,409);
  const first=await (await post('/_manage/publish',{path:'/',version:2,revision:0})).json();
  assert.ok(first.id > 0);
  assert.match(await (await get('/')).text(),/Preview draft/);
  const restored=await (await post('/_manage/restore',{version:first.id,revision:0})).json();
  assert.ok(restored.id > first.id);
  assert.doesNotMatch(await (await get('/')).text(),/Preview draft/);
});

test('production management requires server credentials and includes no preview state',async()=>{
  const production=createWebsite({mode:'production',editorKey:'integration-secret-for-testing-0123456789',fetcher:eventFeed});
  const productionServer=production.app.listen(0,'127.0.0.1');
  await once(productionServer,'listening');
  try {
    const url='http://127.0.0.1:'+productionServer.address().port;
    assert.equal((await fetch(url+'/_manage/draft?path=%2F')).status,404);
    assert.equal((await fetch(url+'/_manage/draft',{method:'POST',headers:{'Content-Type':'application/json'},body:'{invalid'})).status,404);
    assert.equal((await fetch(url+'/_manage/draft?path=%2F',{headers:{Authorization:'Bearer incorrect','X-TMC-Actor':'11'}})).status,404);
    assert.equal((await fetch(url+'/_manage/draft?path=%2F',{headers:{Authorization:'Bearer integration-secret-for-testing-0123456789','X-TMC-Actor':'11'}})).status,200);
    assert.equal((await fetch(url+'/')).headers.get('x-robots-tag'),null);
    assert.equal((await fetch(url+'/submit/contact',{method:'POST'})).status,503);
  } finally {
    await new Promise(resolve=>productionServer.close(resolve));
    production.store.close();
  }
});

test('synthetic forms reject invalid values and never use a live delivery service',async()=>{
  const body={key:'02b2c5a0-944d-4d9b-8c0c-600e7f8a98dc',firstName:'Sample',lastName:'Applicant',email:'sample@example.test',inquiry:'Volunteer',message:'Sample form text',website:''};
  assert.equal((await post('/submit/contact',{...body,email:'bad'})).status,400);
  assert.equal((await post('/submit/contact',{...body,website:'spam'})).status,400);
  assert.equal((await post('/submit/contact',body,'https://example.test')).status,403);
  assert.equal((await fetch(host+'/submit/contact',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://example.test'},body:'{invalid'})).status,403);
  assert.equal((await post('/submit/contact',body)).status,202);
  const termsVersion=load(await (await get('/apply')).text())('form[data-application]').attr('data-terms-version');
  const application={key:body.key,firstName:'Sample',lastName:'Applicant',email:'sample@example.test',
    birthdate:'1999-01-01',phone:'',address:'',reason:'Synthetic application',subscribe:false,
    acceptTerms:termsVersion,parentalPermissionAttested:false,referral:null,captcha:''};
  assert.equal((await post('/submit/application/',{...application,acceptTerms:'invalid-version'})).status,400);
  const submission=await post('/submit/application/',application);
  assert.equal(submission.status,202);
  assert.equal(submission.headers.get('cache-control'),'no-store');
  // Malformed same-origin JSON still consumes the submission quota.
  let limited=false;
  for(let attempt=0;attempt<13;attempt++){
    const response=await fetch(host+'/submit/contact',{method:'POST',headers:{'Content-Type':'application/json',Origin:host},body:'{invalid'});
    if(response.status===429){limited=true;break;}
    assert.equal(response.status,400);
  }
  assert.ok(limited,'Malformed submissions must not bypass the rate limit.');
});

test('public event pages exist only for ongoing, upcoming or recapped events', async () => {
  const year=new Date().getUTCFullYear();
  const fixtures = [
    {id:'200',title:'A verified public recap',starts_at:(year-1)+'-10-31T22:00:00Z',ends_at:(year-1)+'-10-31T23:00:00Z',time_zone:'America/New_York',recap_description:'The public recap.',photo_url:'/tmc-event-photo/200'},
    {id:'201',title:'A verified future public event',starts_at:(year+1)+'-11-08T23:00:00Z',ends_at:null,time_zone:'America/New_York'},
    {id:'202',title:'A public event without a recap',starts_at:(year-1)+'-11-02T22:00:00Z',time_zone:'America/New_York',recap_description:'  ',description:'Original event information.',photo_url:'/tmc-event-photo/202'},
    {id:'203',title:'First Official Meeting',starts_at:'2025-06-29T22:00:00Z',time_zone:'America/New_York',recap_description:'An earlier meeting.'},
    {id:'204',title:'First Official Meeting',starts_at:'2026-06-29T22:00:00Z',time_zone:'America/New_York',recap_description:'The historic meeting.'},
    {id:'205',title:'A completed event with empty formatting',starts_at:(year-1)+'-11-03T22:00:00Z',recap_description:'** __'},
    {id:'206',title:'A completed event without a recap field',starts_at:(year-1)+'-11-04T22:00:00Z'},
    {id:'207',title:'An event in progress',starts_at:new Date(Date.now()-3600_000).toISOString(),ends_at:new Date(Date.now()+3600_000).toISOString(),registration_open:true}
  ];
  const testServer=createWebsite({fetcher:async()=>Response.json({items:fixtures})});
  const listener=testServer.app.listen(0,'127.0.0.1');
  await once(listener,'listening');
  try {
    const path='http://127.0.0.1:'+listener.address().port+'/events';
    const $=load(await (await fetch(path)).text());
    assert.match($('main').text(),/A verified public recap/);
    assert.match($('main').text(),/The public recap\./);
    assert.match($('main').text(),/A verified future public event/);
    assert.equal($('h3 a[href="/events/200"]').closest('li').find('img').attr('src'),'https://portal.themoralcoalition.org/tmc-event-photo/200');
    const origin=new URL(path).origin;
    const sitemap=load(await (await fetch(origin+'/sitemap.xml')).text(),{xmlMode:true});
    const urls=sitemap('url > loc').map((_,node)=>sitemap(node).text()).get();
    const discovery=await (await fetch(origin+'/llms.txt')).text();
    const excluded=new Set(['202','205','206']);
    for(const event of fixtures){
      const destination='/events/'+event.id;
      const canonical='https://www.themoralcoalition.org'+destination;
      const response=await fetch(origin+destination,{redirect:'manual'});
      if(excluded.has(event.id)){
        assert.ok(!urls.includes(canonical),destination+' must be absent from sitemap');
        assert.ok(!discovery.includes(canonical),destination+' must be absent from discovery');
        assert.equal($('a[href="'+destination+'"]').length,0,destination+' must not be listed');
        assert.ok(!$('main').text().includes(event.title));
        assert.equal(response.status,404,destination+' must not have a public page');
        assert.match(response.headers.get('x-robots-tag'),/noindex/);
        assert.ok(!(await response.text()).includes(event.title));
        assert.equal((await fetch(origin+destination+'/',{redirect:'manual'})).status,404);
        continue;
      }
      assert.ok(urls.includes(canonical),destination+' missing from sitemap');
      assert.ok(discovery.includes(canonical),destination+' missing from discovery');
      assert.equal($('h3 a[href="'+destination+'"]').length,1,destination+' must have exactly one linked card');
      assert.equal(response.status,200,destination);
      const detail=load(await response.text());
      assert.equal(detail('main h1').text(),event.title);
      assert.ok(detail('main a[href="/events"]').length,destination+' missing a link back to events');
      if(event.id==='200'){
        assert.equal(detail('.event-page-description').text(),'The public recap.');
        assert.equal(detail('.event-page-content h2').text(),'Event recap');
        assert.equal(detail('.discovery-event-image').attr('src'),'https://portal.themoralcoalition.org/tmc-event-photo/200');
      }
    }
    assert.equal($('#comp-mx25f23y h3').filter((_,node)=>$(node).text()==='First Official Meeting').length,2,'Only the exact date-and-title historic duplicate should be merged');
    const eventTime=$('main').text();
    assert.match(eventTime,/\b(?:6(?::00)?\s*p\.?m\.?|18:00)(?!\d)/i);
    const canvas=load(await (await fetch(path.replace('/events','/_manage/canvas?path=%2Fevents&base=true'))).text());
    assert.match(canvas('main').text(),/A verified public recap/);
    assert.match(canvas('main').text(),/A verified future public event/);
    assert.doesNotMatch(canvas('main').text(),/A public event without a recap|A completed event with empty formatting|A completed event without a recap field/);
  } finally {
    await new Promise(resolve=>listener.close(resolve));
    testServer.store.close();
  }
});

test('configured contact intake verifies once and gives its worker one durable notification', async () => {
  const verifications=[], notifications=[];
  const delivery = {
    siteKey:'sample-site-key',
    verify:async(token,id)=>{ verifications.push([token,id]); return token==='sample-verification'; },
    notify:async(item)=>notifications.push(item.id)
  };
  const {contactWorker}=await import('../src/contact-delivery.mjs');
  const website=createWebsite({mode:'production',editorKey:'integration-secret-for-testing-0123456789',fetcher:eventFeed,delivery});
  const listener=website.app.listen(0,'127.0.0.1');
  await once(listener,'listening');
  try {
    const origin='http://127.0.0.1:'+listener.address().port;
    const data={key:'fe3b5ce4-8289-4a35-8e57-3824b154742c',firstName:'Sample',lastName:'Sender',email:'sample@example.test',inquiry:'Volunteer',message:'Sample message',website:'',captcha:'sample-verification'};
    const send=async body=>fetch(origin+'/submit/contact',{method:'POST',
      headers:{Origin:'https://www.themoralcoalition.org','Content-Type':'application/json'},body:JSON.stringify(body)});
    assert.equal((await send(data)).status,202);
    assert.equal((await send(data)).status,202);
    assert.equal(verifications.length,1);
    assert.equal(website.store.pendingContact(Date.now()+24*60*60_000).length,0);
    const run=contactWorker(website.store,delivery);
    await run(); await run();
    assert.equal(notifications.length,1);
  } finally {
    await new Promise(resolve=>listener.close(resolve));
    website.store.close();
  }
});
