import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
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
    {label:'Community',href:path,children:[{label:'Mission',href:'/our-mission'}]}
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
  const responsiveCover='/uploads/'+asset.sizes.find(([,width])=>width===720)[0];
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
  assert.equal((await html(path))('a.site-action').attr('href'),'/our-mission');
  assert.equal((await html('/'))('header nav[aria-label="Site"] a[href="'+path+'"]').length,1);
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
  const articleVersion=await publish(articleId.id,articleId.version,restored.id);
  const published=await html(articlePath);
  assert.equal(published('main h1').text(),article.title);
  assert.match(published('main').text(),/TMC communications.*News for the community/s);
  assert.equal((await get(cover)).status,200);
  assert.equal((await html('/blog'))('a[href="'+articlePath+'"]').length,1);
  assert.equal((await html('/blog/category/'+article.article.categories[0]))('a[href="'+articlePath+'"]').length,1);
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
    assert.equal($('header nav a[href="'+renamed+'"]').first().text(),'Community');
    assert.match($('header').text(),/A new shared announcement/);
    assert.match($('footer').text(),/Shared footer message/);
    assert.equal($('header nav[aria-label="Site"] .managed-menu-sub a[href="/our-mission"]').length,1);
  }
});
