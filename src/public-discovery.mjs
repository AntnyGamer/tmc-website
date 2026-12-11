import {load} from 'cheerio';
import {escape as e,json} from './html.mjs';
import {socialHost,socialLinks} from './socials.mjs';
import {livePage} from './pages.mjs';

const origin='https://www.themoralcoalition.org';
const portal='https://portal.themoralcoalition.org';
const defaultImage=origin+'/media/341bf8_5da41766a9864e7c8802bc6522c5ac0f~mv2.png';
const text=markup=>load(String(markup??''),{},false).text().replace(/\s+/g,' ').trim();
const normalize=value=>value.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();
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

function phrase(body){
  const change=id=>body?.changes?.[id];
  function visible(id){
    const patch=change(id);
    if(patch?.removed)return 0;
    const styles=patch?.styles;
    const desktop=styles?.desktop?.hidden??false;
    const tablet=styles?.tablet?.hidden??desktop;
    const mobile=styles?.mobile?.hidden??tablet;
    return (desktop?0:1)|(tablet?0:2)|(mobile?0:4);
  }
  function wording(layer,fallback){
    const patch=change(layer.id);
    if(patch?.richText&&!['link','button'].includes(layer.type))return patch.richText.map(run=>run.text).join('');
    return patch?.text??fallback;
  }
  return (body?.sections??[]).flatMap(section=>{
    const sectionVisibility=visible(section.id);
    if(!sectionVisibility||section.imported)return [];
    const parents=new Map((section.groups??[]).flatMap(group=>group.members.map(member=>[member,group.id])));
    const blocks=section.blocks.flatMap(block=>{
      if(!['heading','paragraph','link','button'].includes(block.type))return [];
      let rendered=sectionVisibility;
      for(let id=block.id;id&&rendered;id=parents.get(id))rendered&=visible(id);
      return rendered?wording(block,block.text??''):[];
    });
    return [wording(section,section.title),...blocks];
  }).join(' ');
}
function indexPages(snapshot){
  return [...snapshot.catalogue.paths.values()].flatMap(page=>{
    const doc=snapshot.documents[page.id];
    const metadata=publicMetadata(page,doc);
    if(!metadata.indexable||page.id==='/error404')return [];
    return [{title:page.heading,path:page.path,description:text(metadata.description).slice(0,260),kind:page.article?'Article':'Page',
      words:normalize(phrase(doc).slice(0,16000))}];
  });
}
function indexEvents(events){
  return events.filter(item=>item.title&&item.id).map(item=>({title:item.title,path:'/events/'+item.id,
    description:text(item.recap||item.description||'').slice(0,260),kind:'Event',words:normalize(item.location??'')}));
}
function rank(items,query){
  const whole=normalize(query), terms=[...new Set(whole.split(/\s+/).filter(Boolean))].slice(0,12);
  return items.flatMap(item=>{
    const head=normalize(item.title),desc=normalize(item.description),path=item.path.replaceAll('-',' ');
    if(!terms.every(word=>[head,desc,path,item.words].some(value=>value.includes(word))))return [];
    const relevance=(head===whole?40:head.includes(whole)?20:0)+terms.reduce((sum,word)=>sum+
      (head.includes(word)?8:0)+(desc.includes(word)?4:0)+(path.includes(word)?2:0)+(item.words.includes(word)?1:0),0);
    return [{item,relevance}];
  }).sort((a,b)=>b.relevance-a.relevance||a.item.title.localeCompare(b.item.title));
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
    '<nav aria-label="Site navigation"><a href="/blog">Blog</a><a href="/events">Events</a><a href="/search">Search</a></nav></header>'+
    '<main class="discovery-main">'+main+'</main></body></html>';
}
export function registerPublicDiscovery(app,{published,getEvents}){
  let revision, pageIndex=[];
  app.get('/search',async(req,res)=>{
    const input=typeof req.query.q==='string'?req.query.q.trim().slice(0,120):'';
    const offset=/^[1-9]\d{0,2}$/.test(req.query.offset??'')?Number(req.query.offset):0;
    const search='<h1>Search the website</h1><form action="/search" role="search"><label for="site-query">Search pages, articles and events</label>'+
      '<div><input id="site-query" name="q" type="search" maxlength="120" value="'+e(input)+'"><button>Search</button></div></form>';
    res.set({'Cache-Control':'no-store','X-Robots-Tag':'noindex'});
    if(!input)return res.type('html').send(shell('Search',search+'<p>Enter a title, topic, or event name.</p>'));
    const current=published();
    if(revision!==current.id){pageIndex=indexPages(current);revision=current.id;}
    const ranked=rank(pageIndex.concat(indexEvents(await getEvents())),input);
    const results=ranked.slice(offset,offset+20).map(({item})=>'<li><p>'+e(item.kind)+'</p><h2><a href="'+e(item.path)+'">'+
      e(item.title)+'</a></h2>'+(item.description?'<p>'+e(item.description)+'</p>':'')+'</li>').join('');
    const navigation=(offset>0?'<a href="/search?q='+e(encodeURIComponent(input))+'&amp;offset='+Math.max(0,offset-20)+'">Previous results</a> ':'')+
      (offset+20<ranked.length&&offset+20<1000?'<a href="/search?q='+e(encodeURIComponent(input))+'&amp;offset='+(offset+20)+'">Next results</a>':'');
    res.type('html').send(shell('Search',search+(results?'<ul class="discovery-results">'+results+'</ul>':'<p>No results for “'+e(input)+'”.</p>')+navigation));
  });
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
