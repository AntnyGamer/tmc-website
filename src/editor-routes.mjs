import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Router,raw,static as serveStatic } from 'express';
import { z } from 'zod';
import { cropRequest, documentSchema, emptyDocument, templateSchema } from './document.mjs';
import { pageEvents } from './events.mjs';
import { commitPage,descriptor,newPageId,pageCatalogue,pageRecord,pageSettingsSchema,reservePage } from './pages.mjs';
import {socialLinks} from './socials.mjs';
import { siteSettingsId,siteSettingsSchema,validateSiteAssets } from './site-settings.mjs';
import { uploadLimit } from './media-library.mjs';
import { buildPage, importPreview, media, seed } from './render.mjs';
import {teamPageId} from '../editor/components.js';

const file = path => fileURLToPath(new URL('../' + path, import.meta.url));
const equals = (left, right) => timingSafeEqual(createHash('sha256').update(left).digest(), createHash('sha256').update(right).digest());
const version = z.number().int().nonnegative();
const writeDraft = z.strictObject({ path: z.string(), version, document: documentSchema });
const publication = z.strictObject({ path: z.string(), version, revision: version });
const restore = z.strictObject({ version, revision: version });
const discard = z.strictObject({ path: z.string(), version });
const create = z.strictObject({ page: pageSettingsSchema, from:z.string().max(180).optional() });
const mediaEdit=z.strictObject({file:z.string(),name:z.string().min(1).max(120),alt:z.string().max(350),archived:z.boolean()});
const mediaBatch=z.strictObject({files:z.array(z.string().max(80)).min(1).max(100)
  .refine(files=>new Set(files).size===files.length),archived:z.boolean()});
const settingsDraft=z.strictObject({version,settings:siteSettingsSchema});
const settingsPublish=z.strictObject({version,revision:version});
const bad = message => Object.assign(Error(message), { status: 400 });


export function registerEditor(app, { store, key, allowLocal, getEvents, library, invalidatePages }) {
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
    } else if (allowLocal && ['127.0.0.1', '[::1]', 'localhost'].includes(req.hostname) &&
      req.socket.remoteAddress === '127.0.0.1' && !req.get('x-forwarded-for')) {
      req.siteActor = 'local-preview';
    } else return res.sendStatus(404);
    if (req.method === 'POST' && ((req.path==='/upload'?!req.is(['image/png','image/jpeg','image/webp','image/avif','video/mp4','font/woff2']):!req.is('application/json')) || req.get('sec-fetch-site') === 'cross-site' ||
      (!authenticated && req.get('origin') !== req.protocol + '://' + req.get('host')))) return res.sendStatus(403);
    res.set('X-Frame-Options', 'SAMEORIGIN');
    res.set('Content-Security-Policy', "default-src 'self'; base-uri 'none'; object-src 'none'; script-src 'self'; style-src 'self'; frame-ancestors 'self'; form-action 'none'; img-src 'self' data:; frame-src 'self'");
    next();
  });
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
  }
  const valid = (page, doc) => {
    if(doc.teamMembers && page.id!==teamPageId)throw bad('Edit team members on the Our Team page.');
    if(doc.teamMembers?.some(member=>!library.isImage(member.photo)))throw bad('Choose an available portrait for each team member.');
    if (doc.page?.article?.cover && !library.isImage(doc.page.article.cover)) throw bad('Select an available cover image.');
    try { buildPage(page, { document: doc, strict:true,library }); }
    catch (error) { throw bad(error.message); }
  };
  router.get('/ready', (_req,res)=>res.sendStatus(204));
  router.get('/', (_req, res) => res.sendFile('index.html', { root: file('editor/') }));
  router.get('/editor.js', (_req, res) => res.sendFile('editor.js', { root: file('editor/') }));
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
      pages:[...routes.byId.values()].map(page=>({id:page.id,path:page.path,title:page.title,visibility:page.visibility})),
      categories:seed.categories.map(({slug,label,title})=>({slug,label:label||title})),
      media:Object.keys(media).filter(name=>!name.endsWith('.mp4'))
    });
  });
  router.post('/page', (req,res)=>{
    const {page:fields,from}=parse(create,req.body);
    const id=newPageId();
    const doc=from?store.draft(findPage(from).id).document:null;
    const template=from?findPage(from).key:undefined;
    const created={...(doc??emptyDocument()),page:fields};
    if(template)created.template=template;
    // A duplicate starts with its own public title and revision history.
    created.seo={...created.seo};
    delete created.seo.title;
    delete created.aliases;
    delete created.teamMembers;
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
    const {template:_template,aliases:_aliases,publishedDate:_date,...content}=original;
    const originalTeam=page.id===teamPageId?{originalTeam:seed.cms.TmcTeamMembers.map(({position:_position,...member})=>member)}:{};
    res.json({...draft,document:content,settings:descriptor(seed,page),revision:store.published().id,...originalTeam});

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
    res.json(store.save(page.id,payload.version,doc,req.siteActor));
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
    res.json(store.publish(page.id,payload.revision,payload.version,req.siteActor,
      (draft,documents)=>commitPage(seed,page.id,draft,documents)));
  });
  router.get('/site-settings',(_req,res)=>{
    const draft=store.draft(siteSettingsId);
    res.json({version:draft.version,revision:store.published().id,settings:{...draft.document,socials:socialLinks(draft.document?.socials)}});
  });
  router.post('/site-settings',(req,res)=>{
    if(Object.hasOwn(req.body??{},'settings')){
      const payload=parse(settingsDraft,req.body);
      try{validateSiteAssets(payload.settings,library);}catch(error){throw bad(error.message);}
      return res.json(store.save(siteSettingsId,payload.version,payload.settings,req.siteActor));
    }
    const payload=parse(settingsPublish,req.body);
    res.json(store.publish(siteSettingsId,payload.revision,payload.version,req.siteActor));
  });
  router.get('/form-inbox',(req,res)=>{
    const {before}=parse(z.strictObject({before:z.string().max(90).optional()}),req.query);
    res.json(store.formInbox(before));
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
      res.json(importPreview(page,source,component,{library,teamMembers:store.draft(teamPageId).document?.teamMembers,canvasBase:req.portal?'/api/website/assets':'',mode:'preview',
        ...(source==='events'?pageEvents(await getEvents()):{})}));
    }catch(error){throw bad(error.message);}
  });
  router.get('/canvas', async (req, res) => {
    const page = findPage(req.query.path);
    const document=req.query.base==='true'?null:store.draft(page.id).document;
    const events = page.path === '/events' || document?.sections.some(section=>section.imported?.source==='events') ?
      pageEvents(await getEvents()) : {};
    res.set('Content-Security-Policy', "default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'self'; form-action 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: https://portal.themoralcoalition.org; media-src 'self'; frame-src https://www.youtube-nocookie.com");
    res.type('html').send(buildPage(page, {
      document, canvas: true, interactive: req.query.interactive === 'true',
      teamMembers:page.id===teamPageId?document?.teamMembers:store.draft(teamPageId).document?.teamMembers,
      catalogue:pageCatalogue(seed,store.published().documents),siteSettings:store.draft(siteSettingsId).document??store.published().documents[siteSettingsId],library,canvasBase: req.portal ? '/api/website/assets' : '', noindex: true, mode: 'preview', ...events
    }));
  });
  router.use((_req, res) => res.sendStatus(404));
}
