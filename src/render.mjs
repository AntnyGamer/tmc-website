import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { load } from 'cheerio';
import { address, escape as e, homeHero, json, picture, pictureAttributes, siteIcon } from './html.mjs';
import { correctCashAppTag, defaultFaq, eventAlbums, eventCards, galleryPath, linkRecaps, renderSlot, widgetCopyDefaults } from './widgets.mjs';
import { structuredData } from './seo.mjs';
import { eventLocalDay } from './events.mjs';
import { applySiteSettings } from './site-settings.mjs';
import { analyticsPath } from './analytics.mjs';
import { emptyDocument,componentPath,visibleAtAnySize } from './document.mjs';
import {sectionOrder,blockMarkup,canvasCopyEntries,textWidthRules,blogLayoutSelector,layoutMarker,expandedTextAt,proseMarkup,legacyHeadingLines} from '../editor/components.js';
import {sharing} from './public-discovery.mjs';
import {fontAlias,fontFace,fontPath} from './fonts.mjs';
import {cloneImported,namespaceAnchors} from './imported-sections.mjs';
import { insertGenericPage,updateArticle,updateBlog,updateNavigation,updateResourceLinks } from './site-content.mjs';

const root = new URL('../content/', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
export const seed = JSON.parse(read('site.json'));
export function faqQuestions($) {
  // Imported copies share the same FAQ; only the canonical widget supplies discovery data.
  const slot=$('[data-site-slot="faq-page"]').filter((_,node)=>!$(node).closest('[data-import-instance]').length).first();
  return slot.find('.faq-question').map((_,node)=>({
    '@type':'Question',name:$(node).find('button').first().text(),acceptedAnswer:{'@type':'Answer',text:$(node).find('.faq-answer').first().text()}
  })).get();
}
export function sharedSettings(settings, home) {
  if(settings?.faq)return {...settings,faq:settings.faq.map(group=>({...group,
    questions:group.questions.map(item=>({...item,answer:correctCashAppTag(item.answer)}))
  }))};
  return {...settings,faq:defaultFaq(seed.cms.TmcFaqQuestions,home?.canvasCopy)};
}
export const media = JSON.parse(read('media.json'));
const imagePresentation = JSON.parse(read('image-presentation.json'));
const interactionPresentation = JSON.parse(read('interaction-presentation.json'));
const spotlightVideoPosters = new Set([
  '341bf8_134bfa5414c9453b8a8f6a2b6c73a80f',
  '341bf8_2f519b1160b4471da405962d46d844b8',
  '341bf8_b03f3da1a4c7427896d461c2cc259612'
]);
const sources=new Map();
for(const {key} of Object.values(seed.pages)){
  if(key&&!sources.has(key))sources.set(key,read('pages/'+key+'.html'));
}
// Register complete sources so page and section copies retain their component IDs.
for(const {key,title} of Object.values(seed.pages)){
  if(!['donate','founder','transparency'].includes(key))continue;
  const $=load(sources.get('home'));
  insertGenericPage($,{heading:title.split(' | ')[0]});
  $('main').addClass('resource-page').append(load(sources.get(key))('main').html());
  sources.set(key,$.html());
}
export const layoutKeys=new Map(Object.entries(JSON.parse(read('style-aliases.json'))));
export const assetVersions=new Map();
for(const key of new Set([...sources.keys()].map(key=>layoutKeys.get(key??'home')??key??'home'))){
  assetVersions.set('/layout/'+key+'.css',createHash('sha256').update(read('styles/'+key+'.css')).digest('hex').slice(0,16));
}
for(const name of ['site.css','site.js','blocks.css','blocks.js','analytics.js','footer.css','redesign.css'])assetVersions.set('/'+name,createHash('sha256').update(readFileSync(new URL('../public/'+name,import.meta.url))).digest('hex').slice(0,16));
const versioned=(path,base='')=>base+path+(!base&&assetVersions.has(path)?'?v='+assetVersions.get(path):'');
const sharedFooter = load(sources.get('home'))('footer').toString();
const blogCard = load(sources.get('blog'))('main .repeater-items-container > li').first().toString();
const componentSelector = 'main section, main h1, main h2, main h3, main h4, main h5, main h6, main p, main blockquote, main ul:not(.repeater-items-container):not(.managed-photos), main ol, main hr, main button, main img, main video, main a, main [data-testid="internal-container-content"], main [data-testid="internal-container-root"]';

function identify($) {
  const registry = new Map();
  const indexes = new Map();
  $(componentSelector+', main .category-header, main .category-header + .wix-presets-wrapper > .repeater').filter((_, element) => !$(element).closest('[data-site-slot]').length).each((_, element) => {
    const $element = $(element);
    const container = element.attribs.id || $element.parent().closest('[id]').attr('id') || 'section';
    const layout=$element.is(blogLayoutSelector);
    const box=!layout&&$element.is('[data-testid="internal-container-root"]');
    const base = 'p-' + (container + '-' + element.name+(layout?'-layout':box?'-box':'')).replace(/[^\w-]/g, '-').slice(0, 99);
    if(layout)$element.attr(layoutMarker,'');
    const ordinal = (indexes.get(base) ?? 0) + 1;
    indexes.set(base, ordinal);
    const id = base + '-' + ordinal;
    const editableText = $element.is('h1,h2,h3,h4,h5,h6,p,blockquote,a,button') && !$element.find('a,img,svg').length;
    const text = $element.text().trim();
    if (['h1','h2','h3','h4','h5','h6','p','blockquote','a','button'].includes(element.name) && text.length === 0 && !element.attribs.href) return;
    const label = element.name === 'section' ? $element.find('h1,h2,h3').first().text().trim() || 'Section' :
      element.name === 'img' ? element.attribs.alt || 'Image' :
      element.name === 'hr' ? 'Divider' :
      element.name === 'ul' || element.name === 'ol' ? 'List' :
      $element.is('.category-header') ? 'Category header' : $element.is('.category-header + .wix-presets-wrapper > .repeater') ? 'Blog posts' :
      box ? ($element.find('img,video,h1,h2,h3,h4,p').length ? 'Box' : 'Divider / Box') :
      element.name === 'div' ? 'Layout group' :
      text || element.name;
    if (element.name === 'section' && $element.parent().is('main')) $element.attr('data-page-section', id);
    $element.attr('data-component', id);
    const parent = $element.parent().closest('[data-component]').attr('data-component') ?? null;
    registry.set(id, { id, element: $element, text, label, parent, tag: element.name, editableText,
      href: element.attribs.href, src: element.attribs.src, alt: element.attribs.alt });
  });
  return registry;
}

function readProviders(){
  const $=load(sources.get('donate'));
  identify($);
  return $('[data-provider]').toArray().map(node=>{
    const link=$(node);
    return {key:link.attr('data-provider'),id:link.attr('data-component'),href:link.attr('href'),components:componentPath(link)};
  });
}
const providers=readProviders();

function donationLinks(document,settings){
  const links={};
  for(const provider of providers){
    if(!visibleAtAnySize(document,provider.components))continue;
    const legacy=settings?.donation?.href;
    const gofundme=provider.key==='gofundme';
    const allowed=gofundme?/^https:\/\/(?:www\.)?gofundme\.com\//i:/^https:\/\/cash\.app\//i;
    const href=document?.changes?.[provider.id]?.href??(gofundme&&allowed.test(legacy)?legacy:provider.href);
    if(allowed.test(href))links[provider.key]=address(href);
  }
  return links;
}

function readArchive(){
  const $=load(sources.get('events'));
  identify($);
  const list=$('#comp-mx25f23y');
  const cards=list.find('[data-start-date]').toArray().map(node=>{
    const card=$(node);
    return {id:card.attr('id'),components:componentPath(card),title:card.find('h3').first().text(),
      day:card.attr('data-start-date'),album:card.attr('data-album')};
  });
  return {cards,components:componentPath(list)};
}
const archive=readArchive();

// The imported cards predate Portal IDs. Match by local start day and title,
// preferring an explicit album assignment when two Portal events coincide.
export function recapIndex(past=[],document,settings){
  const available=visibleAtAnySize(document,archive.components);
  const cards=archive.cards.filter(card=>visibleAtAnySize(document,card.components));
  const matched=new Map();
  const normalize=title=>title.trim().toLowerCase();
  const titles=new Set(cards.map(card=>normalize(card.title)));
  const candidates=past.filter(event=>titles.has(normalize(event.title)))
    .map(event=>({id:event.id,title:normalize(event.title),day:eventLocalDay(event)}));
  for(const card of cards){
    const assigned=settings?.albumEvents?.[card.album];
    const possible=candidates.filter(row=>!matched.has(row.id)&&row.day===card.day&&row.title===normalize(card.title));
    const match=possible.find(row=>row.id===assigned)??possible[0];
    if(match)matched.set(match.id,card);
  }
  const extra=past.filter(event=>!matched.has(event.id));
  return {available,cards,matched,extra,count:available?cards.length+extra.length:0};
}

// Imported posts interleave text, blank lines and media. Give each uninterrupted
// stretch of text a stable target without changing the original component IDs.
function articleSources($,registry,doc,canvas){
  let index=0;
  for(const parent of $('.editor-ricos-p p').parent().not('li').toArray()){
    let group=[];
    function flush(){
      if(!group.length)return;
      const id='article-source-'+(++index);
      if(canvas||doc.changes[id]){
        const element=$('<div data-article-source>').attr('data-component',id);
        $(group[0]).before(element);
        element.append(group);
        registry.set(id,{id,element,tag:'div',articleSource:true});
      }
      group=[];
    }
    for(const node of $(parent).children()){
      const item=$(node);
      if(item.is('p,h2,h3,h4,ul,ol')||item.is('div[id^=viewer-]')&&!item.text().trim()&&item.find('br').length&&!item.find('img,video,figure').length)group.push(node);
      else flush();
    }
    flush();
  }
}

function insertSections($, registry, document, variants,options,page) {
  const {library}=options;
  const main = $('main').first();
  const css=[];
  let fragment, enhanced=false;
  for (const section of document.sections) {
    if(section.imported){
      const {source,component}=section.imported;
      const original=sourceSection(source,component);
      const result=cloneImported({$,source,component,...original,registry,section,mount:main});
      css.push(result.css);
      fragment=result;
      continue;
    }
    const element = $('<section class="site-user-section">').attr({ 'data-page-section': section.id, 'data-component': section.id });
    const title = $('<h2>').text(section.title);
    element.append(title);
    registry.set(section.id, { id: section.id, element, label: section.title, tag: 'section', parent: null, editableText: true, text: section.title, target: title });
    for (const block of section.blocks) {
      if(block.type==='image'&&!isAsset(block.src,'image',library))throw Error('Image is unavailable');
      if(block.type==='video'&&!isAsset(block.src,'video',library))throw Error('Video is unavailable');
      const custom=['gallery','popup','form','newsletter'].includes(block.type);
      if(custom)enhanced=true;
      const node = custom?$(blockMarkup(block,{route:page.path,contactKey:options.contactKey,preview:options.mode!=='production'||options.canvas,
        asset:value=>value,image:(src,alt,ratio)=>{
          if(!isAsset(src,'image',library))throw Error('Gallery image is unavailable.');
          return $(picture(src,alt,variants)).attr({'data-size-hint':'(max-width:600px) 96vw, 44vw',
            style:'aspect-ratio:'+ratio}).toString();
        }})):
        block.type==='list'?$(block.ordered?'<ol>':'<ul>').append(block.items.map(item=>$('<li>').text(item))):
        block.type==='video'? $('<video controls preload="metadata" playsinline>').attr({src:block.src,'aria-label':block.alt||'Video'}):
        block.type === 'image' ? $(picture(block.src, block.alt, variants)) :
        $('<' + { heading:'h3', paragraph:'p', link:'a', button:'a', divider:'hr', spacer:'div' }[block.type] + '>').text(block.text ?? '');
      if(block.href)node.attr('href',block.href);
      if(block.type==='button')node.addClass('button site-action');
      if(block.type==='spacer')node.attr({style:'height:24px','aria-hidden':'true'});
      node.attr('data-component', block.id).appendTo(element);
      registry.set(block.id, { ...block, label: block.text || block.alt || 'Image', parent: section.id, element: node,
        tag:node[0]?.name,editableText:['heading','paragraph','button','link'].includes(block.type) });
    }
    for (const group of section.groups ?? []) {
      const members=group.members.map(id=>registry.get(id).element);
      const wrapper=$('<div>').attr({'data-component':group.id,'data-layer-group':''});
      members[0].before(wrapper);
      for (const member of members) {
        registry.get(member.attr('data-component')).parent=group.id;
        wrapper.append(member);
      }
      registry.set(group.id,{id:group.id,element:wrapper,parent:section.id,tag:'div',label:'Group'});
    }
    main.append(element);
  }
  return {css:css.join('\n'),fragment,enhanced};
}

const variants = () => {
  try { return JSON.parse(readFileSync(new URL('../public/media/variants.json', import.meta.url), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return {}; }
};
export const variantsAtStart = variants();
const isAsset=(src,kind,library)=>library?library[kind==='video'?'isVideo':'isImage'](src):
  src?.startsWith('/media/')&&Object.hasOwn(media,src.slice(7))&&(kind==='video')===src.endsWith('.mp4');
const sizes = ['desktop', 'tablet', 'mobile'];
const panels = ['', '(max-width: 1023px)', '(max-width: 600px)'];
const cssName = name => name.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase());

function renderAppearance(styles, id, level, rules, expandText) {
  if (!styles) return;
  const properties = Object.entries(styles).flatMap(([name, value]) => {
    if(name==='expandText')return [];
    if (name === 'hidden') return value ? ['display:none !important'] : ['display:revert-layer !important'];
    if(name==='columns')return ['display:grid !important','grid-template-columns:repeat('+value+',minmax(0,1fr)) !important'];
    if(name==='fontFamily'&&value.startsWith('/uploads/'))return ['font-family:'+fontAlias(value)+',sans-serif !important'];
    if (name === 'width') return ['width:' + value + ' !important', 'max-width:100%'];
    return [cssName(name) + ':' + value + ' !important'];
  });
  if (!properties.length) return;
  const selector = '[data-component="' + id + '"]';
  const rule = selector+'{'+properties.join(';')+'}'+(expandText&&styles.width!==undefined?textWidthRules(selector,styles.width):'');
  rules.push(level === 0 ? rule : '@media ' + panels[level] + '{' + rule + '}');
}

function richMarkup(runs) {
  return runs.map(run=>{
    let markup=e(run.text).replaceAll('\n','<br>');
    for(const mark of new Set(run.marks)) {
      if(['strong','em','u','s'].includes(mark))markup='<'+mark+'>'+markup+'</'+mark+'>';
    }
    const href=address(run.href,'https://www.themoralcoalition.org');
    return href?'<a href="'+e(href)+'">'+markup+'</a>':markup;
  }).join('');
}

function applyChanges($,doc,registry,{strict,library,variants,canvas,canvasBase,article}) {
  const lookup = doc.order.length ? new Map($('main').first().children('[data-page-section]').toArray()
    .map(element => [$(element).attr('data-page-section'), element])) : null;
  const rules = [], fonts=new Set();
  let enhanced=false;
  const changes=Object.entries(doc.changes).flatMap(([id,change])=>{
    const item=registry.get(id);
    if(!item){
      if(strict)throw Error('Unknown component: '+id);
      return [];
    }
    return [{id,change,item}];
  });
  for (let level = 0; level < sizes.length; level++) {
    for (const {id,change,item} of changes) {
      const { element } = item;
      if (level === 0) {
        if (change.removed) element.remove();
        if(change.motion&&(change.motion.animation!=='none'||change.motion.hover!=='none')){
          const {animation,trigger,hover,duration,delay}=change.motion;
          enhanced=true;
          element.attr({'data-motion':animation,'data-motion-trigger':trigger,'data-hover-effect':hover,
            'data-duration':String(duration),'data-delay':String(delay),style:(element.attr('style')??'')+';--motion-duration:'+duration+'ms'});
        }
        const sectionHeading=item.tag==='section'&&item.target&&item.id.startsWith('new-');
        const prose=change.prose??(article&&sectionHeading?legacyHeadingLines(change):null);
        if(prose){
          if(!sectionHeading&&!item.articleSource&&!['paragraph','heading','list'].includes(item.type))throw Error('Choose article text to format.');
          const target=sectionHeading?item.target:element;
          target[0].name='div';
          target.addClass('article-prose').html(proseMarkup(prose,fonts));
        }else if (item.editableText) {
          if(change.richText&&item.tag!=='a')(item.target??element).html(richMarkup(change.richText));
          else if(change.text!==undefined){
            (item.target??element).text(change.text);
            if(item.tag==='p'&&change.text.includes('\n'))element.attr('data-multiline-text','');
          }
        }
        if (change.href !== undefined && item.tag === 'a') element.attr('href', change.href);
        if(change.src!==undefined&&['img','video'].includes(item.tag)){
          const kind=item.tag==='img'?'image':'video';
          if(!isAsset(change.src,kind,library))throw Error(kind==='image'?'Image is unavailable':'Video is unavailable');
          element.attr('src',change.src).removeAttr('srcset');
          if(change.crop){
            if(!isAsset(change.crop.source,'image',library))throw Error('The crop source is unavailable.');
            element.removeAttr('width height');
          }
        }
        if(change.alt!==undefined&&['img','video'].includes(item.tag))element.attr(item.tag==='img'?'alt':'aria-label',change.alt);
      }
      const appearance=change.styles?.[sizes[level]];
      if(!appearance)continue;
      const font=appearance.fontFamily;
      if(typeof font==='string'&&font.startsWith('/uploads/')&&fontPath.safeParse(font).success){
        fonts.add(font);
      }
      renderAppearance(appearance,id,level,rules,expandedTextAt(change.styles,sizes[level]));
    }
  }
  if (doc.sections.length || doc.order.length) $('main').first().addClass('site-flow');
  if (doc.order.length) {
    if (strict && doc.order.some(id => !lookup.has(id))) throw Error('Order contains a component outside the main page');
    const ids = sectionOrder(doc.order,[...lookup.keys()]);
    const main = $('main').first();
    for (const id of ids) {
      const element = lookup.get(id);
      if (element?.parent) main.append(element);
    }
  }
  $('img[src^="/media/"],img[src^="/uploads/"]').each((_, element) => {
    const node = $(element);
    const src = node.attr('src');
    const props = pictureAttributes(src, variants, {
      lazy: node.attr('loading') === 'eager' ? false : !node.closest('main > section:first-child,header').length,
      sizes: node.attr('data-size-hint') ?? (node.closest('header').length ? '220px' : node.closest('footer').length ? '320px' : '(max-width: 1023px) 96vw, 75vw')
    });
    if (props) {
      if (props.srcset) node.attr({ srcset: props.srcset, sizes: props.sizes });
      if (props.width && !node.attr('width')) node.attr({ width: props.width, height: props.height });
      if (!node.attr('alt')) node.attr('alt', '');
      node.attr('loading', props.loading);
    }
  });
  for(const path of fonts)if(!library?.isFont(path))throw Error('The selected font is unavailable.');
  const base=canvas?canvasBase||'/_manage/assets':'';
  return {css:[...fonts].map(path=>fontFace(path,base)).join('')+rules.join('\n'),enhanced};
}

function sourceSection(source, component) {
  if(!sources.has(source))throw Error('Imported section source was not found.');
  const $=load(sources.get(source));
  const registry=identify($);
  const node=registry.get(component)?.element;
  if (!node?.is('main > section')) throw Error('Choose an imported top-level section.');
  for(const motion of interactionPresentation[source]??[]){
    $(motion.selector).attr('data-wix-motion',[motion.type,motion.trigger,motion.duration,motion.delay,motion.threshold,motion.direction??''].join(','));
  }
  return {sourceRoot:node,sourceRegistry:registry};
}

export function importPreview(page, source, component, options) {
  const {sourceRoot}=sourceSection(source,component);
  const count=sourceRoot.find('[data-component]').length+1;
  const id='new-00000000-0000-4000-8000-000000000000';
  const section={id,title:'Imported section',blocks:[],imported:{source,component,count}};
  return buildPage(page,{...options,canvas:true,fragment:true,document:{...emptyDocument(),sections:[section]}});
}

export function buildPage(page, options = {}) {
  const document = options.document ?? emptyDocument();
  const variants=options.library?{...variantsAtStart,...options.library.variants()}:variantsAtStart;
  if(page.article?.cover&&!isAsset(page.article.cover,'image',options.library))throw Error('Cover image is unavailable');
  const $ = load(sources.get(page.key??'home'));
  $('footer').remove();
  $('main').first().after(sharedFooter);
  if(options.eventDetail){
    $('main').first().html(options.eventDetail.content);
  }
  if(!page.key)insertGenericPage($,page);
  else $('main [data-page-name]').text(page.heading);
  if(page.categoryLabel)$('.category-header h1').text(page.categoryLabel);
  updateArticle($,page);
  $('a[href="/home"]').attr('href', '/');
  $('img[data-hook="post-metadata-avatar"]:not([src])').attr({ src: siteIcon, 'data-size-hint': '40px' });
  const registry = identify($);
  if(page.article&&page.key)articleSources($,registry,document,options.canvas);
  const imports=insertSections($,registry,document,variants,options,page);
  const {css:styles,enhanced:effects}=applyChanges($,document,registry,{...options,variants,article:Boolean(page.article)});
  if(options.canvas&&page.key)$('main').first().attr('data-import-source',page.key);
  if (options.strict) return;
  if (!options.canvas) for (const motion of interactionPresentation[page.key] ?? []) {
    $(motion.selector).attr('data-wix-motion', [motion.type,motion.trigger,motion.duration,motion.delay,motion.threshold,motion.direction??''].join(','));
  }
  const authoredImages = imagePresentation[page.key] ?? {};
  $('.migrated-image-element[id]').each((_, element) => {
    const authored=element.attribs['data-import-original-id'];
    const copy=authored&&$(element).closest('[data-import-instance]');
    const entries=copy?.length?imagePresentation[copy.attr('data-import-source')]:authoredImages;
    const source=entries?.[authored??element.attribs.id];
    const img = $(element).find('img').first();
    if (!source || img.attr('src') !== source.photo) return;
    if (source.fit) img.attr('data-wix-fit', source.fit);
    if (source.fit === 'none') img.removeAttr('srcset sizes');
    if (source.crop) {
      img.attr('src', source.crop).removeAttr('srcset sizes');
      if(source.responsive){
        const name=source.crop.split('/').at(-1);
        img.attr(pictureAttributes(source.crop,{[name]:source.responsive},{lazy:img.attr('loading')!=='eager',sizes:'100vw'}));
      }
    }
  });
  const donationHref=$('header a[id$="_r_comp-mu4obubs"]').first().attr('href');
  const donations=donationLinks(page.id==='/donate'?document:options.catalogue?.documentFor('/donate'),options.siteSettings);
  if(page.id==='/donate'&&donations.gofundme)$('main [data-provider="gofundme"]').attr('href',donations.gofundme);
  const editing=options.canvas&&!options.interactive;
  const eventsDocument=page.id==='/events'&&!options.eventDetail?document:options.catalogue?.documentFor('/events');
  const recaps=options.recaps??(options.eventDetail||page.id==='/events'||$('[data-site-slot="recap-count"]').length
    ?recapIndex(options.past,eventsDocument,options.siteSettings):null);
  if(options.eventDetail){
    const album=recaps.matched.get(options.eventDetail.id)?.album;
    if(album)$('[data-recap-id]').attr('data-album',album);
  }
  if(recaps&&!editing){
    $('.home-impact a[href^="/events#comp-mx25f23z__"]').each((_,link)=>{
      if(!recaps.cards.some(card=>link.attribs.href==='/events#'+card.id))$(link).remove();
    });
  }
  const recapCount=recaps?.count??0;
  $('[data-site-slot]').each((_, element) => {
    const node = $(element);
    node.html(renderSlot(node.attr('data-site-slot'), { ...options, cms: seed.cms, variants, donations, recapCount, upcoming: options.upcoming ?? [] }));
    if(!editing&&node.is('[data-site-slot="recap-count"]')&&!recaps.available)node.remove();
    if(node.is('[data-site-slot="next-event"]')&&!options.next&&(!options.canvas||options.interactive))node.closest('.home-event').remove();
    if(options.siteSettings?.featuredVideos&&node.is('[data-site-slot="promo"],[data-site-slot="videos"]'))node.attr('data-shared-copy','');
    if (node.attr('data-site-slot') === 'contact') node.attr('data-contact', options.mode ?? 'preview');
  });
  $('[data-import-instance]').each((_,element)=>{
    const root=$(element);
    for(const slot of root.find('[data-site-slot]'))namespaceAnchors($,$(slot),root.attr('data-import-instance'),true);
  });
  if (page.id === '/events'&&!options.eventDetail) {
    const list=$('#comp-mx25f23y ul').first();
    if(!editing)list.children('li').each((_,node)=>{
      const id=$(node).find('[data-start-date]').attr('id');
      if(!recaps.cards.some(card=>card.id===id))$(node).remove();
    });
    for(const [id,card] of recaps.matched){
      const box=$('#'+card.id).attr('data-recap-id',id);
      const heading=box.find('h3').first();
      if(!heading.find('a').length)heading.wrapInner($('<a>').attr('href','/events/'+id));
    }
    list.prepend(eventCards(recaps.extra,true,{...widgetCopyDefaults.events,...options.siteSettings?.widgetCopy?.events}));
  }
  if($('main [data-album],main [data-recap-id]').length){
    linkRecaps($,options.siteSettings?.albums??eventAlbums(seed.cms.TmcEventPhotos),options.siteSettings,galleryPath(options.catalogue));
  }
  if (page.id === '/events' && !options.fragment) {
    $('#comp-mx25f23y img').each((_, node) => {
      const img = $(node), w = Number(img.attr('width')), h = Number(img.attr('height'));
      if (w > 0 && h > 0) img.attr('data-event-fit', w / h < 0.92 ? 'contain' : 'cover');
    });
    const hero = $('#comp-mulqnkql2 .comp-mulqnkql2-container').first();
    if (hero.length && !hero.find('.tmc-jump-nav').length) {
      const links = [
        ['#comp-mukkyv65', $('#comp-mukl2exs h2').first().text().trim() || 'Upcoming Events'],
        ['#comp-mukkyv651', $('#comp-mukl2lff h2').first().text().trim() || 'Past Events'],
        ['#comp-mulqp63p', $('#comp-mulqp63t5 h2').first().text().trim() || 'General Contact'],
        ['#comp-mulqs49p', $('#comp-mulqsmax h2').first().text().trim() || 'Common Questions']
      ];
      hero.append('<nav class="tmc-jump-nav" aria-label="Page sections"><label class="visually-hidden" for="events-section-jump">Jump to a section</label><select id="events-section-jump" data-section-jump><option value="">Jump to a section…</option>' +
        links.map(([href, label]) => '<option value="' + e(href.slice(1)) + '">' + e(label) + '</option>').join('') + '</select></nav>');
    }
  }
  if (page.id === '/media' && !options.fragment) {
    const videosContainer = $('#comp-mulqwifc .comp-mulqwifc-container').first();
    if (videosContainer.length && !videosContainer.find('.tmc-jump-nav').length) {
      videosContainer.find('#comp-mulqxy9w').after(
        '<nav class="tmc-jump-nav" aria-label="Page sections">' +
        '<a href="#comp-mulqwief">' + e($('#comp-mulqxy9w h1').first().text().trim() || 'Featured Videos') + '</a>' +
        '<a href="#comp-mulqwief1">' + e($('#comp-mulqy0u8 h2').first().text().trim() || 'Event Galleries') + '</a></nav>'
      );
    }
    const galleriesContainer = $('#comp-mulqwifn .comp-mulqwifn-container').first();
    const browseBtn = galleriesContainer.find('#comp-mwwefndg').closest('.wix-presets-wrapper');
    if (galleriesContainer.length && browseBtn.length && !galleriesContainer.find('.media-albums-preview').length) {
      const albums = options.siteSettings?.albums ?? eventAlbums(seed.cms.TmcEventPhotos);
      const photoIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>';
      const cards = albums.filter(photos => photos?.length).map(photos => {
        const first = photos[0];
        const info = variants[first.photo?.split('/').at(-1)];
        const fit = info?.height > info?.width * 1.05 ? 'contain' : 'cover';
        const img = $(picture(first.photo, first.altText || first.gallery, variants, { lazy: false, sizes: '(max-width: 560px) 92vw, (max-width: 900px) 46vw, 30vw' })).attr('data-media-fit', fit);
        return '<a class="media-album-preview-card" href="/event-galleries">' +
          '<div class="media-album-preview-frame">' + $.html(img) +
          '<span class="media-album-preview-count" aria-label="' + e(photos.length + (photos.length === 1 ? ' photo' : ' photos')) + '">' + photoIcon + photos.length + '</span></div>' +
          '<h3 class="media-album-preview-title">' + e(first.gallery) + '</h3></a>';
      }).join('');
      if (cards) browseBtn.before('<div class="media-albums-preview">' + cards + '</div>');
    }
  }
  updateNavigation($,options.catalogue,options.siteSettings,page.path);
  $('.tmc-mobile-menu').each((_, element) => {
    const menu = $(element);
    const links = menu.find('nav');
    links.find('a').each((_, link) => {
      if (link.attribs.href === page.path) $(link).attr('aria-current', 'page');
    });
    menu.html('<summary class="tmc-menu-toggle" aria-label="Menu"><span aria-hidden="true"></span></summary>' + $.html(links));
  });
  const {css:customDesign,enhanced:globalLayout}=applySiteSettings($,options.siteSettings,variants,{
    path:page.path,donationHref,portal:options.portal||'https://portal.themoralcoalition.org/',contactKey:options.contactKey,preview:options.mode!=='production'||options.canvas,
    assetBase:options.canvas?options.canvasBase||'/_manage/assets':''
  });
  updateBlog($,page,options.catalogue,variants,blogCard,options.canvas&&!options.interactive);
  if(page.article&&!page.custom&&!options.canvas){
    const meta=$('main [data-hook="post-metadata"]').first();
    if(meta.length&&!meta.find('.article-back-link').length){
      meta.prepend('<a class="article-back-link" href="/blog"><span aria-hidden="true">&larr;</span> All Posts</a>');
    }
  }
  if(page.article&&page.indexable&&document.seo.indexable!==false){
    const actions=sharing(page.canonical,page.heading,options.siteSettings);
    const original=$('main [aria-label="Social Share"]').first();
    if(original.length&&document.sections.length)original.remove();
    if(original.length&&!document.sections.length)original.replaceWith(actions);
    else $('main').first().append(actions);
  }
  $('main video[data-hook="cover-media-first-frame"],main video[data-hook="react-player-file"]').each((_, element) => {
    const video = $(element);
    if(video.attr('data-hook')==='cover-media-first-frame'){
      video.closest('.cover-media').attr({'data-media-kind':'video','data-media-fit':'contain'});
    }
    const src = video.attr('src') ?? video.find('source').first().attr('src');
    const id = src?.match(/^\/media\/([a-z0-9_]+)-\d+p\.mp4$/i)?.[1];
    if (!spotlightVideoPosters.has(id)) return;
    video.attr('poster', '/posters/' + id + '.webp');
    if (video.attr('data-hook') === 'react-player-file') {
      video.attr('preload',video.is('[autoplay]')?'metadata':'none');
    } else {
      const button = video.siblings('[data-hook="cover-media-play"]');
      if(!button.length)return;
      const link=$('<a>').attr({
        class: button.attr('class'), href: src, 'aria-label': 'Play video', 'data-cover-video': 'true',
        'data-hook': 'cover-media-play'
      }).append(button.contents());
      button.replaceWith(link);
      // Related-post and listing cards need a poster, not an embedded player until activation.
      // Keep the original video element in the editing canvas so video controls remain editable.
      if(!options.canvas || options.interactive){
        const sources=video.attr('src')?[src]:video.find('source[src]').map((_,node)=>$(node).attr('src')).get();
        link.attr('data-video-sources',JSON.stringify(sources.map(path=>path.split('/').at(-1))));
        const poster=$('<img>').attr({...video.attr(),src:video.attr('poster'),alt:''});
        for(const attr of ['poster','preload','muted','playsinline','tabindex','autoplay','loop','controls'])poster.removeAttr(attr);
        video.replaceWith(poster);
      }
    }
  });
  if(document.canvasCopy&&Object.keys(document.canvasCopy).length){
    const root=$('#main_MF')[0];
    if(root)for(const entry of canvasCopyEntries(root,{
      children:node=>node.children??[],tag:node=>node.name,
      attr:(node,name)=>node.attribs?.[name],text:node=>node.type==='text',
      read:node=>node.data,write:(node,value)=>{node.data=value;},
      setAttr:(node,name,value)=>{node.attribs[name]=value;}
    },null,document.canvasCopy))entry.write(document.canvasCopy[entry.key]);
  }
  if(!editing){
    updateResourceLinks($,options.catalogue);
    if(page.id==='/donate'&&!$('#ways-to-give').length)$('a[href="/donate#ways-to-give"]').remove();
    if(page.article){
      const all=$('main button#comp-mwz8uuor');
      if(all.length){
        all[0].name='a';
        all.removeAttr('type').attr('href','/blog');
      }
    }
  }
  // Apply saved canvas text before adding public title links, which change the text node paths.
  if(!options.canvas||options.interactive)$('main .post-preview').each((_,node)=>{
    const title=$(node).find('h2').first(),action=$(node).find('a[data-testid="buttonContent"]').first();
    const href=action.attr('href');
    if(href&&!title.find('a').length)title.wrapInner($('<a>').attr('href',href));
    action.attr('aria-label',action.text().trim()+' — '+title.text().trim());
  });
  const metadata = { ...page.meta };
  if(page.article&&page.managed){
    if(page.article.summary!==page.originalArticle?.summary)
      metadata['og:description']=metadata.description=page.article.summary;
    if(page.article.cover!==page.originalArticle?.cover){
      if(page.article.cover)metadata['og:image']='https://www.themoralcoalition.org'+page.article.cover;
      else delete metadata['og:image'];
    }
  }
  if(page.article){
    metadata['og:title']??=page.title;
    metadata['og:description']??=metadata.description||page.article.summary;
    metadata['og:image']??='https://www.themoralcoalition.org'+(page.article.cover||siteIcon);
    metadata['og:url']=page.canonical;
    metadata['og:type']='article';
  }
  const footerSocialUrls=$('footer nav[aria-label="Social Bar"] a[href],footer nav[aria-label="Social links"] a[href]').map((_,node)=>$(node).attr('href')).get();
  const questions=page.id==='/faq'&&!options.canvas ? faqQuestions($) : [];
  const schema=structuredData(page,{...options,questions,footerSocialUrls,articleHeadline:$('main h1').first().text().trim()});
  // Authored video metadata must describe an actual video, not a removed player or a related-post card.
  if(schema.some(block=>block['@type']==='VideoObject')){
    const sources=new Set($('main video:not([data-hook="cover-media-first-frame"])[src],main video:not([data-hook="cover-media-first-frame"]):not([src]) source[src]')
      .map((_,node)=>URL.parse($(node).attr('src'),page.canonical)?.href).get());
    for(let index=schema.length-1;index>=0;index--){
      const block=schema[index];
      if(block['@type']==='VideoObject'&&!sources.has(block.contentUrl))schema.splice(index,1);
    }
  }
  if(page.article){
    const article=schema.find(block=>['Article','BlogPosting','NewsArticle'].includes(block['@type']));
    metadata['article:author']=page.article.author;
    metadata['article:published_time']=article.datePublished;
    if(article.dateModified)metadata['article:modified_time']=article.dateModified;
    else delete metadata['article:modified_time'];
  }
  if(metadata['og:url'])metadata['og:url']=page.canonical;
  if (document.seo.description !== undefined) metadata['og:description']=metadata.description=document.seo.description;
  if(page.managed&&page.heading!==page.defaultHeading)metadata['og:title']=page.heading;
  if (document.seo.title) metadata['og:title'] = document.seo.title;
  if(page.indexable){
    metadata['og:title']??=page.title;
    metadata['og:url']??=page.canonical;
    metadata['og:type']??='website';
    if(metadata.description!==undefined)metadata['og:description']??=metadata.description;
  }
  const socialImage=metadata['og:image']?.match(/^https:\/\/www\.themoralcoalition\.org\/(?:media|uploads)\/([^/]+)$/)?.[1];
  const dimensions=socialImage&&variants[socialImage];
  if(dimensions){metadata['og:image:width']=dimensions.width;metadata['og:image:height']=dimensions.height;}
  else {delete metadata['og:image:width'];delete metadata['og:image:height'];}
  if(metadata['og:title']){
    metadata['og:site_name']??='The Moral Coalition';
    metadata['twitter:card']=metadata['og:image']?'summary_large_image':'summary';
    metadata['twitter:title']=metadata['og:title'];
    if(metadata['og:description']!==undefined)metadata['twitter:description']=metadata['og:description'];
    else delete metadata['twitter:description'];
    if(metadata['og:image'])metadata['twitter:image']=metadata['og:image'];
    else delete metadata['twitter:image'];
  }
  if (options.noindex || document.seo.indexable === false || !page.indexable) metadata.robots = 'noindex, nofollow';
  else if(!metadata.robots)metadata.robots='max-image-preview:large';
  const title = document.seo.title || page.title;
  const canvasBase = options.canvas ? options.canvasBase ?? '' : '';
  if (canvasBase) {
    $('img[src^="/crops/"],img[src^="/posters/"],img[src^="/apply/"]').each((_, element) => {
      $(element).attr('src', canvasBase + element.attribs.src);
    });
    $('video[poster^="/posters/"]').each((_, element) => {
      $(element).attr('poster', canvasBase + element.attribs.poster);
    });
    for (const node of $('img[src^="/media/"],video[src^="/media/"],video[poster^="/media/"],source[src^="/media/"],a[href^="/media/"]:not([download])')) {
      for (const attr of ['src', 'poster', 'href']) {
        const element = $(node);
        if (element.attr(attr)?.startsWith('/media/')) element.attr(attr, canvasBase + element.attr(attr));
      }
    }
    for (const node of $('[srcset]')) {
      const element = $(node);
      element.attr('srcset', element.attr('srcset').replace(/\/(media|crops)\//g,(_,folder)=>canvasBase+'/'+folder+'/'));
    }
  }
  if(options.canvas){
    const uploadBase=canvasBase||'/_manage/assets';
    $('[src^="/uploads/"],[poster^="/uploads/"],[href^="/uploads/"]').each((_,node)=>{
      const element=$(node);
      for(const attr of ['src','poster','href'])
        if(element.attr(attr)?.startsWith('/uploads/'))element.attr(attr,uploadBase+element.attr(attr));
    });
    $('[srcset]').each((_,node)=>$(node).attr('srcset',$(node).attr('srcset').replaceAll('/uploads/',uploadBase+'/uploads/')));
  }
  if(options.fragment)return {html:imports.fragment.root.toString(),css:imports.css,keys:imports.fragment.keys};
  const analytics=options.analytics&&!options.canvas;
  const copy={...widgetCopyDefaults.measurement,...options.siteSettings?.widgetCopy?.measurement};
  const label=key=>e(copy[key]);
  const statusAttrs=['blocked','allowed','analyticsOnly','off','unavailable','saveError'].map(key=>' data-copy-'+key.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())+'="'+label(key)+'"').join('');
  const controls=['allow','analytics','decline'].map(key=>'<button type="button" data-choice="'+key+'">'+label(key)+'</button>').join(' ');
  const prompt=analytics&&page.id!=='/privacy-policy'?
    '<aside hidden data-ga-consent data-ga-prompt'+statusAttrs+' aria-label="'+label('heading')+'"><p>'+label('prompt')+' <a href="/privacy-policy#analytics-privacy">'+label('privacyLink')+'</a></p>'+controls+'<p role="status" aria-live="polite"></p></aside>':'';
  if(analytics&&page.id==='/privacy-policy')$('main').append(
    '<section id="analytics-privacy" class="site-user-section" data-ga-consent'+statusAttrs+'><h2>'+label('heading')+'</h2>'+['intro','consent','exclusions'].map(key=>'<p>'+label(key)+'</p>').join('')+
    '<p>'+label('preferences')+'<a href="https://db-ip.com/db/lite.php">IP Geolocation by DB-IP</a>.</p>'+controls+'<p role="status" aria-live="polite">'+label('initial')+'</p></section>');
  const hero=$('main img[src="'+homeHero+'"]').filter((_,node)=>!$(node).is('[hidden]')).first();
  if(page.id==='/')hero.attr('data-home-hero','true');
  const heroHints=page.id==='/'&&!options.canvas&&hero.length;
  const srcset=hero.attr('srcset');
  if(heroHints)hero.attr({'fetchpriority':'high',loading:'eager'});
  const preload=heroHints?'<link rel="preload" as="image" fetchpriority="high"'+
    (srcset?' imagesrcset="'+e(srcset)+'" imagesizes="'+e(hero.attr('sizes'))+'"':' href="'+homeHero+'"')+'>'+
    '<link rel="preload" as="font" type="font/woff2" href="/fonts/gloock.woff2" crossorigin>':'';
  const enhanced=imports.enhanced||effects||$('footer [data-newsletter-form]').length||options.canvas;
  const script = options.canvas && !options.interactive ? '' :
    ($('form[data-application]').length && !options.canvas ? '<script src="/apply/phone.js" defer></script>' : '') +
    '<script src="' + versioned('/site.js',canvasBase) + '" defer></script>' +
    (enhanced?'<script src="'+versioned('/blocks.js',canvasBase)+'" defer></script>':'');
  const style=styles||customDesign||imports.css?'<style>'+imports.css+'\n'+styles+'\n'+customDesign+'</style>':'';
  const blockStyles=enhanced||globalLayout?'<link rel="stylesheet" href="'+versioned('/blocks.css',canvasBase)+'">':'';
  // Cloudflare's email obfuscation turns mailto links into /cdn-cgi/l/email-protection
  // URLs that return 404 to crawlers and visitors without JavaScript. Keep the
  // organization's intentionally public contact mailbox functional at the edge.
  if(!options.canvas)$('a[href^="mailto:"]').each((_,element)=>{
    const link=$(element);
    if(!/^mailto:themoralcoalition@gmail\.com(?:\?|$)/i.test(link.attr('href')))return;
    link.before('<!--email_off-->').after('<!--/email_off-->');
  });
  const frameFix = '<div id="SITE_CONTAINER">'  + $('#main_MF').prop('outerHTML') + '</div>';
  const head = Object.entries(metadata).map(([name, value]) =>
    '<meta ' + (/^(og|article):/.test(name) ? 'property' : 'name') + '="' + e(name) + '" content="' + e(value) + '">').join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    preload + '<title>' + e(title) + '</title><link rel="canonical" href="' + e(page.canonical) + '">' + (questions.length && !options.noindex && page.indexable && document.seo.indexable!==false ? '<link rel="alternate" type="text/plain" href="'+e(new URL('/faq.txt',page.canonical).href)+'" title="Frequently asked questions (plain text)">' : '') + head + (options.canvas?'':'<link rel="icon" type="image/png" href="'+siteIcon+'"><link rel="alternate" type="application/rss+xml" title="The Moral Coalition" href="/rss.xml">') +
    '<link rel="stylesheet" href="' + versioned('/layout/'+(layoutKeys.get(page.key??'home')??page.key??'home')+'.css',canvasBase) + '"><link rel="stylesheet" href="' + versioned('/site.css',canvasBase) + '"><link rel="stylesheet" href="'+versioned(canvasBase?'/layout/footer.css':'/footer.css',canvasBase)+'">' + '<link rel="stylesheet" href="'+versioned(canvasBase?'/layout/redesign.css':'/redesign.css',canvasBase)+'">' + blockStyles + style +
    (options.canvas || !schema.length ? '' : schema.map(block => '<script type="application/ld+json">' + json(block) + '</script>').join('')) +
    '</head><body class="responsive"' + (options.canvas ? ' data-canvas="true" data-design-version="'+(options.designVersion??0)+'"' : '') + '><a class="site-skip" href="#' + e($('main').first().attr('id')) + '">Skip to content</a>' +
    prompt + frameFix + script + (analytics?'<script src="'+versioned('/analytics.js')+'" data-ga-path="'+e(analyticsPath(page))+'" data-campaigns="'+
      e((options.campaigns??[]).join(','))+'" defer></script>':'') + '</body></html>';
}
