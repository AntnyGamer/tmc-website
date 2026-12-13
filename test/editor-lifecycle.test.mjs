import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { load } from 'cheerio';
import sharp from 'sharp';
import { createWebsite } from '../server.mjs';

const editorKey='integration-secret-for-testing-0123456789';
const publicOrigin='https://www.themoralcoalition.org';
const standard=(slug,title='Community resources')=>({slug,title,visibility:'public',navigation:true,navOrder:7});
const path='/community-resources';
const imageName='Community photo';

test('authenticated page, publication, article and asset lifecycles leave public readers on a consistent snapshot', async t=>{
  const temporary=await mkdtemp(join(tmpdir(),'tmc-editor-'));
  const website=createWebsite({mode:'production',editorKey,file:join(temporary,'website.sqlite'),
    fetcher:async()=>Response.json({items:[]})});
  const server=website.app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve));
    website.store.close();
    await rm(temporary,{recursive:true,force:true});
  });

  const base='http://127.0.0.1:'+server.address().port;
  const headers={Authorization:'Bearer '+editorKey,'X-TMC-Actor':'42'};
  const get=(url,options={})=>fetch(base+url,options);
  const manage=(route,options={})=>get('/_manage/'+route,{...options,headers:{...headers,...options.headers}});
  const post=(route,body,origin=publicOrigin)=>manage(route,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(origin!==publicOrigin?{'Sec-Fetch-Site':'cross-site'}:{})},body:JSON.stringify(body)});
  const read=async (response,status=200)=>{
    assert.equal(response.status,status,response.status===status?'':await response.clone().text());
    return response.json();
  };
  const draft=id=>manage('draft?'+new URLSearchParams({path:id})).then(response=>read(response));
  const save=(id,previous,page,changes={})=>post('draft',{path:id,version:previous.version,document:{...previous.document,...changes,page}}).then(response=>read(response));
  const publish=(id,version,revision)=>post('publish',{path:id,version,revision}).then(response=>read(response));
  const hasPage=async url=>(await (await get('/sitemap.xml')).text()).includes(publicOrigin+url+'</loc>');
  const html=async url=>load(await(await get(url)).text());

  assert.equal((await get('/_manage/index')).status,404);
  assert.equal((await manage('draft?path=constructor')).status,404);
  assert.equal((await post('page',{page:standard('/api/membership')})).status,400);
  assert.equal((await post('page',{page:standard(path)},'https://somewhere.example')).status,403);
  const page=await read(await post('page',{page:standard(path)}),201);
  assert.equal((await get(path)).status,404);
  assert.equal(await hasPage(path),false);
  const canvas='canvas?'+new URLSearchParams({path:page.id});
  assert.equal((await get('/_manage/'+canvas)).status,404);
  assert.match(await (await manage(canvas)).text(),/Community resources/);
  assert.equal((await post('page',{page:standard(path)})).status,409);

  const settings=await read(await manage('site-settings'));
  const shared={header:'A new shared announcement',footer:'Shared footer message',navigation:[
    {label:'Community',href:path,children:[{label:'Fixture mission submenu',href:'/our-mission'}]}
  ]};
  const stagedSettings=await read(await post('site-settings',{version:settings.version,settings:shared}));
  assert.doesNotMatch(await(await get('/')).text(),/A new shared announcement/);

  const png=await sharp({create:{width:800,height:480,channels:3,background:'#c6f7af'}}).png().toBuffer();
  const upload=(body,name=imageName,type='image/png')=>manage('upload',{method:'POST',
    body,headers:{Origin:publicOrigin,'Content-Type':type,'X-TMC-Media-Name':encodeURIComponent(name)}});
  assert.equal((await upload(Buffer.from('not an image'))).status,415);
  assert.equal((await upload(png,'image','image/svg+xml')).status,403);
  const asset=await read(await upload(png,'../'+imageName),201);
  const cover='/uploads/'+asset.file;
  assert.equal(asset.width,800);
  assert.equal(asset.height,480);
  const responsiveCover='/uploads/'+asset.sizes.find(([,width])=>width>0 && width<asset.width)[0];
  assert.equal((await read(await upload(png),201)).file,asset.file);
  assert.equal((await get(cover)).status,404);
  assert.equal((await get('/_manage/assets'+cover)).status,404);
  assert.equal((await manage('assets'+cover)).headers.get('content-type'),'image/webp');
  const editAsset={file:asset.file,name:imageName,alt:'A green preview',archived:false};
  assert.equal((await read(await post('media-library',editAsset))).alt,editAsset.alt);

  const pending=await draft(page.id);
  const section={id:'new-00000001',title:'Resources',blocks:[{id:'new-00000002',type:'paragraph',text:'Useful local reference'},{id:'new-00000003',type:'button',text:'Read our mission',href:'/our-mission'}]};
  const staged=await save(page.id,pending,standard(path),{sections:[section]});
  const revision=await publish(page.id,staged.version,0);
  assert.equal((await get(path)).status,200);
  assert.match((await html(path))('main').text(),/Useful local reference/);
  assert.ok((await html(path))('main a[href="/our-mission"]').toArray().some(node=>load(node).text().trim()==='Read our mission'));
  assert.ok((await html('/'))('header nav[aria-label="Site"] a[href="'+path+'"]').length);
  assert.equal(await hasPage(path),true);
  assert.equal((await get(cover)).status,404);

  const renamed='/local-resources';
  const next=await save(page.id,await draft(page.id),standard(renamed,'Local resources'));
  const afterRename=await publish(page.id,next.version,revision.id);
  const redirect=await get(path,{redirect:'manual'});
  assert.equal(redirect.status,301);
  assert.equal(redirect.headers.get('location'),renamed);
  assert.equal(await hasPage(path),false);
  assert.equal(await hasPage(renamed),true);
  assert.equal((await post('page',{page:standard(path)})).status,409);
  const duplication=await read(await post('page',{page:standard('/other-resources'),from:page.id}),201);
  assert.match(await(await manage('canvas?'+new URLSearchParams({path:duplication.id}))).text(),/Useful local reference/);
  assert.equal((await get('/other-resources')).status,404);

  const trash=await save(page.id,await draft(page.id),{...standard(renamed),visibility:'trash'});
  const afterTrash=await publish(page.id,trash.version,afterRename.id);
  assert.equal((await get(renamed)).status,404);
  assert.equal((await get(path,{redirect:'manual'})).status,404);
  assert.equal(await hasPage(renamed),false);
  const restored=await read(await post('restore',{version:afterTrash.id,revision:afterRename.id}));
  assert.equal((await get(renamed)).status,200);
  const homepage=await draft('/');
  assert.equal((await post('draft',{path:'/',version:homepage.version,document:{...homepage.document,page:{...standard('/'),visibility:'trash'}}})).status,400);

  const articlePath='/blog/post/community-update';
  const article={...standard(articlePath,'Community update'),navigation:false,article:{author:'TMC communications',
    date:'2026-12-06',summary:'News for the community.',cover:responsiveCover,categories:['members-news'],tags:['outreach']}};
  const index=await read(await manage('index'));
  article.article.categories=[index.categories[0].slug];
  assert.equal((await post('page',{page:{...article,article:{...article.article,cover:'/uploads/'+'a'.repeat(64)+'.webp'}}})).status,400);
  const articleId=await read(await post('page',{page:article}),201);
  assert.equal((await get(articlePath)).status,404);
  assert.equal((await html('/blog'))('a[href="'+articlePath+'"]').length,0);
  assert.equal((await post('media-library',{...editAsset,archived:true})).status,409);
  const fresh=await draft(articleId.id);
  const body=fresh.document.sections.find(section=>section.blocks.some(block=>block.type==='paragraph'));
  assert.ok(body,'A new article must have editable body content.');
  const firstParagraph=body.blocks.find(block=>block.type==='paragraph');
  const articleText='First paragraph.\n\nSecond paragraph. '+ 'longword'.repeat(100);
  fresh.document.changes[firstParagraph.id]={text:articleText};
  const formattedId='new-'+randomUUID();
  body.blocks.push({id:formattedId,type:'paragraph',text:''});
  fresh.document.changes[formattedId]={richText:[{text:'Bold introduction',marks:['strong']},{text:'\nMore information',href:'/our-mission'}]};
  const story='new-'+randomUUID();
  body.blocks.push({id:story,type:'paragraph',text:''});
  const prose=[
    {type:'h2',runs:[{text:'Community news'}]},
    {type:'p',align:'center',lineHeight:1.8,before:8,after:18,runs:[
      {text:'Join us',fontFamily:'gloock',fontSize:24,marks:['strong','em'],color:'#412753',highlight:'#fffbaa',letterSpacing:0.5,href:'/apply'},
      {text:' <img src=x>\nSecond line'}]},
    {type:'ol',runs:[{text:'Meet'}]},{type:'ol',runs:[{text:'Volunteer'}]},
    {type:'blockquote',runs:[{text:'Thank you.'}]}
  ];
  for(const invalid of [{href:'javascript:alert(1)'},{fontFamily:'serif;color:red'},{fontFamily:'/uploads/'+'b'.repeat(64)+'.woff2'},{fontSize:0}]){
    fresh.document.changes[story]={prose:[{type:'p',runs:[{text:'Unsafe',...invalid}]}]};
    assert.equal((await post('draft',{path:articleId.id,version:fresh.version,document:fresh.document})).status,400);
  }
  fresh.document.changes[story]={prose};
  const savedArticle=await save(articleId.id,fresh,article);
  assert.deepEqual((await draft(articleId.id)).document.changes[story].prose,prose);
  assert.equal((await get(articlePath)).status,404);
  const articleVersion=await publish(articleId.id,savedArticle.version,restored.id);
  const published=await html(articlePath);
  assert.equal(published('main h1').text(),article.title);
  assert.ok(published('main').text().includes(article.article.author));
  assert.ok(published('main').text().includes(article.article.summary));
  const component=id=>published('main [data-component="'+id+'"]');
  assert.equal(component(firstParagraph.id).text(),articleText);
  assert.ok(component(formattedId).text().includes('Bold introduction'));
  assert.ok(component(formattedId).find('a[href="/our-mission"]').length);
  const writing=component(story);
  assert.ok(writing.text().includes('Community news'));
  assert.ok(writing.find('a[href="/apply"]').text().includes('Join us'));
  assert.equal(writing.find('img').length,0);
  assert.ok(writing.text().includes('<img src=x>'));
  assert.deepEqual(writing.find('ol li').map((_,item)=>published(item).text()).get(),['Meet','Volunteer']);
  assert.ok(writing.text().includes('Thank you.'));
  assert.ok(published('main [data-share-url]').length,'Published articles must offer sharing.');
  assert.equal((await get(cover)).status,200);
  assert.ok((await html('/blog'))('a[href="'+articlePath+'"]').length);
  assert.ok((await html('/blog/category/'+article.article.categories[0]))('a[href="'+articlePath+'"]').length);
  assert.equal(await hasPage(articlePath),true);

  const unlisted=await save(articleId.id,await draft(articleId.id),{...article,visibility:'unlisted'});
  const afterUnlisted=await publish(articleId.id,unlisted.version,articleVersion.id);
  assert.equal((await get(articlePath)).headers.get('x-robots-tag'),'noindex');
  assert.equal(await hasPage(articlePath),false);
  assert.equal((await html('/blog'))('a[href="'+articlePath+'"]').length,0);

  shared.navigation[0].href=renamed;
  const settingsWithNewURL=await read(await post('site-settings',{version:stagedSettings.version,settings:shared}));
  await read(await post('site-settings',{version:settingsWithNewURL.version,revision:afterUnlisted.id}));
  for(const route of ['/','/our-mission']){
    const $=await html(route);
    assert.ok($('header nav a[href="'+renamed+'"]').toArray().some(node=>$(node).text().trim()===shared.navigation[0].label));
    assert.match($('header').text(),/A new shared announcement/);
    assert.match($('footer').text(),/Shared footer message/);
    assert.ok($('header nav[aria-label="Site"] a[href="/our-mission"]').toArray().some(node=>$(node).text().trim()===shared.navigation[0].children[0].label));
  }
});

test('shared section copies, uploaded crops and fonts, and custom intake cross the draft and publication boundaries', async t=>{
  const temporary=await mkdtemp(join(tmpdir(),'tmc-advanced-editor-'));
  const challenges=[];
  const website=createWebsite({mode:'production',editorKey,file:join(temporary,'site.sqlite'),
    delivery:{siteKey:'fixture-only',verify:async(token,_id,action)=>{challenges.push(action);return token==='verified';}},
    fetcher:async()=>Response.json({items:[]})});
  const listener=website.app.listen(0,'127.0.0.1');
  await once(listener,'listening');
  t.after(async()=>{
    await new Promise(resolve=>listener.close(resolve));
    website.store.close();
    await rm(temporary,{recursive:true,force:true});
  });
  const base='http://127.0.0.1:'+listener.address().port;
  const get=(url,options)=>fetch(base+url,options);
  const manage=(route,{actor='42',...options}={})=>get('/_manage/'+route,{...options,
    headers:{Authorization:'Bearer '+editorKey,'X-TMC-Actor':actor,...options.headers}});
  const post=(route,body)=>manage(route,{method:'POST',body:JSON.stringify(body),headers:{'Content-Type':'application/json'}});
  const withJson=async(response,status=200)=>{
    assert.equal(response.status,status,response.status===status?'':await response.clone().text());
    return response.json();
  };
  const key=()=> 'new-'+randomUUID();
  const first=load(await(await manage('canvas?path=/')).text())('main > section[data-component]').first().attr('data-component');
  const original=await withJson(await manage('section-source?'+new URLSearchParams({source:'home',component:first})));
  assert.ok(original.keys.includes(first));
  const copiedText=load(original.html).text().trim();
  assert.ok(copiedText);
  const imported={id:key(),title:'Copied section',blocks:[],imported:{source:'home',component:first,count:original.keys.length}};
  const template={section:true,value:imported,changes:{[imported.id]:{layerName:'Shared copy fixture'}}};
  const shared=await withJson(await post('templates',template),201);
  assert.equal((await get('/_manage/templates')).status,404);
  assert.ok((await withJson(await manage('templates',{actor:'56'}))).some(item=>item.id===shared.id));
  const malformed={...template,changes:{'new-unknown':{text:'Outside this template'}}};
  assert.equal((await post('templates',malformed)).status,400);

  const upload=(body,mediaType,fileName)=>manage('upload',{method:'POST',body,headers:{'Content-Type':mediaType,'X-TMC-Media-Name':fileName}});
  const font=await readFile(new URL('../node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2',import.meta.url));
  assert.equal((await upload(Buffer.from('not a font'),'font/woff2','invalid.woff2')).status,415);
  const uploadedFont=await withJson(await upload(font,'font/woff2','example.woff2'),201);
  assert.equal((await get('/uploads/'+uploadedFont.file)).status,404);
  const png=await sharp({create:{width:800,height:480,channels:3,background:'#6900a6'}}).png().toBuffer();
  const image=await withJson(await upload(png,'image/png','example.png'),201);
  const source='/uploads/'+image.file;
  const box={x:25,y:25,w:50,h:50,fx:75,fy:30};
  const crop=await withJson(await post('crop',{source,box}),201);
  assert.deepEqual([crop.width,crop.height],[400,240]);
  assert.equal((await post('crop',{source,box:{...box,w:100}})).status,400);
  assert.equal((await get('/uploads/'+crop.file)).status,404);
  assert.equal((await post('media-batch',{files:[crop.file,'nonexistent.webp'],archived:true})).status,404);
  assert.equal((await withJson(await manage('media-library'))).assets.find(item=>item.file===crop.file).archived,false);

  const formId=key(),imageId=key(), email='field-'+randomUUID(), consentText='I agree to the test submission statement.';
  const section={id:key(),title:'Fixture',blocks:[
    {id:imageId,type:'image',src:'/uploads/'+crop.file,alt:'Fixture'},
    {id:formId,type:'form',config:{title:'Fixture intake',destination:'notify',consent:consentText,success:'Fixture received.',
      fields:[{id:email,type:'email',label:'Reply address',required:true}]}},
    {id:key(),type:'gallery',images:[{src:source,alt:'Full image'}],display:{mode:'carousel',viewer:'lightbox',gap:12,ratio:'4 / 3',interval:0}},
    {id:key(),type:'popup',config:{title:'Fixture popup',text:'Fixture copy',button:'Open details',trigger:'click',threshold:5}}
  ]};
  section.groups=[{id:key(),members:[imageId,formId]}];
  const page=await withJson(await manage('draft?path=/our-mission'));
  assert.ok(!load(await(await get('/our-mission')).text())('main').text().includes(copiedText));
  const settings=await withJson(await manage('site-settings'));
  const siteSettings={headings:'/uploads/'+uploadedFont.file,stickyHeader:true,typography:{heading:{weight:700}},
    headerLayout:{layout:'row',mobile:'stack',align:'space-between',width:1200,padding:12,gap:10,blocks:[{type:'menu',align:'start'}]}};
  const global=await withJson(await post('site-settings',{version:settings.version,settings:siteSettings}));
  const saved=await withJson(await post('draft',{path:'/our-mission',version:page.version,document:{...page.document,sections:[imported,section],
    changes:{[imageId]:{crop:{source,box},styles:{desktop:{objectPosition:'75% 30%'}}}}}}));
  const request={key:randomUUID(),route:'/our-mission',id:formId,values:{[email]:'person@example.test'},consent:true,website:'',captcha:'verified'};
  const send=(data=request,origin=publicOrigin)=>get('/submit/custom',{method:'POST',body:JSON.stringify(data),
    headers:{'Content-Type':'application/json',Origin:origin}});
  assert.equal((await send()).status,404);
  assert.doesNotMatch(await(await get('/our-mission')).text(),/Fixture intake/);
  const revision=await withJson(await post('publish',{path:'/our-mission',version:saved.version,revision:page.revision}));
  await withJson(await post('site-settings',{version:global.version,revision:revision.id}));
  const published=load(await(await get('/our-mission')).text());
  assert.match(published('main').text(),/Fixture intake/);
  assert.ok(published('main').text().includes(copiedText));
  assert.equal(new Set(published('[id]').toArray().map(node=>node.attribs.id)).size,published('[id]').length);
  assert.equal(published('script[src="/_manage/editor.js"]').length,0);
  assert.equal(published('[data-managed-form="new-unknown"]').length,0);
  assert.equal((await get('/uploads/'+uploadedFont.file)).headers.get('content-type'),'font/woff2');
  assert.equal((await get('/uploads/'+crop.file)).status,200);
  assert.equal((await post('media-batch',{files:[crop.file],archived:true})).status,409);
  assert.equal((await send({...request,consent:false})).status,400);
  assert.equal((await send({...request,values:{[email]:'not-an-email'}})).status,400);
  assert.equal((await send(request,'https://other.example')).status,403);
  assert.equal((await send({...request,captcha:'invalid'})).status,400);
  await withJson(await send(),202);
  await withJson(await send(),202);
  assert.deepEqual(challenges,['custom_form','custom_form']);
  assert.equal((await get('/_manage/form-inbox')).status,404);
  const [entry]=await withJson(await manage('form-inbox',{actor:'56'}));
  assert.equal(entry.consent,consentText);
  assert.equal(entry.answers[0].value,'person@example.test');
  assert.equal(website.store.pendingContact(Date.now()).length,1);
  assert.doesNotMatch(await(await get('/our-mission')).text(),/person@example\.test/);
  website.store.receive('a'.repeat(64),'contact-preview',{firstName:'Fixture',lastName:'',email:'test@example.test',
    inquiry:'',message:'＝1+1'});
  website.store.receive('b'.repeat(64),'contact-preview',{firstName:'Fixture',lastName:'',email:'test@example.test',
    inquiry:'',message:'=1+1'});
  assert.equal((await get('/_manage/form-inbox-export')).status,404);
  const exported=await (await manage('form-inbox-export',{actor:'56'})).text();
  for(const formula of ['=1+1','＝1+1'])assert.ok(exported.includes(String.fromCharCode(34,39)+formula+'"'),'Spreadsheet formulas must be escaped.');

});

test('the team collection is protected, uses published portraits and rolls back with the page',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'tmc-team-'));
  const site=createWebsite({mode:'production',editorKey,uploadDirectory:directory,
    fetcher:async()=>Response.json({items:[]})});
  const listener=site.app.listen(0,'127.0.0.1');
  await once(listener,'listening');
  t.after(async()=>{
    await new Promise(resolve=>listener.close(resolve));
    site.store.close();
    await rm(directory,{recursive:true,force:true});
  });
  const base='http://127.0.0.1:'+listener.address().port;
  const get=(path,options)=>fetch(base+path,options);
  const admin={Authorization:'Bearer '+editorKey,'X-TMC-Actor':'42'};
  const manage=(path,options={})=>get('/_manage/'+path,{...options,headers:{...admin,...options.headers}});
  const post=(path,data)=>manage(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const json=async(response,status=200)=>{
    assert.equal(response.status,status,response.status===status?'':await response.clone().text());
    return response.json();
  };
  const teamPath='/our-team';
  const draft=await json(await manage('draft?path='+teamPath));
  const names=async response=>{
    const $=load(await response.text());
    return $('.team-name').map((_,node)=>$(node).text()).get();
  };
  const originalNames=await names(await get(teamPath));
  assert.deepEqual(originalNames,draft.originalTeam.map(member=>member.title));
  assert.equal((await get('/_manage/draft?path='+teamPath)).status,404);

  const png=await sharp({create:{width:240,height:360,channels:3,background:'#705185'}}).png().toBuffer();
  const upload=await json(await manage('upload',{method:'POST',body:png,headers:{'Content-Type':'image/png','X-TMC-Media-Name':'fixture.png'}}),201);
  const portrait='/uploads/'+upload.file;
  const members=draft.originalTeam.slice(0,4).reverse();
  members.push({_id:randomUUID(),title:'Fixture volunteer',role:'Mentor',description:'Literacy & <mentoring>',photo:portrait,altText:'Volunteer portrait'});
  const document={...draft.document,teamMembers:members};
  assert.equal((await post('draft',{path:'/',version:0,document})).status,400);
  const invalid={...document,teamMembers:[{...members[0],photo:'/media/not-a-portrait.webp'}]};
  assert.equal((await post('draft',{path:teamPath,version:draft.version,document:invalid})).status,400);
  const saved=await json(await post('draft',{path:teamPath,version:draft.version,document}));
  assert.equal((await post('draft',{path:teamPath,version:draft.version,document})).status,409);
  assert.equal((await get(portrait)).status,404);
  assert.deepEqual(await names(await get(teamPath)),originalNames);
  assert.deepEqual(await names(await manage('canvas?path='+teamPath)),members.map(member=>member.title));
  const release=await json(await post('publish',{path:teamPath,version:saved.version,revision:draft.revision}));
  const page=load(await(await get(teamPath)).text());
  assert.ok(page('main img').toArray().some(node=>node.attribs.alt===members.at(-1).altText && node.attribs.src===portrait));
  assert.ok(page('main').text().includes(members.at(-1).description));
  assert.equal(page('mentoring').length,0);
  const publicPortrait=await get(portrait);
  assert.equal(publicPortrait.status,200);
  assert.match(publicPortrait.headers.get('cache-control'),/\bno-cache\b/);
  const portraitETag=publicPortrait.headers.get('etag');

  const copy=await json(await post('page',{page:standard('/team-fixture-copy'),from:teamPath}),201);
  const copied=await json(await post('publish',{path:copy.id,version:copy.version,revision:release.id}));
  assert.deepEqual(await names(await get('/team-fixture-copy')),members.map(member=>member.title));

  await json(await post('restore',{revision:0,version:copied.id}));
  assert.deepEqual(await names(await get(teamPath)),originalNames);
  assert.equal((await get(portrait,{headers:{'If-None-Match':portraitETag}})).status,404);
});
