import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {backup,DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {load} from 'cheerio';
import {createWebsite} from '../server.mjs';
import {contentStore} from '../src/store.mjs';
import {commitScheduledArticle} from '../src/editor-routes.mjs';
import {emptyDocument} from '../src/document.mjs';
import {updateBlog} from '../src/site-content.mjs';
import {checkExternal} from '../src/link-checker.mjs';
import {publicEvents} from '../src/events.mjs';

const articles=(slug,title)=>({
  title,slug:'/blog/post/'+slug,visibility:'public',navigation:false,navOrder:100,
  article:{author:'The Moral Coalition',date:'2026-12-11',summary:'A short synthetic description',cover:'',categories:[],tags:[]}
});
const homepage={...emptyDocument(),sections:[{id:'new-'+randomUUID(),title:'Newsletter fixture',
  blocks:[{id:'new-'+randomUUID(),type:'newsletter'}]}]};
const portal='http://127.0.0.1:3000/api/newsletter/website-signup';
const fixtureEvent={id:'41',title:'Community service day',description:'Join the park cleanup.',location:'Meeting hall',
  starts_at:new Date(Date.now()+2*86400_000).toISOString(),time_zone:'America/New_York',registration_open:true};
const editorKey='synthetic-website-integration-key-no-live-credentials';

async function start(t,options={}){
  const website=createWebsite({fetcher:async()=>Response.json({items:[fixtureEvent]}),...options});
  const server=website.app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const host='http://127.0.0.1:'+server.address().port;
  t.after(async()=>{website.links.stop();await new Promise(resolve=>server.close(resolve));website.store.close();});
  return {host,get:(path,options)=>fetch(host+path,options),manage:(path,data,actor='7')=>fetch(host+'/_manage/'+path,{
    ...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)}),
    headers:{Origin:host,'Content-Type':'application/json',...(options.editorKey?{Authorization:'Bearer '+editorKey,'X-TMC-Actor':actor}:{})}
  })};
}

test('shared FAQ edits publish together and restore the prior answers and structured data',async t=>{
  const {get,manage}=await start(t);
  const page=async path=>load(await (await get(path)).text());
  const schema=dom=>dom('script[type="application/ld+json"]').toArray()
    .map(node=>JSON.parse(dom(node).text())).filter(block=>block['@type']==='FAQPage');
  const {version,revision,settings}=await (await manage('site-settings')).json();
  const featured=settings.faq.flatMap(group=>group.questions).find(item=>item.homePosition===1);
  const another=settings.faq.flatMap(group=>group.questions).find(item=>item.homePosition===2);
  const previousPosition=another.homePosition;
  another.homePosition=featured.homePosition;
  assert.equal((await manage('site-settings',{version,settings})).status,400);
  another.homePosition=previousPosition;
  const original=featured.answer;
  featured.answer='Shared answer with <markup> & a closing </script> tag.';
  const saved=await (await manage('site-settings',{version,settings})).json();
  assert.ok((await page('/'))('main').text().includes(original));
  assert.ok((await page('/_manage/canvas?path=/faq'))('main').text().includes(featured.answer));
  const published=await (await manage('site-settings',{version:saved.version,revision})).json();
  const home=await page('/'),faq=await page('/faq');
  for(const dom of [home,faq])assert.ok(dom('main').text().includes(featured.answer));
  assert.equal(schema(home).length,0);
  const answers=dom=>schema(dom).flatMap(block=>block.mainEntity.map(item=>item.acceptedAnswer.text));
  assert.ok(answers(faq).includes(featured.answer));
  assert.ok((await manage('restore',{version:published.id,revision})).ok);
  assert.ok(answers(await page('/faq')).includes(original));
  assert.ok((await page('/'))('main').text().includes(original));
});

test('shared navigation, media and donation changes stay in draft until site settings are published',async t=>{
  const {get,manage}=await start(t);
  const page=async path=>load(await (await get(path)).text());
  const {version,revision,settings,defaults}=await (await manage('site-settings?media=albums')).json();
  const {featuredVideos}= (await (await manage('site-settings?media=featuredVideos')).json()).defaults;
  settings.albums=defaults.albums;
  settings.albums[0][0].altText='Updated event photo';
  settings.featuredVideos=featuredVideos;
  settings.featuredVideos[0]={title:'Shared video',videoUrl:'https://example.org/watch?v=abcdefghijk'};
  settings.donation={label:'Support the work',href:'https://example.org/donate'};
  settings.navigation=[{label:'Community',href:'/',children:[{label:'Join',href:'/apply'}]}];
  assert.equal((await manage('site-settings',{version,settings})).status,400);
  settings.featuredVideos[0].videoUrl='https://youtu.be/abcdefghijk';
  const saved=await (await manage('site-settings',{version,settings})).json();
  assert.equal((await page('/'))('header a[href="https://example.org/donate"]').length,0);
  assert.ok((await manage('site-settings',{version:saved.version,revision})).ok);
  for(const path of ['/','/media']){
    const dom=await page(path);
    assert.equal(dom('header a[href="https://example.org/donate"]').text(),'Support the work');
    assert.ok(dom('header nav a[href="/apply"]').length);
    assert.ok(dom('a[href="https://www.youtube.com/watch?v=abcdefghijk"]').text().includes('Shared video'));
  }
  assert.ok((await page('/event-galleries'))('img[alt="Updated event photo"]').length);
});

test('a replacement image overrides a video-based blog card cover',()=>{
  const path='/blog/post/example';
  const $=load('<main><div class="repeater"><ul class="repeater-items-container"><li>'+
    '<div class="cover-media"><video></video></div><h2>Original title</h2>'+
    '<div class="collapsible-text"><p>Original summary</p></div><a href="'+path+'">Read more</a>'+
    '</li></ul></div></main>');
  const post={id:path,path,heading:'Updated title',managed:true,visibility:'public',defaultHeading:'Original title',
    originalArticle:{cover:'',summary:'Original summary'},
    article:{date:'2026-12-12',cover:'/media/replacement.jpg',summary:'Updated summary',categories:[]}};
  updateBlog($,{id:'/blog'},{byId:new Map([[path,post]])},{},'',false);
  const card=$('main li').first();
  assert.equal(card.find('[data-hook="cover-media-image"]').attr('src'),post.article.cover);
  assert.equal(card.find('[data-hook="cover-media-link"]').attr('href'),path);
  assert.equal(card.find('video').length,0);
});

test('scheduled articles survive a reopen, publish only their saved version, and cancel on edits',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'tmc-article-schedule-'));
  let first,reopened;
  t.after(async()=>{
    first?.close();
    reopened?.close();
    await rm(directory,{recursive:true,force:true});
  });
  const filename=join(directory,'site.sqlite');
  first=contentStore(filename);
  const slug='new-page-'+randomUUID(),other='new-page-'+randomUUID();
  const content={...emptyDocument(),page:articles('scheduled-fixture','Schedule fixture')};
  first.save(slug,0,content,'1');
  first.save(other,0,{...emptyDocument(),page:articles('draft-fixture','Private draft fixture')},'1');
  const due=new Date(Date.now()+86400_000).toISOString();
  const later=new Date(Date.now()+2*86400_000).toISOString();
  const validate=(draft,docs)=>commitScheduledArticle(slug,draft,docs);
  first.scheduleArticle(slug,1,due,'1',validate,null);
  assert.throws(()=>first.scheduleArticle(slug,1,later,'1',validate,null),{status:409});
  assert.throws(()=>first.cancelSchedule(slug,1,later),{status:409});
  first.scheduleArticle(slug,1,later,'1',validate,due);
  assert.throws(()=>first.cancelSchedule(slug,1,due),{status:409});
  first.saveRedirect('/retired-article',slug,301);
  const backupFile=join(directory,'backup.sqlite');
  const source=new DatabaseSync(filename,{readOnly:true});
  try{await backup(source,backupFile);}finally{source.close();}
  const restored=contentStore(backupFile);
  try{
    assert.equal(restored.articleSchedules()[0].due,later);
    assert.equal(restored.redirect('/retired-article').target,slug);
  }finally{restored.close();}
  assert.equal(first.publishScheduled(new Date().toISOString(),commitScheduledArticle),0);
  first.close();
  first=undefined;
  reopened=contentStore(filename);
  assert.equal(reopened.publishScheduled(later,commitScheduledArticle),1);
  assert.equal(reopened.publishScheduled(later,commitScheduledArticle),0);
  assert.equal(reopened.published().documents[slug].page.title,'Schedule fixture');
  assert.equal(reopened.published().documents[other],undefined);
  const {events}=Object.groupBy(reopened.automationSignals(),item=>item.event==='article_published'?'events':'other');
  assert.equal(events.length,1);
  reopened.scheduleArticle(other,1,due,'1',(draft,docs)=>commitScheduledArticle(other,draft,docs));
  reopened.save(other,1,{...content,page:articles('draft-fixture','Changed draft fixture')},'1');
  assert.equal(reopened.publishScheduled(later,commitScheduledArticle),0);
});

test('redirects, SEO and share views expose only current public content',async t=>{
  const {get,manage}=await start(t);
  const saved=await manage('page',{page:articles('orchard-fixture','Unique orchard fixture')});
  assert.equal(saved.status,201,saved.status===201?'':await saved.text());
  const {id,version}=await saved.json();
  const due=new Date(Date.now()+86400_000).toISOString();
  const later=new Date(Date.now()+2*86400_000).toISOString();
  const schedule={path:id,version};
  assert.equal((await manage('article-schedule',{...schedule,due,previousDue:null})).status,200);
  assert.equal((await manage('article-schedule',{...schedule,due:later,previousDue:due})).status,200);
  assert.equal((await manage('article-schedule',{...schedule,due,cancel:true})).status,409);
  assert.equal((await manage('article-schedule',{...schedule,due:later,cancel:true})).status,200);
  assert.equal((await manage('publish',{path:id,version,revision:0})).status,200);
  const article=await manage('article-campaign?path='+encodeURIComponent(id));
  const details=await article.json();
  assert.equal(details.ready,true);
  assert.equal(details.canonical,'https://www.themoralcoalition.org/blog/post/orchard-fixture');
  assert.deepEqual(await (await manage('article-campaign?'+new URLSearchParams({path:id,digest:details.digest}))).json(),
    {ready:true,canonical:details.canonical});
  const html=load(await (await get('/blog/post/orchard-fixture')).text());
  assert.equal(html('[data-share-url]').attr('data-share-url'),details.canonical);
  assert.equal(html('meta[property="og:type"]').attr('content'),'article');
  const event=load(await (await get('/events/41')).text());
  assert.match(event('meta[property="og:title"]').attr('content'),/Community service day/);
  assert.ok(event('a[href$="/event-registration/41"]').length);
  assert.equal((await get('/events/42')).status,404);
  assert.equal((await manage('redirects',{source:'/our-team',target:id,status:301})).status,409);
  assert.equal((await manage('redirects',{source:'/old-orchard',target:'https://external.example',status:302})).status,400);
  assert.equal((await manage('redirects',{source:'/old-orchard',target:id,status:302})).status,200);
  const redirect=await get('/old-orchard',{redirect:'manual'});
  assert.equal(redirect.status,302);
  assert.equal(redirect.headers.get('location'),'/blog/post/orchard-fixture');
  const seo=await (await manage('seo')).json();
  assert.equal(seo.rows.find(item=>item.id===id).indexable,true);
  assert.match(await (await get('/rss.xml')).text(),/Unique orchard fixture/);
  assert.match(await (await get('/sitemap.xml')).text(),/orchard-fixture/);
  assert.equal((await manage('redirects',{source:'/old-orchard',remove:true})).status,200);
  assert.equal((await get('/old-orchard',{redirect:'manual'})).status,404);
});

test('published newsletter blocks forward only validated consent and preview never contacts the portal',async t=>{
  const calls=[];
  const delivery={siteKey:'synthetic-key',verify:async(captcha,_key,action)=>captcha==='fixture'&&action==='custom_form'};
  const fetcher=async (url,options)=>{
    calls.push([url,options]);
    return url===portal?Response.json({accepted:true},{status:202}):Response.json({items:[]});
  };
  const production=await start(t,{mode:'production',editorKey,delivery,fetcher});
  const preview=await start(t,{delivery,fetcher});
  const form={key:randomUUID(),route:'/',id:homepage.sections[0].blocks[0].id,email:'Sample@Example.test',consent:true,captcha:'fixture',website:''};
  async function install({manage}){
    const draft=await manage('draft',{path:'/',version:0,document:homepage});
    assert.equal(draft.status,200,draft.status===200?'':await draft.text());
    assert.equal((await manage('publish',{path:'/',version:1,revision:0})).status,200);
  }
  async function post(site,body){
    const origin=site===production?'https://www.themoralcoalition.org':site.host;
    return site.get('/submit/newsletter',{
      method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)
    });
  }
  assert.equal((await post(production,form)).status,404);
  await install(production);
  assert.equal((await post(production,{...form,consent:false})).status,400);
  assert.equal((await post(production,{...form,captcha:'invalid'})).status,400);
  assert.equal((await post(production,form)).status,202);
  assert.equal(calls.length,1);
  assert.equal(calls[0][0],portal);
  assert.deepEqual(JSON.parse(calls[0][1].body),{email:'sample@example.test',consent:true});
  await install(preview);
  assert.equal((await post(preview,form)).status,202);
  assert.equal(calls.length,1);
});

test('external link checks pin a public DNS answer and revalidate destinations after redirects',async()=>{
  const calls=[];
  const resolver=async host=>host==='excluded.example.test'
    ?[{address:'192.168.1.20',family:4}]:[{address:'93.184.216.34',family:4}];
  const redirect=async (url,target)=>{
    calls.push([url.hostname,target.address]);
    return {status:302,redirect:'https://excluded.example.test/'};
  };
  const blocked=await checkExternal('https://public.example.test/',{resolver,fetchHeaders:redirect});
  assert.equal(blocked.state,'unverified');
  assert.deepEqual(calls,[['public.example.test','93.184.216.34']]);
  const definitive=await checkExternal('https://public.example.test/',{resolver,fetchHeaders:async(_url,_endpoint,method)=>
    ({status:method==='HEAD'?405:404})});
  assert.equal(definitive.state,'broken');
  assert.equal((await checkExternal('https://public.example.test/',{resolver,fetchHeaders:async()=>({status:403})})).state,'unverified');
  assert.equal((await checkExternal('https://public.example.test/',{resolver,fetchHeaders:async()=>({status:503})})).state,'temporary');
  const probes=[];
  const parametric=await checkExternal('https://public.example.test/form?id=42',{resolver,fetchHeaders:async (url,_target,method)=>{
    probes.push({method,query:url.search});
    return {status:405};
  }});
  assert.equal(parametric.state,'unverified');
  assert.ok(probes.length&&probes.every(({method,query})=>method!=='GET'&&query==='?id=42'),
    'Link checks must preserve the query without activating parameterized URLs.');
});

test('an unavailable feed drops previously cached public events on refresh',async()=>{
  let available=true;
  const events=publicEvents(async()=>available?Response.json({items:[null,{...fixtureEvent,id:'42',description:{bad:true},photo_url:'https://[',recap_description:42},fixtureEvent]}):new Response(null,{status:503}));
  const now=Date.now();
  const initial=await events(now);
  assert.ok(initial.some(item=>item.id===fixtureEvent.id));
  const malformed=initial.find(item=>item.id==='42');
  assert.equal(malformed.description,'');
  assert.equal(malformed.recap,'');
  assert.equal(malformed.photo,null);
  available=false;
  assert.deepEqual(await events(now+60_001),[]);
  assert.equal(events.ready,false);
});
