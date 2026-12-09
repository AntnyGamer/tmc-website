const origin='https://www.themoralcoalition.org';
const organization={'@type':'Organization','@id':origin+'/#organization',name:'The Moral Coalition'};
const context='https://schema.org';
export function structuredData(page,options={}) {
  const blocks=structuredClone(page.schema??[]);
  if(page.article){
    const old=blocks.find(block=>['Article','BlogPosting','NewsArticle'].includes(block['@type']));
    const article={...old,'@context':context,'@type':old?.['@type']??'BlogPosting',headline:options.articleHeadline||page.heading,
      author:page.article.author===organization.name?organization:{'@type':'Person',name:page.article.author},
      datePublished:old?.datePublished?.slice(0,10)===page.article.date?old.datePublished:page.article.date,
      publisher:organization,url:page.canonical,mainEntityOfPage:page.canonical};
    if(page.lastmod&&page.lastmod.slice(0,10)>=page.article.date)article.dateModified=page.lastmod;else delete article.dateModified;
    if(page.article.summary)article.description=page.article.summary;
    if(page.article.cover)article.image=origin+page.article.cover;
    else if(page.managed)delete article.image;
    if(old)blocks.splice(blocks.indexOf(old),1,article);else blocks.push(article);
  }
  for(const block of blocks){
    if(typeof block.url==='string'&&block.url.startsWith(origin)&&['WebPage','AboutPage','ContactPage','CollectionPage','ImageGallery'].includes(block['@type'])){
      const previous=block.url;
      block.url=page.canonical;
      if(typeof block['@id']==='string'&&block['@id'].startsWith(previous+'#'))block['@id']=page.canonical+block['@id'].slice(previous.length);
      const items=block.breadcrumb?.itemListElement;
      if(items?.length){const last=items.at(-1);last.item=page.canonical;last.name=page.heading??last.name;}
    }
    if(block['@type']==='Organization'&&block['@id']===organization['@id']){
      const socials=options.siteSettings?.socials;
      if(socials){
        const hosts={facebook:'facebook.com',youtube:'youtube.com',x:'x.com',tiktok:'tiktok.com',discord:'discord.com',reddit:'reddit.com'};
        const network=url=>{try{return new URL(url).hostname.replace(/^www\./,'');}catch{return '';}};
        block.sameAs=[...new Set([...(block.sameAs??[]).filter(url=>!Object.keys(socials).some(key=>network(url)===hosts[key])),...Object.values(socials)])];
      }
      if(options.siteSettings?.logo)block.logo={'@type':'ImageObject',url:origin+options.siteSettings.logo};
    }
  }
  if(page.path==='/events')for(const event of options.upcoming??[]){
    if(typeof event.location!=='string'||!event.location.trim())continue;
    blocks.push({'@context':context,'@type':'Event',name:event.title,startDate:event.start,
      ...(event.end!==event.start?{endDate:event.end}:{}),location:{'@type':'Place',name:event.location},
      ...(typeof event.description==='string'&&event.description?{description:event.description.replace(/\*\*|__/g,'')}:{}),...(/^https:\/\/portal\.themoralcoalition\.org\/tmc-event-photo\/\d+(?:\?v=\d+)?$/.test(event.photo??'')?{image:event.photo}:{})});
  }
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
