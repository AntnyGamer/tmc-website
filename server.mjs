import { createHash, timingSafeEqual } from 'node:crypto';
import { chmodSync, existsSync } from 'node:fs';
import { dirname,join,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import {load} from 'cheerio';
import compression from 'compression';
import { componentPath,visibleAtAnySize } from './src/document.mjs';
import { buildPage,recapIndex,sharedSettings,faqQuestions,media,seed,variantsAtStart,assetVersions,layoutKeys } from './src/render.mjs';
import { mediaLibrary,ownerFile,referencedUploads } from './src/media-library.mjs';
import { contentStore } from './src/store.mjs';
import { ensureNewsletterPage } from './src/newsletter-page.mjs';
import { contactDelivery,contactWorker } from './src/contact-delivery.mjs';
import { registerForms } from './src/forms.mjs';
import { analyticsCampaigns, registerAnalyticsPreferences } from './src/analytics.mjs';
import { loadCountryLookup } from './src/country-geolocation.mjs';
import { siteSettingsId } from './src/site-settings.mjs';
import {teamPageId} from './editor/components.js';
import { livePage, pageCatalogue, redirectLocation } from './src/pages.mjs';
import { digest, indexNowWorker } from './src/indexnow.mjs';
import { articleDescription } from './src/seo.mjs';
import { publicEvents, pageEvents,eventPhoto,feedDependencies,eventsForPage,waitForPreview } from './src/events.mjs';
import { commitScheduledArticle, registerEditor } from './src/editor-routes.mjs';
import { escape,siteIcon } from './src/html.mjs';
import { registerPublicDiscovery, eventDetail, publicMetadata, discoveryText, faqText } from './src/public-discovery.mjs';
import { linkChecker } from './src/link-checker.mjs';

const home = new URL('./', import.meta.url);
const localPath = path => fileURLToPath(new URL(path, home));
const portal = 'https://portal.themoralcoalition.org';
const contentOrigin = 'https://www.themoralcoalition.org';
const fonts = {
  'gloock.woff2': '@fontsource/gloock/files/gloock-latin-400-normal.woff2',
  'instrument-sans.woff2': '@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2',
  'instrument-sans-italic.woff2': '@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-italic.woff2',
  'ibm-plex-sans.woff2': '@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2',
  'wix-madefor-display.woff2': '@fontsource-variable/wix-madefor-display/files/wix-madefor-display-latin-wght-normal.woff2'
};

const equal = (left, right) => timingSafeEqual(
  createHash('sha256').update(left).digest(), createHash('sha256').update(right).digest());
export function createWebsite({ mode = 'preview', file = ':memory:', editorKey = '', previewKey = '', previewLocal = true, fetcher = fetch, delivery = null, ga4 = false, campaigns = [], countryLookup, initializeNewsletter = false, uploadDirectory = file===':memory:'?null:join(dirname(resolve(file)),'uploads') } = {}) {
  if (mode === 'production' && editorKey.length < 32) throw Error('Production requires a separate website editor service key');
  const app = express();
  const store=contentStore(file);
  if(initializeNewsletter)ensureNewsletterPage(store,seed);
  const library=mediaLibrary(uploadDirectory,store,media,variantsAtStart);
  const getEvents = publicEvents(fetcher);
  // Only the rounded public milestone is cached. Never block the homepage on a slow portal.
  const savedRaised=store.fundraisingCache();
  let raised=savedRaised?.amount, refreshedAt=savedRaised?.refreshed??0, retryAt=0, pendingRaised;
  async function fundraising(){
    const lastKnown=()=>Date.now()-refreshedAt<24*60*60_000?raised:undefined;
    if(Date.now()<retryAt)return lastKnown();
    pendingRaised??=(async()=>{
      try{
        const response=await fetcher(portal+'/api/public/fundraising',{signal:AbortSignal.timeout(3000),redirect:'error'});
        if(!response.ok){await response.body?.cancel();return;}
        const {total_raised}=await response.json();
        if(!Number.isSafeInteger(total_raised)||total_raised<0||total_raised%50)return;
        raised=total_raised;
        refreshedAt=Date.now();
        store.saveFundraisingCache(raised,refreshedAt);
      }catch{/* Retain a recent milestone during short outages. */}
      finally{retryAt=Date.now()+60_000;}
    })().finally(()=>{pendingRaised=undefined;});
    await waitForPreview(pendingRaised);
    return lastKnown();
  }
  async function pageFeeds(page,document){
    const dependency=feedDependencies(page,document);
    if(!dependency)return;
    const [events,raised]=await Promise.all([eventsForPage(getEvents,dependency),dependency.impact?fundraising():undefined]);
    return {...events,raised};
  }
  const publicPages=new Map();
  function cachedPage(key){
    const html=publicPages.get(key);
    if(html!==undefined){publicPages.delete(key);publicPages.set(key,html);}
    return html;
  }
  let publication;
  function published(){
    const id=store.publicationId();
    if(publication?.id!==id){
      const current=store.published();
      const {documents}=current;
      documents[siteSettingsId]=sharedSettings(documents[siteSettingsId],documents['/']);
      publication={...current,catalogue:pageCatalogue(seed,current.documents)};
    }
    return publication;
  }
  const indexKey=mode==='production'?"8fbca5723eb02fd1222a3e3a313e137a21c2ca52f8239260":null;
  let sitemapEvents,eventVersion,lastGoodEventsAt;
  async function refreshDiscoveryEvents(){
    const rows=await getEvents();
    if(!getEvents.ready){
      // Only sitemap discovery can use the last good event set. Public event
      // details and registration links always require a healthy portal feed.
      if(sitemapEvents&&Date.now()-lastGoodEventsAt>=60*60_000){
        sitemapEvents=undefined;eventVersion=undefined;imageXml=undefined;
      }
      return false;
    }
    lastGoodEventsAt=Date.now();
    const events=pageEvents(rows),version=JSON.stringify(events);
    if(version!==eventVersion){sitemapEvents=events;eventVersion=version;imageXml=undefined;}
    return true;
  }
  const indexNow=indexKey&&file!==':memory:'?indexNowWorker({origin:contentOrigin,key:indexKey,stateFile:file+'.indexnow.json',snapshot:async previous=>{
    const [ready]=await Promise.all([refreshDiscoveryEvents(),fundraising()]);
    const {entries}=refreshSitemap();
    if(ready)return entries;
    // Defer only event detail changes. A failed feed is not a deletion signal.
    const current={...entries};
    const detail=url=>url.startsWith(contentOrigin+'/events/');
    for(const url of Object.keys(current))if(detail(url))delete current[url];
    for(const [url,hash] of Object.entries(previous))if(detail(url))current[url]=hash;
    return current;
  }}):null;
  let cachedRevision;
  const gaEnabled=mode==='production'&&ga4;
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  app.use(compression());
  app.use((req, res, next) => {
    const analyticsOrigins=analyticsAvailable(req);
    // The Ads destination uses additional documented endpoints. Do not enable them
    // for the application page or the separate consent/verification routes.
    const adsOrigins=analyticsOrigins&&!/^\/(?:apply\/*$|analytics(?:\/|$))/i.test(req.path);
    res.set({
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' https://challenges.cloudflare.com" +
        (analyticsOrigins?' https://www.googletagmanager.com':'') +
        (adsOrigins?' https://www.googleadservices.com https://www.google.com':'') + "; style-src 'self' 'unsafe-inline'; img-src 'self' data: " +
        portal + (analyticsOrigins?' https://*.google-analytics.com https://*.googletagmanager.com':'')+
        (adsOrigins?' https://www.googleadservices.com https://www.google.com https://pagead2.googlesyndication.com https://googleads.g.doubleclick.net':'')+
        "; font-src 'self'; media-src 'self'; connect-src 'self' https://challenges.cloudflare.com " + portal +
        (analyticsOrigins?' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com':'')+
        (adsOrigins?' https://www.googleadservices.com https://www.google.com https://pagead2.googlesyndication.com https://googleads.g.doubleclick.net https://ad.doubleclick.net':'')+
        "; frame-src https://www.youtube-nocookie.com https://challenges.cloudflare.com"+(adsOrigins?' https://www.googletagmanager.com':'')
    });
    if (mode === 'preview') {
      res.set('X-Robots-Tag', 'noindex, nofollow');
      res.set('Cache-Control', 'no-store');
      if (previewKey && !req.path.startsWith('/_manage/') && req.path !== '/health') {
        const credentials = Buffer.from((req.get('authorization') || '').replace(/^Basic /, ''), 'base64').toString('utf8');
        if (!equal(credentials, 'preview:' + previewKey)) {
          return res.set('WWW-Authenticate', 'Basic realm="TMC website preview", charset="UTF-8"').sendStatus(401);
        }
      }
    }
    next();
  });
  const analyticsAvailable=registerAnalyticsPreferences(app,{enabled:gaEnabled,receiptKey:editorKey,store,countryLookup});
  const links=linkChecker({store,published,getEvents,external:mode==='production',
    knownAsset:path=>['/rss.xml','/sitemap.xml','/llms.txt','/faq.txt','/media/tmc-press-kit.zip','/media/tmc-nonprofit.txt','/robots.txt','/favicon.ico','/health'].includes(path)||
      (/^\/(?:media|posters|crops|apply)\/[a-zA-Z0-9_.~-]+$/.test(path)&&existsSync(localPath('public'+path)))||
      (/^\/uploads\/[a-zA-Z0-9_.~-]+$/.test(path)&&Boolean(library.record(path.slice(9)))),
    render:(page,documents,events,catalogue)=>buildPage(page,{document:documents[page.id],siteSettings:documents[siteSettingsId],
      teamMembers:documents[teamPageId]?.teamMembers,teamLabels:documents[teamPageId]?.teamLabels,catalogue,library,mode,portal,contactKey:delivery?.siteKey,...(feedDependencies(page,documents[page.id])?events:{})})
  });
  const newsletterSignup=mode==='production'?async email=>{
    const response=await fetcher('http://127.0.0.1:3000/api/newsletter/website-signup',{
      method:'POST',headers:{Authorization:'Bearer '+editorKey,'Content-Type':'application/json'},
      body:JSON.stringify({email,consent:true}),redirect:'error',signal:AbortSignal.timeout(5000)
    });
    await response.body?.cancel();
    return response.status===202;
  }:null;
  registerForms(app, { store, mode, origin: mode === 'production' ? contentOrigin : undefined, delivery, seed, newsletterSignup });
  registerEditor(app, { store, key: editorKey, allowLocal: mode === 'preview' && previewLocal, pageFeeds, library, links,
    invalidatePages:()=>publicPages.clear() });
  if(indexKey)app.get('/'+indexKey+'.txt',(_req,res)=>res.type('text').send(indexKey));
  app.get('/health', (_req, res) => res.type('text').send('ok\n'));
  const versionCache=res=>{
    const url=new URL(res.req.originalUrl,'http://localhost');
    if(mode==='production'&&assetVersions.get(url.pathname)&&url.searchParams.get('v')===assetVersions.get(url.pathname))res.setHeader('Cache-Control','public, max-age=31536000, immutable');
  };
  // The portal already forwards /layout/*.css for the protected canvas.
  app.get('/layout/footer.css',(_req,res)=>res.sendFile('footer.css',{root:localPath('public/')}));
  app.get('/layout/redesign.css',(_req,res)=>res.sendFile('redesign.css',{root:localPath('public/')}));
  app.get('/layout/:name',(req,res,next)=>{
    const name=req.params.name;
    const target=name.endsWith('.css')&&layoutKeys.get(name.slice(0,-4));
    if(!target)return next();
    return res.redirect(302,'/layout/'+target+'.css?v='+assetVersions.get('/layout/'+target+'.css'));
  });
  app.use('/layout', express.static(localPath('content/styles/'), { fallthrough: false, index: false, maxAge: mode === 'production' ? '5m' : 0,setHeaders:versionCache }));
  app.get('/fonts/:name', (req, res) => {
    if (!Object.hasOwn(fonts, req.params.name)) return res.sendStatus(404);
    return res.type('woff2').sendFile(fonts[req.params.name], { root: localPath('node_modules/'), maxAge: '1d' });
  });
  app.get('/favicon.ico', (_req, res) => res.redirect(302,siteIcon));
  app.get('/apply/phone.js', (_req, res) => res.type('js').sendFile(
    'libphonenumber-js/bundle/libphonenumber-min.js', {root:localPath('node_modules/'),maxAge:'1d'}));
  app.get('/llms.txt',async(_req,res)=>{
    res.set('Cache-Control','no-store');
    const eventsReady=await refreshDiscoveryEvents();
    const {catalogue,documents}=published();
    const pages=[...catalogue.paths.values()].map(page=>({...publicMetadata(page,documents[page.id]),article:page.article})).filter(page=>page.indexable);
    res.type('text/plain').send(discoveryText(pages,eventsReady?discoverableEvents(catalogue,documents):[]));
  });
  app.get('/faq.txt',(_req,res)=>{
    res.set('Cache-Control','no-store');
    const {catalogue,documents}=published();
    const page=catalogue.byId.get('/faq');
    if(!page||!publicMetadata(page,documents[page.id]).indexable)return res.set('X-Robots-Tag','noindex').sendStatus(404);
    const html=buildPage(page,{document:documents[page.id],siteSettings:documents[siteSettingsId],
      teamMembers:documents[teamPageId]?.teamMembers,teamLabels:documents[teamPageId]?.teamLabels,
      catalogue,library,mode,portal,analytics:false,contactKey:delivery?.siteKey,noindex:mode==='preview'});
    const questions=faqQuestions(load(html));
    if(!questions.length)return res.set('X-Robots-Tag','noindex').sendStatus(404);
    res.set('Link','<'+page.canonical+'>; rel="canonical"').type('text/plain').send(faqText(publicMetadata(page,documents[page.id]),questions));
  });
  app.get('/media/tmc-press-kit.zip',(_req,res)=>res.download(localPath('content/tmc-press-kit.zip')));
  app.get('/media/tmc-nonprofit.txt',(_req,res)=>{
    const {documents,catalogue}=published();
    const page=catalogue.paths.get('/transparency');
    if(!page||!publicMetadata(page,documents[page.id]).indexable)return res.set('X-Robots-Tag','noindex').sendStatus(404);
    const document=documents[page.id];
    const $=load(buildPage(page,{document,catalogue,library,mode,portal,siteSettings:documents[siteSettingsId]}));
    const lines=[page.canonical];
    const content=$('main > .site-user-section');
    content.find('form,[hidden],[data-site-slot]').remove();
    content.find('[data-component]').addBack().each((_,node)=>{
      if(!visibleAtAnySize(document,componentPath($(node))))$(node).remove();
    });
    $('main > .site-user-section a[href]').each((_,node)=>{
      const link=$(node),url=URL.parse(link.attr('href'),page.canonical);
      if(!url)return;
      if(url.origin===contentOrigin&&url.pathname==='/media/tmc-nonprofit.txt'){
        link.remove();
        return;
      }
      const destination=url.protocol==='mailto:'?url.pathname.replace(/%40/gi,'@'):url.href;
      if(link.text().trim()!==destination)link.text(link.text()+' — '+destination);
    });
    $('main > .site-user-section :is(h1,h2,h3,h4,p,li,blockquote,a)').each((_,node)=>{
      const item=$(node),text=item.text().trim();
      if(!text||item.parents('h1,h2,h3,h4,p,li,blockquote').length)return;
      if(item.is('h1,h2,h3,h4'))lines.push('');
      lines.push(text);
    });
    res.set('Link','<'+page.canonical+'>; rel="canonical"').set('Cache-Control','no-store').attachment('tmc-nonprofit.txt').send(lines.join('\n')+'\n');
  });
  app.use(express.static(localPath('public/'), { index: false, redirect: false, maxAge: mode === 'production' ? '5m' : 0,setHeaders:versionCache }));
  app.get('/uploads/:name',(req,res)=>{
    const owner=ownerFile(req.params.name);
    const item=owner&&library.record(owner);
    if(!item||item.archived)return res.sendStatus(404);
    const snapshot=published();
    const {documents,catalogue}=snapshot;
    if(!snapshot.uploads){
      const pages=[...catalogue.paths.values()];
      const publicDocuments=pages.map(page=>documents[page.id]);
      publicDocuments.push(documents[siteSettingsId]);
      if(pages.some(page=>page.key==='our-team'||documents[page.id]?.sections.some(section=>section.imported?.source==='our-team'))){
        publicDocuments.push(documents[teamPageId]?.teamMembers);
      }
      snapshot.uploads=referencedUploads(publicDocuments);
    }
    if(!snapshot.uploads.has(owner))return res.sendStatus(404);
    // Published uploads can be revoked by unpublishing or rolling back a page.
    // Cached copies must be revalidated before serving them again.
    if(mode==='production')res.set('Cache-Control','public, no-cache');
    return res.sendFile(req.params.name,{root:library.directory,dotfiles:'deny'});
  });
  const publicRules='Allow: /\nDisallow: /_manage/\nDisallow: /analytics/\nDisallow: /cdn-cgi/\n';
  app.get('/robots.txt', (_req, res) => res.set('Cache-Control','no-store').type('text').send(mode === 'preview'
    ? 'User-agent: *\nDisallow: /\n'
    : 'User-agent: OAI-SearchBot\n'+publicRules+'\nUser-agent: GPTBot\nDisallow: /\n\nUser-agent: *\n'+publicRules+'Sitemap: ' + contentOrigin + '/sitemap.xml\n'));
  app.get('/blog-feed.xml',(_req,res)=>res.redirect(301,'/rss.xml'));
  app.get('/rss.xml', (_req,res)=>{
    res.set('Cache-Control','no-store');
    const snapshot=published();
    if(snapshot.rss)return res.type('application/rss+xml').send(snapshot.rss);
    const {documents,catalogue}=snapshot;
    const articles=[...catalogue.paths.values()].filter(page=>page.article&&page.indexable&&documents[page.id]?.seo.indexable!==false).sort((a,b)=>b.article.date.localeCompare(a.article.date));
    const items=articles.map(page=>'<item><title>'+escape(page.heading)+'</title><link>'+escape(page.canonical)+'</link><guid>'+escape(page.canonical)+'</guid><pubDate>'+new Date(page.article.date).toUTCString()+'</pubDate><description>'+escape(articleDescription(page,documents[page.id]))+'</description></item>');
    snapshot.rss='<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>The Moral Coalition</title><link>'+contentOrigin+'/blog</link><description>Published articles from The Moral Coalition</description>'+items.join('')+'</channel></rss>';
    res.type('application/rss+xml').send(snapshot.rss);
  });
  let imageRevision,imageXml,imageEntries,imageMedia,imageRaised;
  const stableSitemapEntries=new Map();
  let eventSitemapEntries=new Map();
  function discoverableEvents(catalogue,documents){
    const page=catalogue.paths.get('/events');
    if(!page||!publicMetadata(page,documents[page.id]).indexable)return [];
    return [...(sitemapEvents?.upcoming??[]),...(sitemapEvents?.past??[])];
  }
  function sitemapEntry(html,url,lastmod){
    const $=load(html),images=new Set();
    $('main img[src]').each((_,node)=>{
      const src=$(node).attr('src');
      if(/^\/(?:media|uploads|crops)\/[a-z0-9_~.-]+\.(?:avif|webp|png|jpe?g|gif|svg)$/i.test(src))images.add(contentOrigin+src);
      else if(eventPhoto(src))images.add(src);
    });
    // A calendar rollover does not constitute a substantive content update.
    $('footer [data-copyright-year]').empty();
    // Track the public milestone separately. An empty cache after a restart
    // must not look like a removal and subsequent republication of the amount.
    const amount=$('.home-impact [id$="total-raised"] h3');
    const milestone=amount.length?(raised===undefined?null:digest(String(raised))):undefined;
    amount.empty();
    return {url,lastmod,milestone,digest:digest(JSON.stringify([$('title').text(),$('meta[name="description"],meta[property^="og:"],script[type="application/ld+json"]').toArray().map(node=>$(node).toString()),$('main').html(),$('header').html(),$('footer').html()])),images:[...images].slice(0,1000)};
  }
  function refreshSitemap(){
    const snapshot=published();
    const {id,documents,catalogue}=snapshot;
    const mediaVersion=digest(JSON.stringify(store.mediaList()));
    if(imageRevision===id&&imageMedia===mediaVersion&&imageRaised===raised&&imageXml)return {xml:imageXml,entries:imageEntries};
    if(imageRevision!==id||imageMedia!==mediaVersion){stableSitemapEntries.clear();eventSitemapEntries.clear();}
    const entries=[];
    for(const page of catalogue.paths.values()){
      if(!publicMetadata(page,documents[page.id]).indexable)continue;
      const eventsPage=feedDependencies(page,documents[page.id]);
      const stable=stableSitemapEntries.get(page.id);
      if(!eventsPage&&stable){entries.push(stable);continue;}
      const html=buildPage({...page,lastmod:''},{document:documents[page.id],siteSettings:documents[siteSettingsId],teamMembers:documents[teamPageId]?.teamMembers,teamLabels:documents[teamPageId]?.teamLabels,catalogue,library,mode,portal,analytics:false,contactKey:delivery?.siteKey,...(eventsPage?sitemapEvents:{}),raised});
      const entry=sitemapEntry(html,page.canonical,page.lastmod);
      entries.push(entry);
      if(!eventsPage)stableSitemapEntries.set(page.id,entry);
    }
    const nextEvents=new Map();
    const recaps=recapIndex(sitemapEvents?.past,documents['/events'],documents[siteSettingsId]);
    for(const event of discoverableEvents(catalogue,documents)){
      const version=JSON.stringify([event,recaps.matched.get(event.id)?.id]),cached=eventSitemapEntries.get(event.id);
      const detail=cached?.version===version?null:eventDetail(event,documents[siteSettingsId]);
      const entry=detail?sitemapEntry(renderEvent(snapshot,detail,{recaps}),detail.canonical):cached.entry;
      entries.push(entry);
      nextEvents.set(event.id,{version,entry});
    }
    eventSitemapEntries=nextEvents;
    const {dates,digests}=store.sitemapState(entries);
    imageRevision=id;imageMedia=mediaVersion;imageRaised=raised;
    imageXml='<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">'+entries.map(({url,images})=>'<url><loc>'+escape(url)+'</loc>'+(dates.get(url)?'<lastmod>'+escape(dates.get(url))+'</lastmod>':'')+images.map(image=>'<image:image><image:loc>'+escape(image)+'</image:loc></image:image>').join('')+'</url>').join('')+'</urlset>';
    imageEntries=digests;
    return {xml:imageXml,entries:imageEntries};
  }
  app.get('/sitemap.xml',async(_req,res)=>{
    res.set('Cache-Control','no-store');
    await Promise.all([refreshDiscoveryEvents(),fundraising()]);
    res.type('application/xml').send(refreshSitemap().xml);
  });
  function renderEvent({documents,catalogue},event,{past,recaps}){
    const template=catalogue.byId.get('/events');
    const page={...template,id:event.canonical.slice(contentOrigin.length),path:event.canonical.slice(contentOrigin.length),
      title:event.title+' | The Moral Coalition',heading:event.title,canonical:event.canonical,indexable:publicMetadata(template,documents[template.id]).indexable,
      meta:{description:event.description,'og:title':event.title,'og:description':event.description,'og:image':event.image,'og:url':event.canonical,'og:type':'website'},schema:[...(event.schema?[event.schema]:[]),{'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[{name:'Home',item:contentOrigin+'/'},{name:template.heading,item:template.canonical},{name:event.title,item:event.canonical}].map((item,index)=>({'@type':'ListItem',position:index+1,...item}))}]};
    return buildPage(page,{siteSettings:documents[siteSettingsId],catalogue,library,mode,portal,eventDetail:event,past,recaps,
      noindex:mode==='preview'});
  }
  registerPublicDiscovery(app,{published,getEvents,renderEvent,campaigns});
  app.get(/.*/, async (req, res) => {
    // Public HTML may embed shared FAQ content on any page, including imported sections.
    // Keep revision-aware origin caching, but never let an HTTP cache retain a stale publication.
    res.set('Cache-Control','no-store');
    const path = req.path === '/' ? '/' : req.path.replace(/\/+$/, '');
    const {id,documents,catalogue}=published();
    const analyticsEnabled=analyticsAvailable(req);
    if(cachedRevision!==id){
      cachedRevision=id;
      publicPages.clear();
    }
    const pageCacheKey=()=>id+':'+new Date().getUTCFullYear()+':'+(analyticsEnabled?'ga:':'plain:')+req.path;
    let cacheKey=pageCacheKey();
    const cached=cachedPage(cacheKey);
    if(cached!==undefined)return res.type('html').send(cached);
    const destination=catalogue.aliases.get(path);
    if(destination&&destination!==path){
      const page=[...catalogue.byId.values()].find(candidate=>candidate.path===destination);
      if(!page||livePage(page))return res.redirect(301,redirectLocation(destination,req.originalUrl,campaigns));
    }
    if(req.path!==path&&catalogue.paths.has(path))return res.redirect(301,redirectLocation(path,req.originalUrl,campaigns));
    if(!catalogue.paths.has(path)){
      const manual=store.redirect(path);
      const target=manual&&catalogue.byId.get(manual.target);
      if(target&&livePage(target)&&path!==target.path)return res.redirect(manual.status,redirectLocation(target.path,req.originalUrl,campaigns));
    }
    const page=catalogue.paths.get(path)??catalogue.byId.get('/error404');
    const status=page.id==='/error404'?404:200;
    const noindex=status===404||!page.indexable||documents[page.id]?.seo.indexable===false;
    if(noindex)res.set('X-Robots-Tag','noindex');
    const feeds=await pageFeeds(page,documents[page.id]);
    if(feeds){
      // An asynchronous event lookup can overlap publication of a newer FAQ.
      // Do not return old rendered content or populate the cache from a superseded snapshot.
      if(store.publicationId()!==id)return res.set('Retry-After','1').sendStatus(503);
      cacheKey=pageCacheKey()+':'+digest(JSON.stringify(feeds));
      const cached=cachedPage(cacheKey);
      if(cached!==undefined)return res.type('html').send(cached);
    }
    const html=buildPage(page,{document:documents[page.id],siteSettings:documents[siteSettingsId],teamMembers:documents[teamPageId]?.teamMembers,teamLabels:documents[teamPageId]?.teamLabels,catalogue,library,mode,portal,
      analytics:analyticsEnabled&&!noindex,campaigns,contactKey:delivery?.siteKey,noindex:mode==='preview',...feeds});
    if(!noindex&&store.publicationId()===id){
      if(publicPages.size===16)publicPages.delete(publicPages.keys().next().value);
      publicPages.set(cacheKey,html);
    }
    res.status(status).type('html').send(html);
  });
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const guessed = Number(error.status);
    const status = guessed >= 400 && guessed < 500 ? guessed : 500;
    if (status === 500) console.error('Website request failed:', error.name, error.code ?? '');
    if (req.path.startsWith('/_manage/') || req.path.startsWith('/submit/')) {
      return res.status(status).json({ error: status === 500 ? 'The request could not be completed.' : error.message });
    }
    return res.sendStatus(status);
  });
  return { app, store, indexNow, links };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const mode = process.env.TMC_WEBSITE_MODE === 'production' ? 'production' : 'preview';
  const previewKey = process.env.TMC_WEBSITE_PREVIEW_PASSWORD ?? '';
  const previewLocal = !previewKey && process.env.TMC_WEBSITE_MANAGED !== 'true';
  const socket=process.env.TMC_WEBSITE_EDITOR_SOCKET_PATH;
  const editorKey=process.env.TMC_WEBSITE_EDITOR_KEY ?? '';
  if(socket!==undefined&&(mode!=='preview'||previewLocal||editorKey.length<32||
    socket!=='/run/tmc-website-editor-preview/editor.sock')){
    throw Error('The editor socket requires a separately managed preview with its own service key');
  }
  const delivery=mode==='production'&&process.env.TMC_CONTACT_DELIVERY_ENABLED==='true'?contactDelivery():null;
  const ga4=mode==='production'&&process.env.NODE_ENV==='production'&&process.env.TMC_GA4_ENABLED==='true';
  const countryLookup=ga4&&process.env.TMC_GA4_COUNTRY_DB?
    await loadCountryLookup(process.env.TMC_GA4_COUNTRY_DB):undefined;
  const { app, store, indexNow, links } = createWebsite({ mode, previewKey, previewLocal, delivery, ga4, countryLookup,
    initializeNewsletter:true, editorKey,
    campaigns:analyticsCampaigns(process.env.TMC_GA4_CAMPAIGNS),
    file: process.env.TMC_WEBSITE_DATABASE || localPath('state/' + mode + '.sqlite')
  });
  const port = Number(process.env.PORT) || 4173;
  const server=socket?app.listen(socket,()=>{
    chmodSync(socket,0o660);
    console.log('TMC website editor preview is listening on its private socket');
  }):app.listen(port,'127.0.0.1',()=>{
    console.log('TMC website ('+mode+') at http://127.0.0.1:'+port);
  });
  let stopping = false, activeDelivery;
  const deliver = contactWorker(store,delivery,()=>stopping);
  function tick() {
    if (!stopping && !activeDelivery) activeDelivery=deliver()
      .catch(error=>console.error('Contact worker:',error.name)).finally(()=>{ activeDelivery=undefined; });
  }
  const notifications = delivery ? setInterval(tick,15000) : null;
  if (notifications) tick();
  let activeIndex;
  const indexTick=()=>{if(!stopping&&!activeIndex)activeIndex=indexNow().catch(error=>console.error('IndexNow:',error.message)).finally(()=>{activeIndex=undefined;});};
  const indexTimer=indexNow?setInterval(indexTick,300000):null;
  if(indexTimer)indexTimer.unref();
  const publishArticles=()=>{
    try{if(store.publishScheduled(new Date().toISOString(),commitScheduledArticle)&&indexNow)indexTick();}
    catch(error){console.error('Scheduled article publication failed:',error.code??error.name);}
  };
  const articleTimer=setInterval(publishArticles,30_000);
  articleTimer.unref();
  publishArticles();
  const linkTimer=mode==='production'?setInterval(()=>links.start(true),60*60_000):null;
  linkTimer?.unref();
  async function shutdown() {
    if (stopping) return;
    stopping = true;
    if (notifications) clearInterval(notifications);
    if(indexTimer)clearInterval(indexTimer);
    clearInterval(articleTimer);
    clearInterval(linkTimer);
    links.stop();
    await Promise.all([new Promise(resolve=>server.close(resolve)), activeDelivery,activeIndex]);
    store.close();
  }
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
