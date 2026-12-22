import {defaultSocials,socialLinks,socialHost} from './socials.mjs';
import {eventPhoto} from './events.mjs';
const origin='https://www.themoralcoalition.org';
const organization={'@type':'Organization','@id':origin+'/#organization',name:'The Moral Coalition'};
const context='https://schema.org';
export function eventStructuredData(event,{description=event.description,image=eventPhoto(event.photo)}={}){
  const physicalLocation=typeof event.location==='string'?event.location.trim():'';
  const canonical=event.id?origin+'/events/'+event.id:null;
  let location,attendanceMode;
  if(event.mode==='remote'){
    if(!canonical)return null;
    attendanceMode='https://schema.org/OnlineEventAttendanceMode';
    location={'@type':'VirtualLocation',url:canonical,...(physicalLocation?{name:physicalLocation}:{})};
  }else if(event.mode==='hybrid'){
    attendanceMode='https://schema.org/MixedEventAttendanceMode';
    const locations=[
      ...(physicalLocation?[{'@type':'Place',name:physicalLocation}]:[]),
      ...(canonical?[{'@type':'VirtualLocation',url:canonical}]:[])
    ];
    if(!locations.length)return null;
    location=locations.length===1?locations[0]:locations;
  }else{
    if(!physicalLocation)return null;
    if(event.mode==='in_person')attendanceMode='https://schema.org/OfflineEventAttendanceMode';
    location={'@type':'Place',name:physicalLocation};
  }
  return {'@context':context,'@type':'Event',...(canonical?{'@id':canonical+'#event',url:canonical}:{}),name:event.title,startDate:event.start,
    ...(Date.parse(event.end)>Date.parse(event.start)?{endDate:event.end}:{}),...(attendanceMode?{eventAttendanceMode:attendanceMode}:{}),location,
    ...(typeof description==='string'&&description?{description:description.replace(/\*\*|__/g,'').trim()}:{}),organizer:{...organization,url:origin+'/'},...(image?{image}:{})};
}

export function structuredData(page,options={}) {
  const blocks=structuredClone(page.schema??[]).filter(block=>block['@type']!=='FAQPage');
  if(page.article){
    const old=blocks.find(block=>['Article','BlogPosting','NewsArticle'].includes(block['@type']));
    const article={...old,'@context':context,'@type':old?.['@type']??'BlogPosting',headline:options.articleHeadline||page.heading,
      author:page.article.author===organization.name?organization:{'@type':'Person',name:page.article.author},
      datePublished:old?.datePublished?.slice(0,10)===page.article.date?old.datePublished:page.article.date,
      publisher:organization,url:page.canonical,mainEntityOfPage:page.canonical};
    if(page.lastmod&&page.lastmod.slice(0,10)>=page.article.date)article.dateModified=page.lastmod;else delete article.dateModified;
    if(page.article.summary)article.description=page.article.summary;
    else if(page.managed)delete article.description;
    if(page.article.cover)article.image=origin+page.article.cover;
    else if(page.managed)delete article.image;
    if(old)blocks.splice(blocks.indexOf(old),1,article);else blocks.push(article);
  }
  for(const block of blocks){
    if(typeof block.url==='string'&&block.url.startsWith(origin)&&['WebPage','AboutPage','ContactPage','CollectionPage','ImageGallery'].includes(block['@type'])){
      const previous=block.url;
      block.url=page.canonical;
      if(page.managed&&page.heading!==page.defaultHeading)block.name=page.heading;
      if(typeof block['@id']==='string'&&block['@id'].startsWith(previous+'#'))block['@id']=page.canonical+block['@id'].slice(previous.length);
      const items=block.breadcrumb?.itemListElement;
      if(items?.length){const last=items.at(-1);last.item=page.canonical;last.name=page.heading??last.name;}
    }
    if(block['@type']==='Organization'&&block['@id']===organization['@id']){
      const hosts=new Set([...defaultSocials.map(link=>socialHost(link.href)),'reddit.com']);
      block.sameAs=[...new Set([...(block.sameAs??[]).filter(url=>!hosts.has(socialHost(url))),...(options.footerSocialUrls??socialLinks(options.siteSettings?.socials).map(link=>link.href))])];
      if(options.siteSettings?.logo)block.logo={'@type':'ImageObject',url:origin+options.siteSettings.logo};
    }
  }
  if(page.path==='/events')for(const event of options.upcoming??[]){
    const block=eventStructuredData(event);
    if(block)blocks.push(block);
  }
  if(options.questions?.length)blocks.push({'@context':context,'@type':'FAQPage',url:page.canonical,mainEntity:options.questions});
  if(!page.article&&!blocks.length&&page.indexable)blocks.push({'@context':context,'@type':'WebPage','@id':page.canonical+'#webpage',url:page.canonical,name:options.articleHeadline||page.heading,publisher:organization});
  if(page.article||page.path?.startsWith('/blog/category/')){
    const blog=options.catalogue?.paths.get('/blog');
    if(blog?.indexable&&!blocks.some(block=>block['@type']==='BreadcrumbList')){
      const trail=[{name:'Home',item:origin+'/'},{name:blog.heading,item:blog.canonical},{name:options.articleHeadline||page.heading,item:page.canonical}];
      blocks.push({'@context':context,'@type':'BreadcrumbList',itemListElement:trail.map((item,index)=>({'@type':'ListItem',position:index+1,...item}))});
    }
  }
  return blocks;
}
