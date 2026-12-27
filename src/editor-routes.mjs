import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { Router,json,raw,static as serveStatic } from 'express';
import { z } from 'zod';
import { cropRequest, documentSchema, emptyDocument, templateSchema } from './document.mjs';
import { eventDependency, eventsForPage } from './events.mjs';
import { commitPage,descriptor,livePage,newPageId,pageCatalogue,pageRecord,pageSettingsSchema,reservePage } from './pages.mjs';
import {socialLinks} from './socials.mjs';
import { siteSettingsId,siteSettingsSchema,validateSiteAssets } from './site-settings.mjs';
import { uploadLimit } from './media-library.mjs';
import {eventAlbums} from './widgets.mjs';
import { buildPage, sharedSettings, importPreview, media, seed } from './render.mjs';
import {teamPageId,appendArticleBody} from '../editor/components.js';
import {publicMetadata} from './public-discovery.mjs';

const file = path => fileURLToPath(new URL('../' + path, import.meta.url));
const equals = (left, right) => timingSafeEqual(createHash('sha256').update(left).digest(), createHash('sha256').update(right).digest());
const version = z.number().int().nonnegative();
const writeDraft = z.strictObject({ path: z.string(), version, document: documentSchema });
const publication = z.strictObject({ path: z.string(), version, revision: version, sharedVersion:version.optional() });
const restore = z.strictObject({ version, revision: version });
const discard = z.strictObject({ path: z.string(), version });
const create = z.strictObject({ page: pageSettingsSchema, from:z.string().max(180).optional(), fromVersion:version.optional() });
const mediaEdit=z.strictObject({file:z.string(),name:z.string().min(1).max(120),alt:z.string().max(350),archived:z.boolean()});
const mediaBatch=z.strictObject({files:z.array(z.string().max(80)).min(1).max(100)
  .refine(files=>new Set(files).size===files.length),archived:z.boolean()});
const settingsDraft=z.strictObject({version,settings:siteSettingsSchema});
const settingsPublish=z.strictObject({version,revision:version});
const bad = message => Object.assign(Error(message), { status: 400 });
const contentOnly=({aliases,publishedDate,...content}={})=>content;
const samePage=(left,right)=>isDeepStrictEqual(contentOnly(left??emptyDocument()),contentOnly(right??emptyDocument()));
function effectiveSettings(document,documents){
  const settings=sharedSettings(document,documents['/']);
  return {...settings,socials:socialLinks(settings.socials)};
}
const sameSettings=(left,right,documents)=>isDeepStrictEqual(effectiveSettings(left,documents),effectiveSettings(right,documents));
const sharedPublication=version=>({path:siteSettingsId,version,same:sameSettings});

const articleVersion=doc=>createHash('sha256').update(JSON.stringify(contentOnly(doc??undefined))).digest('hex');
const sourcePath=z.string().max(180).regex(/^\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/i);
const unsafeSource=/^\/(?:_|api(?:\/|$)|analytics(?:\/|$)|assets(?:\/|$)|submit(?:\/|$)|search(?:\/|$)|events\/\d+(?:\/|$)|media(?:\/|$)|uploads(?:\/|$)|layout(?:\/|$)|fonts(?:\/|$)|health(?:\/|$)|error404(?:\/|$))/i;
const inboxQuery=z.strictObject({before:z.string().max(90).optional(),q:z.string().trim().max(120).optional(),
  read:z.enum(['','read','unread']).optional(),kind:z.enum(['','contact','contact-preview','custom-inbox','custom-notify','custom-preview']).optional()});
const csv=value=>'"'+String(value??'').replace(/^([\s\uFEFF]*[=+@\-＝＋＠－]|[\r\n\t])/u,"'$1").replaceAll('"','""')+'"';

export function commitScheduledArticle(path,draft,documents){
  const page=pageRecord(seed,path,draft);
  if(!page?.article||!['public','unlisted'].includes(page.visibility))throw bad('Choose a live article draft.');
  return commitPage(seed,path,draft,documents);
}


export function registerEditor(app, { store, key, allowLocal, getEvents, library, links, invalidatePages }) {
  const router = Router();
  let receivingUpload=false;
  app.use('/_manage', router);
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('X-Robots-Tag', 'noindex, nofollow');
    const bearer = req.get('authorization') ?? '';
    const actor = req.get('x-tmc-actor') ?? '';
    const authenticated = key.length >= 32 && equals(bearer, 'Bearer ' + key) && /^\d{1,18}$/.test(actor);
    if (authenticated) {
      req.siteActor = actor;
      req.portal = true;
    } else if (allowLocal && /^(?:127\.0\.0\.1|\[::1\]|localhost)(?::\d+)?$/i.test(req.get('host')??'') &&
      req.socket.remoteAddress === '127.0.0.1' &&
      !['forwarded','x-forwarded-for','x-forwarded-host','x-forwarded-proto','x-real-ip','cf-connecting-ip'].some(header=>req.get(header)!==undefined)) {
      req.siteActor = 'local-preview';
    } else return res.sendStatus(404);
    if (req.method === 'POST' && ((req.path==='/upload'?!req.is(['image/png','image/jpeg','image/webp','image/avif','video/mp4','font/woff2']):!req.is('application/json')) || req.get('sec-fetch-site') === 'cross-site' ||
      (!authenticated && req.get('origin') !== req.protocol + '://' + req.get('host')))) return res.sendStatus(403);
    res.set('X-Frame-Options', 'SAMEORIGIN');
    res.set('Content-Security-Policy', "default-src 'self'; base-uri 'none'; object-src 'none'; script-src 'self'; style-src 'self'; frame-ancestors 'self'; form-action 'none'; img-src 'self' data:; frame-src 'self'");
    next();
  });
  router.use(json({limit:'512kb',strict:true}));
  const parse = (schema, data) => {
    const result = schema.safeParse(data);
    if (!result.success) throw bad(result.error.issues[0]?.message ?? 'Invalid data.');
    return result.data;
  };
  function findPage(id,doc) {
    const page = typeof id==='string' && pageRecord(seed,id,doc??store.draft(id).document);
    if(!page)throw Object.assign(Error('Page not found.'),{status:404});
    return page;
  }
  function validateAddress(id, page){
    reservePage(seed, store.published().documents, id, page);
    reservePage(seed, store.draftDocuments(), id, page);
    if(store.redirect(page.path))throw Object.assign(Error('A manual redirect uses that address.'),{status:409});
  }
  const valid = (page, doc) => {
    if((doc.teamMembers||doc.teamLabels) && page.id!==teamPageId)throw bad('Edit team members on the Our Team page.');
    if(doc.teamMembers?.some(member=>!library.isImage(member.photo)))throw bad('Choose an available portrait for each team member.');
    if (doc.page?.article?.cover && !library.isImage(doc.page.article.cover)) throw bad('Select an available cover image.');
    try { buildPage(page, { document: doc, strict:true,library }); }
    catch (error) { throw bad(error.message); }
  };
  router.get('/ready', (_req,res)=>res.sendStatus(204));
  router.get('/automation-events',(req,res)=>req.portal&&req.siteActor==='0'?res.json(store.automationSignals()):res.sendStatus(404));
  router.get('/', (_req, res) => res.sendFile('index.html', { root: file('editor/') }));
  // Reuse the portal's editor asset route. Only article editors load the writing tools.
  let articleBundle;
  router.get('/editor.js', async (req,res)=>{
    if(req.query.canvas==='tools')return res.sendFile('canvas-tools.js',{root:file('editor/')});
    if(!Object.hasOwn(req.query,'article'))return res.sendFile('editor.js',{root:file('editor/')});
    articleBundle??=import('esbuild').then(({build})=>build({
      entryPoints:[file('editor/article.js')],bundle:true,format:'esm',minify:true,write:false
    })).then(result=>result.outputFiles[0].text).catch(error=>{articleBundle=null;throw error;});
    res.type('js').send(await articleBundle);
  });
  router.get('/components.js', (_req,res)=>res.sendFile('components.js',{root:file('editor/')}));
  router.get('/editor.css', (_req, res) => res.sendFile('editor.css', { root: file('editor/') }));
  router.get('/sortable.js', (_req, res) => res.sendFile('Sortable.min.js', { root: file('node_modules/sortablejs/') }));
  router.use('/assets/media', serveStatic(file('public/media/'), { index:false, redirect:false, fallthrough:false }));
  for (const assets of ['crops', 'posters', 'apply']) {
    router.use('/assets/' + assets, serveStatic(file('public/' + assets + '/'), { index:false, redirect:false, fallthrough:false }));
  }
  router.get('/assets/uploads/:name',(req,res)=>{
    if(!library.record(req.params.name))return res.sendStatus(404);
    return res.sendFile(req.params.name,{root:library.directory,dotfiles:'deny'});
  });
  router.get('/media-library',(_req,res)=>res.json({assets:library.files(),uploads:library.enabled}));
  router.post('/media-library',(req,res)=>{
    const {file,...fields}=parse(mediaEdit,req.body);
    const updated=library.update(file,fields);
    invalidatePages();
    res.json(updated);
  });
  router.post('/media-batch',(req,res)=>{
    const {files,archived}=parse(mediaBatch,req.body);
    store.updateMediaBatch(files,archived);
    invalidatePages();
    res.json({count:files.length});
  });
  router.post('/crop',async(req,res)=>{
    const {source,box}=parse(cropRequest,req.body);
    const asset=await library.crop(source,box);
    invalidatePages();
    res.status(201).json(asset);
  });
  router.get('/templates',(_req,res)=>res.json(store.templates()));
  router.post('/templates',(req,res)=>{
    if (Object.hasOwn(req.body??{},'remove')) {
      const {remove}=parse(z.strictObject({remove:z.uuid()}),req.body);
      if(!store.removeTemplate(remove))return res.sendStatus(404);
      return res.json({removed:true});
    }
    const template=parse(templateSchema,req.body);
    valid(findPage('/'),{...emptyDocument(),sections:[template.value],changes:template.changes});
    res.status(201).json({id:store.saveTemplate(randomUUID(),template,req.siteActor)});
  });
  router.post('/upload',(_req,res,next)=>{
    if(receivingUpload)return res.status(429).json({error:'Another upload is processing. Retry in a moment.'});
    receivingUpload=true;
    res.once('close',()=>{receivingUpload=false;});
    next();
  },raw({type:()=>true,limit:uploadLimit}),async(req,res)=>{
    const name=req.get('x-tmc-media-name')??'';
    if(name.length>600)throw bad('The asset name is too long.');
    let decoded;
    try{decoded=decodeURIComponent(name);}catch{throw bad('The asset name could not be read.');}
    const uploaded=await library.upload(req.body,req.get('content-type').split(';')[0].trim().toLowerCase(),decoded);
    invalidatePages();
    return res.status(201).json(uploaded);
  });
  router.get('/index', (_req,res)=>{
    const published=store.published();
    const drafts=store.draftDocuments();
    const routes=pageCatalogue(seed,{...published.documents,...drafts});
    res.json({
      pages:[...routes.byId.values()].map(page=>({id:page.id,path:page.path,title:page.title,defaultHeading:page.defaultHeading,visibility:page.visibility})),
      categories:seed.categories.map(({slug,label,title})=>({slug,label:label||title})),
      media:Object.keys(media).filter(name=>!name.endsWith('.mp4'))
    });
  });
  router.get('/articles',(_req,res)=>{
    const {documents}=store.published();
    const drafts=store.draftDocuments();
    const schedules=new Map(store.articleSchedules().map(item=>[item.path,item]));
    const pages=pageCatalogue(seed,{...documents,...drafts});
    res.json([...pages.byId.values()].filter(page=>page.article).map(page=>{
      const initial=pageRecord(seed,page.id,documents[page.id]);
      const saved=store.draft(page.id);
      const schedule=schedules.get(page.id);
      const edited=Boolean(drafts[page.id]&&!isDeepStrictEqual(contentOnly(drafts[page.id]),contentOnly(documents[page.id])));
      const published=Boolean(initial&&['public','unlisted'].includes(initial.visibility));
      return {id:page.id,title:page.heading,path:page.path,published,edited,version:saved.version,savedAt:saved.savedAt,
        date:page.article.date,cover:page.article.cover,publishedPath:published?initial.path:null,publishedVisibility:published?initial.visibility:null,visibility:page.visibility,schedule,
        state:page.visibility==='trash'?'trashed':schedule&&!schedule.failure?'scheduled':edited||!published?'draft':'published'};
    }));
  });
  router.get('/article-campaign',(req,res)=>{
    const query=parse(z.strictObject({path:z.string().max(180),digest:z.string().regex(/^[a-f0-9]{64}$/).optional()}),req.query);
    const draft=store.draft(query.path);
    const {documents}=store.published();
    const current=pageRecord(seed,query.path,documents[query.path]);
    const ready=Boolean(current?.article&&current.indexable&&documents[query.path]?.seo?.indexable!==false&&
      (!query.digest||query.digest===articleVersion(documents[query.path])));
    if(query.digest)return res.json({ready,canonical:ready?current.canonical:null});
    const page=findPage(query.path,draft.document);
    if(!page.article||!page.indexable||draft.document?.seo?.indexable===false)throw bad('Choose a public article draft.');
    return res.json({id:page.id,title:page.heading,summary:page.article.summary,canonical:page.canonical,
      cover:page.article.cover,digest:articleVersion(draft.document),scheduled:store.articleSchedules().find(item=>item.path===page.id&&!item.failure)?.due??null,
      ready:ready&&articleVersion(draft.document)===articleVersion(documents[page.id])});
  });
  router.post('/article-schedule',(req,res)=>{
    const path=findPage(req.body?.path).id;
    if(req.body.cancel===true){
      const {version:expected,due}=parse(z.strictObject({path:z.string(),cancel:z.literal(true),version,due:z.iso.datetime()}),req.body);
      return res.json({cancelled:store.cancelSchedule(path,expected,due)});
    }
    const {due,previousDue,version:expected}=parse(z.strictObject({path:z.string(),version,due:z.iso.datetime(),previousDue:z.iso.datetime().nullable().optional()}),req.body);
    const time=Date.parse(due);
    if(time<=Date.now()||time>Date.now()+366*86400_000)throw bad('Choose a future time within the next year.');
    res.json(store.scheduleArticle(path,expected,new Date(time).toISOString(),req.siteActor,(draft,documents)=>{
      commitScheduledArticle(path,draft,documents);
      valid(findPage(path,draft),draft);
    },previousDue));
  });
  router.get('/seo',(_req,res)=>{
    const {documents}=store.published();
    const pages=[...pageCatalogue(seed,documents).byId.values()].filter(page=>page.id!=='/error404')
      .map(page=>publicMetadata(page,documents[page.id]));
    const duplicates={title:new Map(),description:new Map()};
    for(const page of pages.filter(item=>item.indexable)){
      for(const field of Object.keys(duplicates)){
        const value=page[field].trim().toLowerCase();
        if(value)duplicates[field].set(value,(duplicates[field].get(value)??0)+1);
      }
    }
    res.json({sitemap:'/sitemap.xml',rows:pages.map(page=>({...page,
      issues:['title','description'].flatMap(field=>!page[field].trim()?['Missing '+field]:
        page.indexable&&duplicates[field].get(page[field].trim().toLowerCase())>1?['Duplicate '+field]:[])}))});
  });
  router.get('/link-scan',(_req,res)=>res.json(links.status()));
  router.post('/link-scan',(_req,res)=>{
    if(!links.start())return res.status(409).json({error:'A scan is running or recently started.'});
    res.status(202).json({started:true});
  });
  router.get('/redirects',(_req,res)=>{
    const catalogue=pageCatalogue(seed,store.published().documents);
    res.json({
      automatic:[...catalogue.aliases].map(([source,destination])=>({source,destination,status:301})),
      manual:store.redirects().map(item=>({...item,destination:catalogue.byId.get(item.target)?.path??'',active:Boolean(catalogue.paths.get(catalogue.byId.get(item.target)?.path))})),
      destinations:[...catalogue.paths.values()].filter(page=>page.id!=='/error404').map(page=>({id:page.id,path:page.path,title:page.heading}))
    });
  });
  router.post('/redirects',(req,res)=>{
    if(req.body?.remove===true){
      const {source}=parse(z.strictObject({source:sourcePath,remove:z.literal(true)}),req.body);
      return res.json({removed:store.removeRedirect(source)});
    }
    const {source,target,status}=parse(z.strictObject({source:sourcePath,target:z.string().max(180),
      status:z.union([z.literal(301),z.literal(302),z.literal(307),z.literal(308)])}),req.body);
    const {documents}=store.published();
    const catalogue=pageCatalogue(seed,documents);
    const drafts=pageCatalogue(seed,{...documents,...store.draftDocuments()});
    const destination=catalogue.byId.get(target);
    if(!destination||!livePage(destination)||destination.id==='/error404')throw bad('Choose a published website page.');
    if(unsafeSource.test(source)||catalogue.aliases.has(source)||catalogue.aliases.has(source+'/')||
      [...drafts.byId.values(),...catalogue.byId.values()].some(page=>page.path.toLowerCase()===source.toLowerCase())){
      throw Object.assign(Error('The address is reserved or already used by a page or automatic redirect.'),{status:409});
    }
    store.saveRedirect(source,target,status);
    return res.json({source,destination:destination.path,status});
  });
  router.post('/page', (req,res)=>{
    const {page:fields,from,fromVersion}=parse(create,req.body);
    const source=from?store.draft(from):null;
    if(fromVersion!==undefined&&source?.version!==fromVersion){
      throw Object.assign(Error('The original draft changed. Reload it before duplicating.'),{status:409});
    }
    const id=newPageId();
    const doc=source?.document;
    const template=from?findPage(from,doc??emptyDocument()).key:undefined;
    const created={...(doc??emptyDocument()),page:fields};
    if(!from&&fields.article)appendArticleBody(created);
    if(template)created.template=template;
    // A duplicate starts with its own public title and revision history.
    created.seo={...created.seo};
    delete created.seo.title;
    delete created.aliases;
    delete created.teamMembers;delete created.teamLabels;
    delete created.publishedDate;
    const page=findPage(id,created);
    validateAddress(id,page);
    valid(page,created);
    res.status(201).json({id,...store.save(id,0,created,req.siteActor)});
  });
  router.get('/draft', (req, res) => {
    const page = findPage(req.query.path);
    const draft=store.draft(page.id);
    const original=draft.document??emptyDocument();
    const {id,documents}=store.published();
    const {template:_template,aliases:_aliases,publishedDate:_date,...content}=original;
    const originalTeam=page.id===teamPageId?{originalTeam:seed.cms.TmcTeamMembers.map(({position:_position,...member})=>member)}:{};
    res.json({...draft,document:content,settings:descriptor(page),revision:id,pending:!samePage(original,documents[page.id]),
      sharedPending:!sameSettings(store.draft(siteSettingsId).document,documents[siteSettingsId],documents),...originalTeam});

  });
  router.post('/draft', (req, res) => {
    const payload = parse(writeDraft, req.body);
    const initial=findPage(payload.path);
    const existing=store.draft(initial.id).document;
    const doc={...payload.document};
    if(!doc.page&&existing?.page)doc.page=existing.page;
    if(existing?.template)doc.template=existing.template;
    const page=findPage(initial.id,doc);
    validateAddress(initial.id,page);
    valid(page,doc);
    const saved=store.save(page.id,payload.version,doc,req.siteActor);
    res.json({...saved,pending:!samePage(doc,store.published().documents[page.id])});
  });
  router.post('/discard', (req, res) => {
    const payload = parse(discard, req.body);
    const page=findPage(payload.path);
    const prior=store.draft(page.id).document;
    const fallback=page.custom?{...emptyDocument(),page:prior.page,template:prior.template}:undefined;
    res.json(store.discard(page.id,payload.version,req.siteActor,fallback));
  });
  router.post('/publish', (req, res) => {
    const payload = parse(publication, req.body);
    const page=findPage(payload.path);
    const entries=[{path:page.id,version:payload.version,same:samePage,
      prepare:(draft,documents)=>commitPage(seed,page.id,draft,documents)}];
    if(payload.sharedVersion!==undefined)entries.push(sharedPublication(payload.sharedVersion));
    res.json(store.publishDrafts(entries,payload.revision,req.siteActor));
  });
  router.get('/site-settings',(req,res)=>{
    const draft=store.draft(siteSettingsId);
    const {id,documents}=store.published();
    const settings=effectiveSettings(draft.document,documents);
    const current=effectiveSettings(documents[siteSettingsId],documents);
    const defaults={};
    if(req.query.faq==='true'){
      defaults.faq=sharedSettings({},null).faq;
      // Compare known FAQ fields, independent of JSON property order.
      const canonical=groups=>JSON.stringify(groups.map(group=>[group.id,group.label,group.questions.map(item=>[item.title,item.answer,item.homePosition??null])]));
      const expected=canonical(defaults.faq);
      defaults.faqPublishedMatches=canonical(current.faq)===expected;
      defaults.faqDraftMatches=canonical(settings.faq)===expected;
    }
    if(req.query.media==='albums'&&!settings.albums){
      defaults.albums=eventAlbums(seed.cms.TmcEventPhotos).map(album=>album.map(({gallery,photo,altText,caption,description})=>
        ({gallery,photo,altText,caption,description})));
    }
    if(req.query.media==='featuredVideos'&&!settings.featuredVideos)defaults.featuredVideos=seed.cms.TmcFeaturedVideos;
    const changedKeys=Object.keys({...current,...settings}).filter(key=>!isDeepStrictEqual(current[key],settings[key]));
    res.json({version:draft.version,revision:id,defaults,pending:changedKeys.length>0,changedKeys,settings});
  });
  router.post('/site-settings',(req,res)=>{
    if(Object.hasOwn(req.body??{},'settings')){
      const payload=parse(settingsDraft,req.body);
      try{validateSiteAssets(payload.settings,library);}catch(error){throw bad(error.message);}
      const saved=store.save(siteSettingsId,payload.version,payload.settings,req.siteActor);
      const {documents}=store.published();
      return res.json({...saved,settings:payload.settings,pending:!sameSettings(payload.settings,documents[siteSettingsId],documents)});
    }
    const payload=parse(settingsPublish,req.body);
    res.json(store.publish(siteSettingsId,payload.revision,payload.version,req.siteActor,undefined,sameSettings));
  });
  router.get('/form-inbox',(req,res)=>{
    const {before,q='',read,kind}=parse(inboxQuery,req.query);
    res.json(store.formInbox(before,20,{search:q.toLowerCase(),read,kind}));
  });
  router.post('/form-inbox',(req,res)=>{
    const {id,read}=parse(z.strictObject({id:z.string().regex(/^[a-f0-9]{64}$/),read:z.boolean()}),req.body);
    res.json({changed:store.markSubmission(id,read)});
  });
  router.get('/form-inbox-export',(req,res)=>{
    const {q='',read,kind}=parse(inboxQuery,req.query);
    const rows=store.formInbox(undefined,1001,{search:q.toLowerCase(),read,kind});
    if(rows.length>1000)throw Object.assign(Error('Filter the export to no more than 1,000 submissions.'),{status:409});
    return res.attachment('tmc-form-submissions.csv').type('text/csv').send(
      ['"ID","Received","Form","Read","Field","Answer"',...rows.flatMap(item=>item.answers.map(({label,value})=>
        [item.id,item.receivedAt,item.title,item.readAt?'Yes':'No',label,value].map(csv).join(',')))].join('\r\n'));
  });
  router.get('/history', (_req, res) => res.json(store.revisions()));
  router.post('/restore', (req, res) => {
    const payload = parse(restore, req.body);
    return res.json(store.restore(payload.revision, payload.version, req.siteActor));
  });
  router.get('/export', (_req, res) => res.attachment('tmc-website-content.json').json(store.export()));
  router.get('/section-source', async (req,res)=>{
    const {source,component}=parse(z.strictObject({source:z.string(),component:z.string()}),req.query);
    const page=findPage('/');
    try{
      const teamDocument=store.draft(teamPageId).document;
      const siteSettings=sharedSettings(store.draft(siteSettingsId).document,store.published().documents['/']);
      res.json(importPreview(page,source,component,{library,siteSettings,teamMembers:teamDocument?.teamMembers,
        teamLabels:teamDocument?.teamLabels,canvasBase:req.portal?'/api/website/assets':'',mode:'preview',
        catalogue:pageCatalogue(seed,store.published().documents),
        ...await eventsForPage(getEvents,eventDependency({},{sections:[{imported:{source,component}}]}))}));
    }catch(error){throw bad(error.message);}
  });
  router.get('/canvas', async (req, res) => {
    const page = findPage(req.query.path);
    const document=req.query.base==='true'?null:store.draft(page.id).document;
    const events=await eventsForPage(getEvents,eventDependency(page,document));
    res.set('Content-Security-Policy', "default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'self'; form-action 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: https://portal.themoralcoalition.org; media-src 'self'; frame-src https://www.youtube-nocookie.com");
    const teamDocument=page.id===teamPageId?document:store.draft(teamPageId).document;
    const published=store.published().documents;
    const design=store.draft(siteSettingsId);
    res.type('html').send(buildPage(page, {
      designVersion:design.version,
      document, canvas: true, interactive: req.query.interactive === 'true',
      teamMembers:teamDocument?.teamMembers,teamLabels:teamDocument?.teamLabels,
      catalogue:pageCatalogue(seed,published),siteSettings:sharedSettings(design.document,published['/']),library,canvasBase: req.portal ? '/api/website/assets' : '', noindex: true, mode: 'preview', ...events
    }));
  });
  router.use((_req, res) => res.sendStatus(404));
}
