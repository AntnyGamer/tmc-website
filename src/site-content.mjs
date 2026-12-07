import { escape as e, picture } from './html.mjs';

function anchors($,selector) { return $(selector).toArray().map(node=>$(node)); }
const navLabel = page => ({'/':'Home','/our-mission':'Our Mission','/our-team':'Our Team','/10-moral-points':'10 Moral Points',
  '/events':'Events','/media':'Media','/blog':'Blog'})[page.id];

export function updateNavigation($,catalogue,settings) {
  if(!catalogue)return;
  const original=anchors($,'header nav[aria-label="Site"] a');
  if(!original.length)return;
  const paths=new Map(original.map(link=>[link.attr('href'),link.text().trim()]));
  const pages=[...catalogue.byId.values()].filter(page=>page.navigation&&page.visibility==='public').sort((left,right)=>left.navOrder-right.navOrder||left.heading.localeCompare(right.heading));
  const changed=[...catalogue.byId.values()].some(page=>page.managed&&
    (paths.has(page.id)||page.navigation));
  if(!changed&&!settings?.navigation)return;
  const items=settings?.navigation??pages.map(page=>({href:page.path,label:page.managed&&page.heading!==page.defaultHeading?
    page.heading:paths.get(page.id)??navLabel(page)??page.heading,children:[]}));
  for(const menu of anchors($,'header nav[aria-label="Site"],header nav[aria-label="Mobile navigation"]')){
    const list=menu.find('ul').first();
    const frame=list.find('li').first().clone();
    if(list.length)list.empty(); else menu.empty();
    for(const entry of items){
      const {label,href,children}=entry;
      if(list.length&&frame.length){
        const item=frame.clone().removeAttr('id');
        item.find('[id]').removeAttr('id');
        const link=item.find('a').first();
        link.removeAttr('aria-current').attr('href',href).text(label);
        if(children.length){
          item.addClass('managed-menu-item');
          const sub=$('<ul class="managed-menu-sub">');
          for(const child of children)sub.append($('<li>').append($('<a>').attr('href',child.href).text(child.label)));
          item.append(sub);
        }
        list.append(item);
      }else {
        menu.append($('<a>').attr('href',href).text(label));
        if(children.length){
          const submenu=$('<details class="managed-mobile-sub">').append($('<summary>').text('More '+label+' links'));
          for(const child of children)submenu.append($('<a>').attr('href',child.href).text(child.label));
          menu.append(submenu);
        }
      }
    }
  }
}

export function insertGenericPage($, page, variants) {
  const main=$('main').first();
  main.empty().addClass('site-flow managed-content');
  const article=page.article;
  let content='<section class="site-user-section managed-intro"><h1 data-page-name>' + e(page.heading) + '</h1>';
  if(article){
    const date=new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeZone:'UTC'}).format(new Date(article.date+'T00:00:00Z'));
    content+='<p class="managed-byline">'+e(article.author)+' · <time datetime="'+e(article.date)+'">'+e(date)+'</time></p>';
    if(article.cover)content+=picture(article.cover,article.summary||page.heading,variants,{lazy:false,sizes:'(max-width: 860px) 95vw, 820px'});
    if(article.summary)content+='<p>'+e(article.summary)+'</p>';
    if(article.tags.length)content+='<ul class="managed-tags" aria-label="Article tags">'+article.tags.map(tag=>'<li>'+e(tag)+'</li>').join('')+'</ul>';
  }
  main.append(content+'</section>');
}

export function updateArticle($, page, variants) {
  if(!page.managed||!page.article||page.custom)return;
  const {article,originalArticle}=page;
  if(!originalArticle)return;
  const heading=$('main h1').first();
  if(page.heading!==page.defaultHeading)heading.text(page.heading);
  if(article.author!==originalArticle.author)$('[data-hook="post-metadata-author"]').text(article.author);
  if(article.date!==originalArticle.date){
    const date=new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeZone:'UTC'}).format(new Date(article.date+'T00:00:00Z'));
    $('[data-hook="post-metadata-date"]').attr('datetime',article.date).text(date);
  }
  if(article.cover&&article.cover!==originalArticle.cover){
    heading.parent().after('<div class="managed-replacement-cover">'+picture(article.cover,page.heading,variants,{lazy:false})+'</div>');
  }
  if(article.tags.length)heading.parent().after('<ul class="managed-tags" aria-label="Article tags">'+article.tags.map(tag=>'<li>'+e(tag)+'</li>').join('')+'</ul>');
}

export function updateBlog($,page,catalogue,seed){
  if(page.id!=='/blog'&&!page.id?.startsWith('/blog/category/'))return;
  const category=page.id==='/blog'?null:page.id.slice('/blog/category/'.length);
  const listing=catalogue??{byId:new Map()};
  for(const item of listing.byId.values()){
    if(!item.article||!item.managed)continue;
    for(const link of anchors($,'main a[href="'+item.id+'"]')){
      if(item.visibility!=='public'||(category&&!item.article.categories.includes(category))){
        const card=link.closest('li,article');
        if(card.length)card.remove(); else link.remove();
      }else link.attr('href',item.path);
    }
  }
  const posts=listing.byId.size?[...listing.byId.values()].filter(item=>item.article&&item.visibility==='public'&&(!category||item.article.categories.includes(category))).map(item=>({path:item.path,title:item.heading,date:item.article.date})):
    seed.posts.filter(item=>!category||item.categoryIds.includes(seed.categories.find(group=>group.slug===category)?.id)).map(item=>({path:'/blog/post/'+item.slug,title:item.title,date:item.firstPublishedDate??''}));
  const shown=new Set($('main a[href^="/blog/post/"]').map((_,element)=>element.attribs.href).get());
  const archive=posts.filter(post=>!shown.has(post.path)).sort((left,right)=>right.date.localeCompare(left.date));
  if(archive.length)$('main').append('<section class="blog-archive"><h2>More posts</h2><ul>'+archive.map(post=>
    '<li><a href="'+e(post.path)+'">'+e(post.title)+'</a></li>').join('')+'</ul></section>');
}
