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
  assert.throws(()=>first.save(slug,0,content,'1'),{status:409});
  assert.equal(first.save(slug,1,structuredClone(content),'1').version,1);
  assert.equal(first.articleSchedules()[0].due,due);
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

test('duplicating a draft checks the original version before copying content',async t=>{
  const {manage}=await start(t);
  const page=articles('original','Original');
  const {id,version}=await (await manage('page',{page})).json();
  const copy={page:articles('duplicate','Duplicate'),from:id,fromVersion:version};
  const {document}=await (await manage('draft?path='+encodeURIComponent(id))).json();
  document.seo.description='Revised description';
  const updated=await (await manage('draft',{path:id,version,document})).json();
  assert.equal((await manage('page',copy)).status,409);
  const created=await manage('page',{...copy,fromVersion:updated.version});
  assert.equal(created.status,201);
  const duplicate=await (await manage('draft?path='+encodeURIComponent((await created.json()).id))).json();
  assert.equal(duplicate.document.seo.description,document.seo.description);
});

test('a blank blog summary previews visible published prose until the author supplies a summary',async t=>{
  const {get,manage}=await start(t);
  const page=articles('reading-room','Reading room');
  page.article.summary='';
  const {id,version}=await (await manage('page',{page})).json();
  const {document}=await (await manage('draft?path='+encodeURIComponent(id))).json();
  const section=document.sections[0];
  document.changes[section.id]={prose:[{type:'p',runs:[{text:'Opening ',marks:['strong']},{text:'sentence.'}]}]};
  document.changes[section.blocks[0].id]={text:'Removed content',removed:true};
  const save=async version=>(await manage('draft',{path:id,version,document})).json();
  const publish=async(version,revision)=>(await manage('publish',{path:id,version,revision})).json();
  const preview=async()=>{
    const blog=load(await (await get('/blog')).text());
    return blog('a[href="'+page.slug+'"]').first().closest('li').find('.collapsible-text p').first().text();
  };
  const saved=await save(version);
  const published=await publish(saved.version,0);
  assert.equal(await preview(),'Opening sentence.');
  document.page.article.summary='Custom introduction';
  const changed=await save(saved.version);
  assert.equal(await preview(),'Opening sentence.');
  await publish(changed.version,published.id);
  assert.equal(await preview(),'Custom introduction');
});

test('blog filters include categories and cards only for published articles',async t=>{
  const {get,manage}=await start(t);
  const index=await (await manage('index')).json();
  const category=index.categories.find(({slug})=>index.pages.some(page=>
    page.id==='/blog/category/'+slug&&page.visibility==='public'));
  const page=articles('library-project','Library project fixture');
  page.article.categories=[category.slug];
  const {id,version}=await (await manage('page',{page})).json();
  const posts=async()=>load(await (await get('/blog')).text());
  const card='[data-post-categories] a[href="'+page.slug+'"]';
  assert.equal((await posts())(card).length,0);
  assert.equal((await manage('publish',{path:id,version,revision:0})).status,200);
  const blog=await posts();
  assert.equal(blog(card).first().closest('[data-post-categories]').attr('data-post-categories'),category.slug);
  assert.ok(blog('.blog-filters option').toArray().some(option=>blog(option).val()===category.slug));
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
  const draft=await (await manage('draft?path='+encodeURIComponent(id))).json();
  const unchanged=await manage('draft',{path:id,version,document:draft.document});
  assert.equal((await unchanged.json()).version,version);
  // Rescheduling with the existing date proves the original schedule survived.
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

test('publishing review lists only the changed shared settings',async t=>{
  const {manage}=await start(t);
  const initial=await (await manage('site-settings')).json();
  assert.deepEqual(initial.changedKeys,[]);
  const links=[{label:'About',href:'/our-mission',children:[{label:'FAQ',href:'/faq'}]}];
  const result=await manage('site-settings',{version:initial.version,settings:{...initial.settings,navigation:links}});
  assert.equal(result.status,200);
  const review=await (await manage('site-settings')).json();
  assert.deepEqual(review.changedKeys,['navigation']);
  assert.deepEqual(review.settings.navigation,links);
  assert.equal(review.pending,true);
  const reset=await manage('site-settings',{version:review.version,settings:initial.settings});
  assert.equal((await reset.json()).pending,false);
});

test('the event listing distinguishes a feed outage from an empty calendar',async t=>{
  const empty=await start(t,{fetcher:async()=>Response.json({items:[]})});
  const down=await start(t,{fetcher:async()=>new Response(null,{status:503})});
  const message=async site=>load(await (await site.get('/events')).text())('[data-site-slot=upcoming]').text();
  assert.match(await message(empty),/no upcoming events/i);
  assert.match(await message(down),/try again/i);
  assert.equal((await down.get('/events/41?calendar=ics')).status,503);
});

test('calendar downloads are public event files with folded, escaped UTC data',async t=>{
  const title='Friends, families; volunteers '+ '🌎'.repeat(28);
  const {get}=await start(t,{fetcher:async()=>Response.json({items:[{...fixtureEvent,title,
    description:'Line one\r\nLine two',location:'Room 1, NJ',ends_at:null}]})});
  const listing=load(await (await get('/events')).text());
  const link=listing('[data-site-slot=upcoming] a[download]').attr('href');
  assert.match(listing('[data-site-slot=upcoming] time').text(),/\bET\b/);
  const result=await get(link);
  assert.match(result.headers.get('content-type'),/^text\/calendar/);
  assert.match(result.headers.get('content-disposition'),/attachment.*\.ics/);
  const text=await result.text();
  assert.ok(text.split('\r\n').every(line=>Buffer.byteLength(line)<=75));
  const lines=text.replaceAll('\r\n ','').split('\r\n');
  const stamp=ms=>new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g,'');
  assert.ok(lines.includes('SUMMARY:'+title.replace(',','\\,').replace(';','\\;')));
  assert.ok(lines.includes('DTSTART:'+stamp(Date.parse(fixtureEvent.starts_at))));
  assert.ok(lines.includes('DTEND:'+stamp(Date.parse(fixtureEvent.starts_at)+3600000)));
  assert.ok(lines.some(line=>line.startsWith('DESCRIPTION:Line one\\nLine two')&&line.includes('placeholder')));
  assert.equal((await get('/events/42?calendar=ics')).status,404);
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
