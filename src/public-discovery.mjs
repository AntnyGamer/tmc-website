import {widgetCopyDefaults} from '../editor/components.js';
import {escape as e,siteIcon} from './html.mjs';
import {socialHost,socialLinks} from './socials.mjs';
import {livePage,redirectLocation} from './pages.mjs';
import {pageEvents,eventCalendar,eventDateRange,eventHasPublicPage,eventLocationLabel,eventPresentation,isVirtualEvent} from './events.mjs';
import {eventStructuredData} from './seo.mjs';

const origin='https://www.themoralcoalition.org';
const portal='https://portal.themoralcoalition.org';
const defaultImage=origin+siteIcon;
const shareIcons={
  copy:'<path d="m9 15 6-6m-3-3 2-2a4.3 4.3 0 0 1 6 6l-3 3m-5 5-2 2a4.3 4.3 0 0 1-6-6l3-3"/>',
  native:'<path d="M12 16V3M7 8l5-5 5 5M5 13v7h14v-7"/>',
  facebook:'<circle cx="12" cy="12" r="12" fill="#0866ff"/><path fill="#fff" d="M16.67 15.47l.53-3.47h-3.33V9.75c0-.95.46-1.88 1.96-1.88h1.51V4.92s-1.38-.23-2.7-.23c-2.76 0-4.57 1.67-4.57 4.7V12H7v3.47h3.07v8.38a12 12 0 0 0 3.8 0v-8.38z"/>',
  x:'<path d="M18.901 1.153h3.68l-8.04 9.19L24 22.847h-7.406l-5.8-7.584-6.637 7.584H.474l8.6-9.835L0 1.153h7.594l5.243 6.932zm-1.29 19.492h2.039L6.488 3.24H4.3z"/>',
  linkedin:'<path d="M20.45 20.45h-3.56v-5.57c0-1.33-.03-3.04-1.85-3.04-1.85 0-2.13 1.44-2.13 2.94v5.67H9.35V9h3.41v1.56h.05a3.74 3.74 0 0 1 3.37-1.85c3.6 0 4.27 2.37 4.27 5.46zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zm1.78 13.02H3.56V9h3.56zM22.23 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.8 24 1.77 24h20.46c.98 0 1.77-.77 1.77-1.73V1.73C24 .77 23.2 0 22.23 0z"/>',
  reddit:'<path d="M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24zm6.97 13.6c.03.17.05.35.05.53 0 2.67-3.14 4.83-7.02 4.83s-7.02-2.16-7.02-4.83c0-.18.02-.36.05-.53a1.77 1.77 0 1 1 1.94-2.9c1.2-.85 2.82-1.38 4.62-1.45l.88-4.1a.4.4 0 0 1 .47-.3l2.92.63a1.2 1.2 0 1 1-.17.78l-2.52-.54-.75 3.53c1.8.07 3.4.6 4.6 1.44a1.77 1.77 0 1 1 1.95 2.91zM8.1 13.8a1.2 1.2 0 1 1 2.4 0 1.2 1.2 0 0 1-2.4 0zm7.04 2.5c-.9.9-2.62.97-3.13.97-.51 0-2.23-.07-3.13-.97a.4.4 0 0 1 .57-.57c.57.57 1.78.73 2.56.73.78 0 1.99-.16 2.56-.73a.4.4 0 0 1 .57.57zm-.87-1.3a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4z"/>',
  whatsapp:'<path d="M12.04 0A11.9 11.9 0 0 0 1.72 17.85L0 24l6.31-1.65a12 12 0 1 0 5.73-22.35zm0 21.93a9.9 9.9 0 0 1-5-1.37l-.36-.21-3.75.98 1-3.63-.24-.38a9.91 9.91 0 1 1 8.35 4.61zm5.45-7.43c-.3-.15-1.76-.87-2.03-.97-.28-.1-.48-.15-.68.15-.2.3-.77.97-.95 1.17-.17.2-.34.22-.64.07-.3-.15-1.26-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.18-.3-.02-.46.13-.61.14-.13.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.49 0 1.46 1.07 2.89 1.22 3.09.15.2 2.11 3.22 5.11 4.52.71.3 1.27.49 1.7.62.72.23 1.37.2 1.88.12.58-.09 1.76-.72 2.01-1.42.25-.69.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35z"/>'
};
const shareIcon=(id)=>'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" class="share-icon share-icon-'+id+'">'+shareIcons[id]+'</svg>';
const socialActions={
  'facebook.com':['Facebook','facebook',url=>'https://www.facebook.com/sharer/sharer.php?u='+url],
  'linkedin.com':['LinkedIn','linkedin',url=>'https://www.linkedin.com/sharing/share-offsite/?url='+url],
  'x.com':['X','x',url=>'https://x.com/intent/post?url='+url],
  'reddit.com':['Reddit','reddit',url=>'https://www.reddit.com/submit?url='+url],
  'whatsapp.com':['WhatsApp','whatsapp',url=>'https://wa.me/?text='+url]
};
const shareLabel=label=>' aria-label="'+label+'" title="'+label+'"';

export function sharing(url,title,settings){
  const targets=new Set(socialLinks(settings?.socials).map(link=>{
    const host=socialHost(link.href);
    return host==='wa.me'||host?.endsWith('.whatsapp.com')?'whatsapp.com':host;
  }));
  const encoded=encodeURIComponent(url);
  return '<div class="tmc-share" role="group" aria-label="Share" data-share-url="'+e(url)+'" data-share-title="'+e(title)+'">'+
    '<button type="button" data-share-copy'+shareLabel('Copy link')+'>'+shareIcon('copy')+'</button>'+
    '<button type="button" data-share-native hidden'+shareLabel('Share with your device')+'>'+shareIcon('native')+'</button>'+
    [...targets].filter(host=>Object.hasOwn(socialActions,host)).map(host=>{
      const [name,icon,link]=socialActions[host];
      return '<a href="'+e(link(encoded))+'" target="_blank" rel="noopener noreferrer"'+shareLabel('Share on '+name)+'>'+shareIcon(icon)+'</a>';
    }).join('')+
    '<span data-share-status role="status"></span></div>';
}

export function publicMetadata(page,doc={}){
  const seo=doc.seo??{};
  return {id:page.id,path:page.path,canonical:page.canonical,title:seo.title||page.title,
    description:seo.description??(page.managed&&page.article&&page.article.summary!==page.originalArticle?.summary?page.article.summary:page.meta.description??page.article?.summary??''),
    indexable:livePage(page)&&page.indexable&&seo.indexable!==false,visibility:page.visibility,
    titleOverride:Boolean(seo.title),descriptionOverride:seo.description!==undefined};
}

function eventDiscovery(event){
  const canonical=origin+'/events/'+event.id;
  const {description,photo:candidate,hasRecap}=eventPresentation(event);
  const image=candidate||defaultImage;
  const schema=eventStructuredData(event,{description,image:candidate});
  return {canonical,description,image,hasPhoto:Boolean(candidate),hasRecap,schema};
}

export function discoveryText(pages,events){
  const plain=value=>String(value??'').replace(/\s+/g,' ').trim().replace(/[\\[\]]/g,'\\$&');
  const link=(title,url,description)=>'- ['+plain(title)+']('+url+')'+(description?': '+plain(description):'');
  const main=pages.find(page=>page.path==='/');
  const others=pages.filter(page=>page!==main);
  const lines=['# The Moral Coalition',''];
  if(main?.description)lines.push('> '+plain(main.description),'');
  for(const [heading,rows] of [['Public pages',others.filter(page=>!page.article)],['Published articles',others.filter(page=>page.article)]]){
    if(heading==='Public pages'&&main)rows.unshift(main);
    if(rows.length)lines.push('## '+heading,'',...rows.map(page=>link(page.title,page.canonical,page.description)),'');
  }
  if(events.length)lines.push('## Public event pages','',...events.map(event=>{const {canonical,description}=eventDiscovery(event);return link(event.title,canonical,description.replace(/\s+/g,' ').slice(0,250));}),'');
  lines.push('## Discovery feeds','');
  if(pages.some(page=>page.id==='/faq'))lines.push(link('Frequently asked questions (plain text)',origin+'/faq.txt','Full published questions and answers'));
  lines.push(link('Sitemap',origin+'/sitemap.xml',''),link('RSS feed',origin+'/rss.xml',''),'');
  return lines.join('\n');
}

export function faqText(page,questions){
  return [page.title,page.canonical,'',...questions.flatMap(({name,acceptedAnswer})=>[name,acceptedAnswer.text,''])].join('\n');
}

export function eventDetail(event,settings){
  const copy={...widgetCopyDefaults.eventPage,...settings?.widgetCopy?.eventPage};
  const title=event.title,{canonical,description,image,hasPhoto,hasRecap,schema}=eventDiscovery(event);
  const date=eventDateRange(event);
  const location=eventLocationLabel(event);
  const isVirtual=isVirtualEvent(event);
  const pending=Date.parse(event.start)>Date.now();
  const active=Date.parse(event.end||event.start)>=Date.now();
  const registrationOpen=event.registration&&pending;
  const portalUrl=portal+'/events#event-'+event.id;
  const showJoin=isVirtual&&active;
  const actions=registrationOpen||showJoin?'<div class="event-actions">'+
    (registrationOpen?'<a class="event-registration-action" href="'+portal+'/event-registration/'+event.id+'">'+e(copy.register)+'</a>':'')+
    (showJoin?'<a class="'+(registrationOpen?'event-secondary-action':'event-registration-action')+'" href="'+portalUrl+'">'+e(copy.join)+'</a>':'')+'</div>':'';
  const requirement=event.registrationRequired&&pending?'<p>'+e(copy.required)+'</p>':'';
  const joinNote=showJoin?'<p>'+(registrationOpen?e(copy.registerNote):e(copy.joinNote))+'</p>':'';
  const content='<section class="event-page"><div class="event-page-inner">'+
    '<a class="event-back" href="/events"><span aria-hidden="true">&larr;</span> '+e(copy.back)+'</a>'+
    '<h1>'+e(title)+'</h1><div class="event-page-grid">'+
    '<div class="event-page-info"><div class="event-page-meta"><div><span class="event-meta-label">'+e(copy.date)+'</span><time datetime="'+e(event.start)+'">'+e(date)+'</time></div>'+
    (location?'<div><span class="event-meta-label">'+e(copy.location)+'</span><span>'+e(location)+'</span></div>':'')+'</div>'+
    requirement+joinNote+actions+(active?'<a class="event-calendar" href="/events/'+event.id+'?calendar=ics" download>Add to calendar (.ics)</a>':'')+'</div><div class="event-page-content"'+
    (hasRecap?' data-recap-id="'+e(event.id)+'"':'')+'>'+
    (hasPhoto?'<div class="event-page-media"><img class="discovery-event-image" src="'+e(image)+'" alt="'+e(title)+'"></div>':'')+
    '<h2>'+(hasRecap?e(copy.recap):e(copy.details))+'</h2><p class="event-page-description">'+e(description)+'</p>'+
    '</div></div><div class="event-page-share"><h2>'+e(copy.share)+'</h2>'+sharing(canonical,title,settings)+'</div></div></section>';
  return {id:event.id,title,canonical,image,description:description.replace(/\s+/g,' ').slice(0,250),schema,content};
}

export function registerPublicDiscovery(app,{published,getEvents,renderEvent,campaigns=[]}){
  app.get('/events/:id',async(req,res,next)=>{
    if(!/^[1-9]\d{0,17}$/.test(req.params.id))return next();
    res.set('Cache-Control','no-store');
    const events=await getEvents();
    if(!getEvents.ready)return res.set('Retry-After','60').sendStatus(503);
    const event=events.find(item=>item.id===req.params.id);
    if(!event||!eventHasPublicPage(event))return next();
    if(req.query.calendar==='ics'){
      if(Date.parse(event.end||event.start)<Date.now())return next();
      return res.set('X-Robots-Tag','noindex').attachment('tmc-event-'+event.id+'.ics')
        .type('text/calendar').send(eventCalendar(event));
    }
    const snapshot=published();
    const detail=eventDetail(event,snapshot.documents['@site-settings']);
    const path=new URL(detail.canonical).pathname;
    if(req.path!==path)return res.redirect(301,redirectLocation(path,req.originalUrl,campaigns));
    const page=snapshot.catalogue.paths.get('/events');
    if(!page||!publicMetadata(page,snapshot.documents[page.id]).indexable)res.set('X-Robots-Tag','noindex, nofollow');
    res.type('html').send(renderEvent(snapshot,detail,{past:pageEvents(events).past}));
  });
}
