import {load} from 'cheerio';
import {escape as e,json} from './html.mjs';
import {socialHost,socialLinks} from './socials.mjs';
import {livePage} from './pages.mjs';

const origin='https://www.themoralcoalition.org';
const portal='https://portal.themoralcoalition.org';
const defaultImage=origin+'/media/341bf8_5da41766a9864e7c8802bc6522c5ac0f~mv2.png';
const text=markup=>load(String(markup??''),{},false).text().replace(/\s+/g,' ').trim();
const socialActions={
  'facebook.com':['Facebook',url=>'https://www.facebook.com/sharer/sharer.php?u='+url],
  'linkedin.com':['LinkedIn',url=>'https://www.linkedin.com/sharing/share-offsite/?url='+url],
  'x.com':['X',url=>'https://x.com/intent/post?url='+url],
  'reddit.com':['Reddit',url=>'https://www.reddit.com/submit?url='+url],
  'whatsapp.com':['WhatsApp',url=>'https://wa.me/?text='+url]
};

export function sharing(url,title,settings){
  const targets=new Set(socialLinks(settings?.socials).map(link=>{
    const host=socialHost(link.href);
    return host==='wa.me'||host?.endsWith('.whatsapp.com')?'whatsapp.com':host;
  }));
  return '<div class="tmc-share" role="group" aria-label="Share" data-share-url="'+e(url)+'" data-share-title="'+e(title)+'">'+
    '<button type="button" data-share-copy>Copy link</button><button type="button" data-share-native hidden>Share</button>'+
    [...targets].map(host=>Object.hasOwn(socialActions,host)?socialActions[host]:null).filter(Boolean)
      .map(([name,link])=>'<a href="'+e(link(encodeURIComponent(url)))+'" target="_blank" rel="noopener noreferrer">'+name+'</a>').join('')+
    '<span data-share-status role="status"></span></div>';
}

export function publicMetadata(page,doc={}){
  const seo=doc.seo??{};
  return {id:page.id,path:page.path,canonical:page.canonical,title:seo.title||page.title,
    description:seo.description??(page.managed&&page.article?.summary||page.meta.description||''),
    indexable:livePage(page)&&page.indexable&&seo.indexable!==false,visibility:page.visibility,
    titleOverride:Boolean(seo.title),descriptionOverride:seo.description!==undefined};
}

function shell(title,main,{description='',canonical='',image='',schema}={}){
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<title>'+e(title)+' | The Moral Coalition</title><link rel="stylesheet" href="/site.css">'+
    (canonical?'<link rel="canonical" href="'+e(canonical)+'"><meta property="og:url" content="'+e(canonical)+'">'+
      '<meta name="description" content="'+e(description)+'"><meta property="og:title" content="'+e(title)+'">'+
      '<meta property="og:description" content="'+e(description)+'"><meta property="og:image" content="'+e(image)+'">':
      '<meta name="robots" content="noindex, follow">')+
    (schema?'<script type="application/ld+json">'+json(schema)+'</script>':'')+
    '<script src="/site.js" defer></script></head><body><header class="discovery-nav"><a href="/">The Moral Coalition</a>'+
    '<nav aria-label="Site navigation"><a href="/blog">Blog</a><a href="/events">Events</a></nav></header>'+
    '<main class="discovery-main">'+main+'</main></body></html>';
}
export function registerPublicDiscovery(app,{published,getEvents}){
  app.get('/events/:id',async(req,res,next)=>{
    if(!/^[1-9]\d{0,17}$/.test(req.params.id))return next();
    const event=(await getEvents()).find(item=>item.id===req.params.id);
    if(!event)return next();
    const title=event.title,canonical=origin+'/events/'+event.id;
    const description=text(event.recap||event.description||'').slice(0,3000);
    const photo=/^https:\/\/portal\.themoralcoalition\.org\/tmc-event(?:-recap)?-photo\/\d+(?:\?v=\d+)?$/.test(event.photo??'')?event.photo:defaultImage;
    const options={dateStyle:'full',timeStyle:'short',timeZone:event.timeZone||'America/New_York'};
    let date;
    try{date=new Intl.DateTimeFormat('en-US',options).format(new Date(event.start));}
    catch{date=new Date(event.start).toISOString();}
    const settings=published().documents['@site-settings'];
    const signup=event.registration&&Date.parse(event.start)>Date.now()?'<p><a class="button" href="'+portal+'/event-registration/'+event.id+'">Register for this event</a></p>':'';
    const requirement=event.registrationRequired&&Date.parse(event.start)>Date.now()?'<p>Registration is required to attend.</p>':'';
    const schema=event.location?{'@context':'https://schema.org','@type':'Event',name:title,url:canonical,startDate:event.start,
      ...(event.end!==event.start?{endDate:event.end}:{}),location:{'@type':'Place',name:event.location},description,image:photo}:null;
    res.type('html').send(shell(title,'<p><a href="/events">All events</a></p><h1>'+e(title)+'</h1><p><time datetime="'+e(event.start)+
      '">'+e(date)+'</time></p>'+(event.location?'<p>'+e(event.location)+'</p>':'')+
      '<img class="discovery-event-image" src="'+e(photo)+'" alt=""><p>'+e(description)+'</p>'+requirement+signup+sharing(canonical,title,settings),
    {canonical,image:photo,description:description.slice(0,250),schema}));
  });
}
