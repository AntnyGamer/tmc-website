import { escape as e, picture } from './html.mjs';
import { founderPath } from './seo.mjs';

function anchors($,selector) { return $(selector).toArray().map(node=>$(node)); }
const articleDate = new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeZone:'UTC'});
const formatArticleDate = value => articleDate.format(new Date(value+'T00:00:00Z'));
const navLabel = page => ({'/':'Home','/our-mission':'Our Mission','/our-team':'Our Team','/10-moral-points':'10 Moral Points',
  '/events':'Events','/media':'Media','/blog':'Blog'})[page.id];

export function updateNavigation($,catalogue,settings,path) {
  if(!catalogue)return;
  const original=anchors($,'header nav[aria-label="Site"] a');
  if(!original.length)return;
  const paths=new Map(original.map(link=>[link.attr('href'),link.text().trim()]));
  if(!settings?.navigation&&!catalogue.byId.values().some(page=>page.managed&&
    (paths.has(page.id)||page.navigation)))return;
  const items=settings?.navigation??[...catalogue.byId.values()]
    .filter(page=>page.navigation&&page.visibility==='public')
    .sort((left,right)=>left.navOrder-right.navOrder||left.heading.localeCompare(right.heading))
    .map(page=>({href:page.path,label:page.managed&&page.heading!==page.defaultHeading?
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
        item.find('[data-part="menu-item-content"]').toggleClass('menu__item--selected',entry.href===path);
        link.removeAttr('aria-current').attr('href',href).text(label);
        if(entry.href===path)link.attr('aria-current','page');
        if(children.length){
          item.addClass('managed-menu-item');
          const sub=$('<ul class="managed-menu-sub">');
          for(const child of children){
            const childLink=$('<a>').attr('href',child.href).text(child.label);
            if(child.href===path)childLink.attr('aria-current','page');
            sub.append($('<li>').append(childLink));
          }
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

export function updateResourceLinks($,catalogue){
  if(!catalogue)return;
  // Add contextual links after saved text edits so existing editor paths stay valid.
  function linkText(selector,label,id){
    const target=catalogue.byId.get(id);
    if(target?.visibility!=='public'||catalogue.documentFor(id)?.seo?.indexable===false)return;
    $(selector).contents().each((_,node)=>{
      if(node.type!=='text'||!node.data.includes(label))return;
      const offset=node.data.indexOf(label);
      $(node).replaceWith(e(node.data.slice(0,offset))+'<a class="context-link" href="'+e(target.path)+'">'+e(label)+'</a>'+e(node.data.slice(offset+label.length)));
    });
  }
  linkText('#comp-mu4d5awk p, #viewer-ldils7 > span > span','Anthony Bongiovanni',founderPath);
  linkText('#comp-mu4d5b04 p','501(c)(3) tax-exempt nonprofit organization','/transparency');
  if(catalogue.byId.get('/event-galleries')?.visibility!=='public'){
    $('main [data-site-slot="gallery-preview"]').closest('section').remove();
  }
  $('main .resource-section a[href^="/"],main a[href="/event-galleries"]').each((_,node)=>{
    const link=$(node),page=catalogue.byId.get(link.attr('href'));
    if(!page)return;
    if(page.visibility==='public')link.attr('href',page.path);
    else if(link.parent().is('li')&&link.parent().children().length===1)link.parent().remove();
    else link.remove();
  });
}

export function insertGenericPage($, page) {
  const main=$('main').first();
  main.empty().addClass('site-flow managed-content');
  $('header .menu__item--selected').removeClass('menu__item--selected');
  $('header a[aria-current]').removeAttr('aria-current');
  const article=page.article;
  let content='<section class="site-user-section managed-intro"><h1 data-page-name>' + e(page.heading) + '</h1>';
  if(article){
    const date=formatArticleDate(article.date);
    content+='<p class="managed-byline">'+e(article.author)+' · <time datetime="'+e(article.date)+'">'+e(date)+'</time></p>';
    if(article.summary)content+='<p>'+e(article.summary)+'</p>';
    if(article.tags.length)content+='<ul class="managed-tags" aria-label="Article tags">'+article.tags.map(tag=>'<li>'+e(tag)+'</li>').join('')+'</ul>';
  }
  if(page.id==='/faq')content+='<div data-site-slot="faq-page"></div>';
  main.append(content+'</section>');
}

export function updateArticle($, page) {
  if(!page.managed||!page.article||page.custom)return;
  const {article,originalArticle}=page;
  if(!originalArticle)return;
  const heading=$('main h1').first();
  if(page.heading!==page.defaultHeading)heading.text(page.heading);
  if(article.author!==originalArticle.author)$('[data-hook="post-metadata-author"]').text(article.author);
  if(article.date!==originalArticle.date){
    const date=formatArticleDate(article.date);
    $('[data-hook="post-metadata-date"]').attr('datetime',article.date).text(date);
  }
  if(article.tags.length)heading.parent().after('<ul class="managed-tags" aria-label="Article tags">'+article.tags.map(tag=>'<li>'+e(tag)+'</li>').join('')+'</ul>');
}

const previewDate=new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeZone:'UTC'});

function previewMetadata($,card,post,catalogue,category){
  const {date,categories}=post.article;
  const title=card.find('h2').first();
  card.addClass('post-preview');
  card.find('img[srcset]').attr('sizes','(max-width: 640px) 91vw, (max-width: 1023px) 44vw, 365px');
  card.closest('.repeater').addClass('post-previews');
  const meta=$('<div class="post-preview-meta" data-shared-copy>').append(
    $('<time>').attr('datetime',date).text(previewDate.format(new Date(date+'T00:00:00Z'))));
  for(const slug of categories){
    const group=catalogue.byId.get('/blog/category/'+slug);
    if(slug!==category&&group?.visibility==='public')meta.append($('<a>').attr('href',group.path).text(group.categoryLabel));
  }
  title.closest('.collapsible-text').before(meta);
}

export function updateBlog($,page,catalogue,variants,template,canvas){
  if(!catalogue)return;
  function updateCover(card,post){
    let cover=card.find('[data-hook="cover-media-link"]');
    if(!cover.length&&post.article.cover){
      const container=card.find('.cover-media').first();
      if(!container.length)return;
      cover=$('<a class="_link_l9oct_29" data-hook="cover-media-link" target="_self">').attr('href',post.path);
      cover.append($('<div class="cover-media-overlay _userOverlay_l9oct_76" data-hook="cover-media-overlay" aria-hidden="true">'));
      container.empty().append(cover);
    }
    if(!cover.length)return;
    const imageClass=cover.find('img').attr('class')??'cover-media-image _media_l9oct_19';
    cover.find('img').remove();
    if(post.article.cover){
      const image=$(picture(post.article.cover,post.heading,variants,{lazy:false,sizes:'(max-width: 720px) 90vw, 50vw'}));
      image.attr({'class':imageClass,'data-hook':'cover-media-image'});
      cover.prepend(image);
    }else card.addClass('blog-card-no-cover');
  }
  function updateCard(card,post,category,created=false){
    const {article,originalArticle}=post;
    if(created||post.managed){
      if(created||post.heading!==post.defaultHeading)card.find('h2').first().text(post.heading);
      if(created||article.summary!==originalArticle?.summary)card.find('.collapsible-text p').first().text(article.summary||post.excerpt||'');
      if(created||article.cover!==originalArticle?.cover)updateCover(card,post);
    }
    if(canvas)card.attr('data-article-id',post.id);
    card.find('a[href^="/blog/post/"]').attr('href',post.path);
    previewMetadata($,card,post,catalogue,category);
  }
  if(page.article){
    const groups=page.article.categories.map(slug=>catalogue.byId.get('/blog/category/'+slug))
      .filter(group=>group?.visibility==='public');
    let labels=$('main [data-hook="post-categories-list"]').first();
    if(!labels.length&&page.custom&&groups.length){
      labels=$('<ul class="article-categories">').insertAfter('main .managed-byline');
    }
    if(labels.length){
      const original=labels.children('li');
      const originalCategories=page.originalArticle?.categories;
      // Keep the imported labels and their editable links when the categories haven't changed.
      if(!original.length||groups.length!==original.length||groups.some((group,i)=>group.heading!==group.defaultHeading||group.id!=='/blog/category/'+originalCategories?.[i])){
        labels.empty();
        for(const group of groups){
          labels.append($('<li data-shared-copy>').append($('<a>').attr('href',group.path).text(group.categoryLabel)));
        }
      }
      labels.closest('.post-categories').removeAttr('style').attr('hidden',groups.length?null:'');
      if(groups.length)labels.addClass('article-categories');
    }
    // Preserve the authored Recent Posts selection and copy unless the article changes.
    const recent=$('main #comp-mwz8uuke');
    recent.find('.repeater-items-container > li').each((_,node)=>{
      const card=$(node),url=card.find('a[href^="/blog/post/"]').first().attr('href');
      if(!url)return;
      const post=catalogue.byId.get(url)??catalogue.paths.get(url);
      if(!post?.article||post.visibility!=='public')card.remove();
      else updateCard(card,post);
    });
    if(!canvas&&!recent.find('.post-preview').length)recent.remove();
  }
  if(page.id!=='/blog'&&!page.id?.startsWith('/blog/category/'))return;
  const category=page.id==='/blog'?null:page.id.slice('/blog/category/'.length);
  const list=$('main .repeater-items-container').first();
  if(!list.length)return;
  const existing=new Map();
  for(const node of list.children('li').toArray()){
    const card=$(node),path=card.find('a[href^="/blog/post/"]').first().attr('href');
    if(path)existing.set(path,card);
  }
  const posts=[...catalogue.byId.values()].filter(item=>item.article&&item.visibility==='public'&&
    (!category||item.article.categories.includes(category))).sort((a,b)=>b.article.date.localeCompare(a.article.date));
  const groups=new Map();
  if(!category){
    // Keep existing filter positions stable for saved canvas text when new categories are added.
    const used=new Set(posts.flatMap(post=>post.article.categories));
    for(const slug of new Set(['member-spotlight-monday','bible-verses','official-policy-belief',...used])){
      if(!used.has(slug))continue;
      const group=catalogue.byId.get('/blog/category/'+slug);
      if(group?.visibility==='public')groups.set(slug,group.categoryLabel);
    }
  }
  const visiblePaths=new Set(posts.flatMap(post=>[post.id,post.path]));
  for(const [path,card] of existing){
    if(!visiblePaths.has(path))card.remove();
  }
  for(const [index,post] of posts.entries()){
    const {article}=post;
    const authored=existing.get(post.id)??existing.get(post.path);
    const card=authored??$(template);
    if(!authored){
      card.find('[id]').each((_,node)=>{
        const item=$(node),id=item.attr('id');
        item.attr('id',id.replace(/__\d+$/, '__post'+index));
        item.attr('class',(item.attr('class')??'').replace(/__\d+\b/g,'__post'+index));
      });
      card.find('[data-component]').removeAttr('data-component');
    }
    updateCard(card,post,category,!authored);
    if(!category)card.attr('data-post-categories',article.categories.filter(slug=>groups.has(slug)).join(' '));
    list.append(card);
  }
  list.closest('.repeater').addClass('blog-listing');
  if(!category&&posts.length){
    const filters=$('<div class="blog-filters" role="search" aria-label="Blog" hidden>');
    const search=$('<input type="search" placeholder="Search articles" aria-label="Search articles">');
    const select=$('<select aria-label="Filter articles by category"><option value="">All categories</option></select>');
    for(const [slug,title] of groups)select.append($('<option>').val(slug).text(title));
    filters.append(search);
    if(select.children().length>1)filters.append(select);
    filters.append('<p role="status"></p>');
    list.before(filters);
  }
}
