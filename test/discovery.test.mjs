import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { load } from 'cheerio';
import { createWebsite } from '../server.mjs';
import { emptyDocument } from '../src/document.mjs';
import { siteIcon } from '../src/html.mjs';
import { pageCatalogue } from '../src/pages.mjs';
import { buildPage,seed } from '../src/render.mjs';
import { eventStructuredData,excerpt,founderPath } from '../src/seo.mjs';

const origin='https://www.themoralcoalition.org';
const event={id:6,title:'Community meeting',starts_at:'2099-01-09T17:30:00.000Z',mode:'in_person',
  location:'10 Shoppers Ln, Turnersville, NJ 08012',description:'Join us in Turnersville! '+'Details '.repeat(40)};
const schema=($,type)=>$('script[type="application/ld+json"]').toArray().map(node=>JSON.parse($(node).text())).find(x=>x['@type']===type);
async function serve(t,feed){
  const {app,store}=createWebsite({mode:'production',editorKey:'fixture-key'.repeat(4),fetcher:async url=>
    url.endsWith('/tmc-events.json')?feed():new Response(null,{status:503})});
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));store.close();});
  return path=>fetch('http://127.0.0.1:'+server.address().port+path,{redirect:'manual'});
}

test('public discovery stays available on cold start, feed outage, expiry and recovery',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  let items;
  const get=await serve(t,()=>items?Response.json({items}):new Response(null,{status:503}));
  async function check(hasEvent){
    const response=await get('/sitemap.xml');
    assert.equal(response.status,200);
    const xml=load(await response.text(),{xmlMode:true});
    const urls=xml('url > loc').toArray().map(n=>xml(n).text());
    for(const path of ['/','/donate','/transparency',founderPath])assert.ok(urls.includes(origin+path));
    assert.equal(urls.includes(origin+'/events/6'),hasEvent);
    return urls;
  }
  await check(false);
  items=[event];
  t.mock.timers.tick(61000);
  const healthy=await check(true);
  items=null;
  t.mock.timers.tick(61000);
  assert.deepEqual(await check(true),healthy);
  assert.equal((await get('/events/6')).status,503);
  assert.doesNotMatch(await (await get('/llms.txt')).text(),/\/events\/6/);
  t.mock.timers.tick(3600000);
  await check(false);
  items=[event];
  t.mock.timers.tick(61000);
  await check(true);
  items=[];
  t.mock.timers.tick(61000);
  await check(false);
});

test('IndexNow continues stable updates without sending deletions on a feed failure',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'tmc-indexnow-'));
  const batches=[];
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,'https://api.indexnow.org/indexnow');
    batches.push(JSON.parse(options.body).urlList);
    return new Response(null,{status:202});
  });
  let items=[event];
  const {store,indexNow}=createWebsite({mode:'production',editorKey:'fixture-key'.repeat(4),
    file:join(dir,'site.sqlite'),fetcher:async()=>items?Response.json({items}):new Response(null,{status:503})});
  t.after(async()=>{store.close();await rm(dir,{recursive:true,force:true});});
  await indexNow();
  assert.ok(batches[0].includes(origin+'/events/6'));
  items=null;
  t.mock.timers.tick(3600001);
  store.createPublished('new-page-sample',{...emptyDocument(),
    page:{title:'Community',slug:'/community',navigation:false,navOrder:10,visibility:'public'}},'fixture');
  await indexNow();
  assert.ok(batches[1].includes(origin+'/community'));
  assert.ok(!batches[1].includes(origin+'/events/6'));
  items=[];
  t.mock.timers.tick(61000);
  await indexNow();
  assert.ok(batches[2].includes(origin+'/events/6'));
});

test('old and current impact copies retain their own editor keys and render in the sitemap',async t=>{
  const {app,store}=createWebsite({fetcher:async url=>url.endsWith('/tmc-events.json')
    ?Response.json({items:[]}):Response.json({total_raised:1250})});
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));store.close();});
  const get=async path=>{
    const response=await fetch('http://127.0.0.1:'+server.address().port+path);
    assert.equal(response.status,200,path);
    return response.text();
  };
  const section=count=>({id:'new-'+String(count).repeat(36),title:'Our Impact',blocks:[],
    imported:{source:'home',component:'p-our-impact-section-1',count}});
  const old=section(9),current=section(7);
  const doc={...emptyDocument(),sections:[old,current],changes:{[old.id+'-i3']:{text:'Guest speakers at our meetings'}}};
  const {version}=store.save('/our-mission',0,doc,'fixture');
  store.publish('/our-mission',store.publicationId(),version,'fixture');
  const $=load(await get('/our-mission'));
  assert.equal($('.home-impact').length,2);
  assert.equal($('[data-import-original-id="meeting-speakers"] p').text(),'Guest speakers at our meetings');
  assert.equal($('[data-import-original-id="total-raised"] h3').text(),'$1,250+');
  assert.match(await get('/sitemap.xml'),/\/our-mission<\/loc>/);
  for(const {imported} of [old,current]){
    const preview=JSON.parse(await get('/_manage/section-source?'+new URLSearchParams(imported)));
    assert.equal(preview.keys.length,imported.count);
    assert.equal(preview.keys[3],imported===old.imported?'p-meeting-speakers-p-1':'p-nonprofit-status-p-1');
  }
});

test('cold milestone cache preserves sitemap and IndexNow state until a real change',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'tmc-milestone-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const batches=[],request=globalThis.fetch;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,'https://api.indexnow.org/indexnow');
    batches.push(JSON.parse(options.body).urlList);
    return new Response(null,{status:202});
  });
  let value=750;
  const open=async()=>{
    const {app,store,indexNow}=createWebsite({mode:'production',editorKey:'fixture-key'.repeat(4),
      file:join(dir,'site.sqlite'),fetcher:async url=>url.endsWith('/tmc-events.json')
        ?Response.json({items:[]}):Response.json({total_raised:value})});
    const server=app.listen(0,'127.0.0.1');
    await once(server,'listening');
    const get=async path=>(await request('http://127.0.0.1:'+server.address().port+path)).text();
    return {indexNow,visit:()=>get('/'),date:async()=>{
      const $=load(await get('/sitemap.xml'),{xmlMode:true});
      return $('url > loc').filter((_,node)=>$(node).text()===origin+'/').siblings('lastmod').text();
    },close:async()=>{await new Promise(resolve=>server.close(resolve));store.close();}};
  };
  let site=await open();
  let first;
  try{
    await site.visit();
    first=await site.date();
    assert.ok(first);
    await site.indexNow();
  }finally{await site.close();}
  t.mock.timers.tick(61000);
  site=await open();
  try{
    assert.equal(await site.date(),first);
    await site.indexNow();
    await site.visit();
    assert.equal(await site.date(),first);
    await site.indexNow();
    assert.equal(batches.length,1);
    value=800;
    t.mock.timers.tick(61000);
    await site.visit();
    assert.notEqual(await site.date(),first);
    await site.indexNow();
    assert.deepEqual(batches[1],[origin+'/']);
  }finally{await site.close();}
});

test('only individual event pages expose location markup and previews use complete sentences',async t=>{
  const get=await serve(t,()=>Response.json({items:[event,{...event,id:8,location:'TBD'}]}));
  const listing=load(await (await get('/events')).text());
  assert.ok(schema(listing,'CollectionPage'));
  assert.equal(schema(listing,'Event'),undefined);
  const detail=load(await (await get('/events/6')).text());
  const place=schema(detail,'Event').location;
  assert.deepEqual(place.address,{'@type':'PostalAddress',streetAddress:'10 Shoppers Ln',
    addressLocality:'Turnersville',addressRegion:'NJ',postalCode:'08012',addressCountry:'US'});
  assert.equal(detail('meta[name=description]').attr('content'),'Join us in Turnersville!');
  assert.ok(detail('.event-page-description').text().includes('Details'));
  assert.match(await (await get('/llms.txt')).text(),/\/events\/6\): Join us in Turnersville!\n/);
  const pending=load(await (await get('/events/8')).text());
  assert.equal(schema(pending,'Event'),undefined);
  assert.match(pending('main').text(),/TBD/);
  const hybrid=eventStructuredData({...event,start:event.starts_at,mode:'hybrid',location:'Town Hall, '+event.location});
  assert.equal(hybrid.location[0].name,'Town Hall');
  assert.equal(hybrid.location[1]['@type'],'VirtualLocation');
  assert.equal(excerpt('One two three four',11),'One two…');
});

test('profile, organization, contextual links, preview images and public text agree',async t=>{
  const get=await serve(t,()=>Response.json({items:[]}));
  const read=async path=>load(await (await get(path)).text());
  const home=await read('/'),founder=await read(founderPath),transparency=await read('/transparency');
  const person=schema(founder,'ProfilePage').mainEntity,org=schema(home,'Organization');
  assert.equal(person['@type'],'Person');
  assert.equal(person.name,founder('main h1').text());
  assert.equal(person['@id'],org.founder['@id']);
  assert.equal(person.image,founder('meta[property="og:image"]').attr('content'));
  assert.equal(person.image,origin+founder('#founder img').attr('src'));
  assert.equal(schema(transparency,'WebPage').mainEntity['@id'],org['@id']);
  for(const path of ['/our-mission','/blog/post/the-moral-coalition-brings-members-together-for-trivia-night']){
    assert.equal((await read(path))('main a[href="'+founderPath+'"]').length,1);
  }
  assert.ok((await read('/faq'))('.faq-answer a[href="/transparency"]').length);
  assert.ok(home('.home-impact a[href="/donate#donation-details"]').length);
  const donate=await read('/donate');
  assert.equal(donate('#donation-details').length,1);
  for(const $ of [donate,founder,transparency]){
    assert.ok($('meta[property="og:image"]').attr('content'));
    assert.equal($('meta[name="twitter:image"]').attr('content'),$('meta[property="og:image"]').attr('content'));
  }
  const xml=load(await (await get('/sitemap.xml')).text(),{xmlMode:true});
  for(const path of [founderPath,'/transparency','/donate']){
    const date=xml('url > loc').filter((_,n)=>xml(n).text()===origin+path).siblings('lastmod').text();
    assert.match(date,/^\d{4}-\d{2}-\d{2}/);
  }
  assert.equal((await get('/media/tmc-nonprofit.txt')).headers.get('link'),'<'+origin+'/transparency>; rel="canonical"');
  const redirect=await get('/blog-feed.xml');
  assert.equal(redirect.status,301);
  assert.equal(redirect.headers.get('location'),'/rss.xml');
  const rss=load(await (await get('/rss.xml')).text(),{xmlMode:true});
  assert.doesNotMatch(rss('description').text(),/\.mp4/);
  for(const slug of ['an-appeal-to-the-youth','member-spotlight-monday']){
    const path='/blog/post/'+slug;
    const description=rss('item link').filter((_,n)=>rss(n).text()===origin+path).siblings('description').text();
    assert.equal(description,seed.pages[path].meta.description);
    assert.equal(schema(await read(path),'BlogPosting').description,description);
  }
  const robots=await (await get('/robots.txt')).text();
  const [search,training,other]=robots.trim().split('\n\n');
  assert.ok(search.startsWith('User-agent: OAI-SearchBot\n'));
  assert.equal(training,'User-agent: GPTBot\nDisallow: /');
  for(const group of [search,other]){
    assert.ok(group.includes('Allow: /\n'));
    for(const path of ['/_manage/','/analytics/','/cdn-cgi/'])assert.ok(group.includes('Disallow: '+path));
  }
});

test('hidden donation details fall back to the page and removed portraits are never advertised',()=>{
  const docs={
    '/donate':{...emptyDocument(),changes:{'p-donation-details-section-1':{removed:true}}},
    [founderPath]:{...emptyDocument(),changes:{'p-founder-img-1':{removed:true}}}
  };
  const catalogue=pageCatalogue(seed,docs);
  const render=path=>load(buildPage(catalogue.paths.get(path),{catalogue,document:docs[path]}));
  assert.equal(render('/')('.home-impact a[href="/donate"]').length,1);
  const profile=render(founderPath);
  assert.equal(schema(profile,'ProfilePage').mainEntity.image,undefined);
  assert.equal(profile('meta[property="og:image"]').attr('content'),origin+siteIcon);
});
