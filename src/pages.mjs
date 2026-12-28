import { randomUUID } from 'node:crypto';
import { z } from 'zod';

const origin = 'https://www.themoralcoalition.org';
const articleRoot = '/blog/post/';
const essential = new Set(['/','/faq','/apply','/blog','/events','/donate','/transparency','/our-team/anthony-bongiovanni','/privacy-policy','/terms-conditions','/error404']);
const reservedRoute = /^\/(?:_|api(?:\/|$)|analytics(?:\/|$)|submit(?:\/|$)|search(?:\/|$)|events\/[0-9]+(?:\/|$)|media\/|assets(?:\/|$)|uploads(?:\/|$)|layout(?:\/|$)|fonts(?:\/|$)|health(?:\/|$)|error404(?:\/|$)|robots(?:\/|$)|sitemap(?:\/|$))/i;
const address = z.string().max(180).regex(/^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/);
const mediaPath = /^\/(?:media|uploads)\/[a-z0-9_~.-]+\.(?:png|avif|gif|jpe?g|svg|webp)$/i;
const text = z.string().trim().min(1).max(180);
const articleFields = z.strictObject({
  author: text,
  date: z.iso.date(),
  summary: z.string().trim().max(450),
  cover: z.union([z.literal(''),z.string().regex(mediaPath)]),
  categories: z.array(z.string().max(110)).max(3).refine(values=>new Set(values).size===values.length),
  tags: z.array(z.string().trim().min(1).max(45)).max(12)
});
export const pageSettingsSchema = z.strictObject({
  title: text,
  slug: address,
  visibility: z.enum(['public','unlisted','offline','trash']),
  navigation: z.boolean(),
  navOrder: z.number().int().min(0).max(999),
  article: articleFields.optional()
});

const defaultNav = ['/','/our-mission','/our-team','/10-moral-points','/events','/media','/blog'];
const retiredRoutes = new Set(['/home']);
const invalid = message => Object.assign(Error(message),{status:400});
const conflict = message => Object.assign(Error(message),{status:409});
export const newPageId = () => 'new-page-' + randomUUID();
export const livePage = page => ['public','unlisted'].includes(page.visibility);

// Preserve bounded, known attribution parameters on internal canonical redirects.
// Do not forward arbitrary query data or send attribution to an external site.
export function redirectLocation(destination,originalUrl,campaigns=[]){
  if(!destination.startsWith('/')||destination.startsWith('//'))return destination;
  const query=originalUrl.indexOf('?');
  if(query<0||originalUrl.length-query>4096)return destination;
  const input=new URLSearchParams(originalUrl.slice(query+1));
  const output=new URLSearchParams();
  const campaignValues={
    utm_source:new Set(['google','bing','duckduckgo','yahoo','youtube','facebook','instagram','linkedin','tiktok','x','newsletter','tmc','wix','resend']),
    utm_medium:new Set(['email','organic','social','referral','cpc','paid_social','qr','print']),
    utm_campaign:new Set(campaigns)
  };
  for(const name of new Set(input.keys())){
    const values=input.getAll(name);
    if(values.length!==1)continue;
    const [value]=values;
    const valid=Object.hasOwn(campaignValues,name)?campaignValues[name].has(value):
      ['gclid','gbraid','wbraid','dclid'].includes(name)?/^[a-zA-Z0-9._~-]{1,512}$/.test(value):
      ['gad_source','gad_campaignid'].includes(name)?/^\d{1,20}$/.test(value):
      name==='gclsrc'?/^[a-z.]{1,16}$/.test(value):
      name==='ref'&&destination==='/apply'&&/^[2-9A-HJ-NP-Z]{8}$/i.test(value);
    if(valid)output.set(name,value);
  }
  return output.size?destination+'?'+output:destination;
}

function articleDefaults(seed,page) {
  if (!page.path.startsWith(articleRoot)) return undefined;
  const post=seed.posts.find(item=>articleRoot+item.slug===page.path);
  if(!post) return undefined;
  return {
    author:'The Moral Coalition',
    date:(post.firstPublishedDate??post.lastPublishedDate??'1970-01-01').slice(0,10),
    summary:(post.excerpt??'').slice(0,450),
    cover:post.cover??'',
    categories:seed.categories.filter(item=>(post.categoryIds??[]).includes(item.id)).map(item=>item.slug),
    tags:[]
  };
}

export function pageRecord(seed,id,document) {
  const base=Object.hasOwn(seed.pages,id)?seed.pages[id]:undefined;
  const page=document?.page;
  if(!base&&!page)return null;
  const originalArticle=articleDefaults(seed,base??{path:''});
  const article=page?.article??(originalArticle&&{
    ...originalArticle,categories:[...originalArticle.categories],tags:[...originalArticle.tags]
  });
  const original=base?.heading??base?.title.split(' | The Moral Coalition')[0];
  const title=page?.title??original;
  const slug=page?.slug??base.path;
  const category=id.startsWith('/blog/category/')&&seed.categories.find(item=>id==='/blog/category/'+item.slug);
  return {
    id, path:slug, key:base?.key??document?.template??null, heading:title, defaultHeading:original,
    title:page && (!base||page.title!==original)?page.title+' | The Moral Coalition':base?.title??title,
    categoryLabel:category?(title===original?category.label:title):undefined,
    managed: Boolean(page),
    visibility:page?.visibility??(base.indexable?'public':'unlisted'),
    navigation:page?.navigation??defaultNav.includes(id),
    navOrder:page?.navOrder??(defaultNav.includes(id)?defaultNav.indexOf(id):100),
    article, originalArticle,
    canonical:origin+slug,
    indexable:(page?.visibility??'public')==='public'&&(base?.indexable??true),
    lastmod:document?.publishedDate??base?.schema?.find(block=>block.dateModified)?.dateModified??base?.lastmod??'',
    meta:base?.meta??{},
    schema:base?.schema??[],
    protected:essential.has(id)||id.startsWith('/blog/category/'),
    custom:!base
  };
}

// Derive listing text without writing it into the article's optional introduction.
function bodyExcerpt({sections=[],order=[],changes={}}){
  const hidden=id=>changes[id]?.removed||Object.values(changes[id]?.styles??{}).some(style=>style.hidden);
  const byId=new Map(sections.map(section=>[section.id,section]));
  const parts=[];
  for(const id of new Set([...order,...byId.keys()])){
    const section=byId.get(id);
    if(!section||hidden(id))continue;
    const excluded=new Set();
    for(const group of [...section.groups??[]].reverse()){
      if(hidden(group.id)||excluded.has(group.id))for(const member of group.members)excluded.add(member);
    }
    for(const block of [section,...section.blocks]){
      if(excluded.has(block.id)||hidden(block.id))continue;
      const patch=changes[block.id]??{};
      const runsText=runs=>runs.map(run=>run.text).join('');
      const text=patch.prose?patch.prose.map(line=>runsText(line.runs)).join(' '):
        patch.richText?runsText(patch.richText):patch.text??block.text??block.items?.join(' ')??'';
      if(!patch.prose&&block.type!=='paragraph'&&block.type!=='list'&&(block!==section||text.length<=220))continue;
      const clean=text.replace(/\s+/g,' ').trim();
      if(clean)parts.push(clean);
      const excerpt=parts.join(' ');
      if(excerpt.length>320)return excerpt.slice(0,320).replace(/\s+\S*$/,'')+'…';
    }
  }
  return parts.join(' ');
}

export function pageCatalogue(seed,documents) {
  const ids=new Set([...Object.keys(seed.pages),...Object.keys(documents).filter(id=>documents[id]?.page)]);
  const byId=new Map(), paths=new Map(), aliases=new Map(seed.redirects);
  for(const id of ids){
    const record=pageRecord(seed,id,documents[id]);
    if(record.article&&!record.article.summary&&documents[id])record.excerpt=bodyExcerpt(documents[id]);
    byId.set(id,record);
    if(livePage(record))paths.set(record.path,record);
    for(const alias of documents[id]?.aliases??[])aliases.set(alias,record.path);
  }
  for(const route of retiredRoutes)aliases.set(route,'/');
  return {byId,paths,aliases,documentFor:id=>documents[id]};
}

export function reservePage(seed,documents,id,record) {
  const old=Object.hasOwn(seed.pages,id)?seed.pages[id]:undefined;
  if(record.protected && (record.path!==id || !livePage(record))) throw invalid('This page must stay live at its current address.');
  if(!old && record.path==='/')throw invalid('The homepage is reserved.');
  if(record.path!==id && reservedRoute.test(record.path))throw invalid('Choose a public page address.');
  if(record.path.startsWith('/blog/') && !id.startsWith('/blog/category/') &&
    !(record.path.startsWith(articleRoot) && record.article && !record.path.slice(articleRoot.length).includes('/'))){
    throw invalid('Article URLs belong under /blog/post/.');
  }
  if(record.article && !record.path.startsWith(articleRoot))throw invalid('Article URLs belong under /blog/post/.');
  if(record.article?.categories.some(category=>!seed.categories.some(item=>item.slug===category)))throw invalid('Choose an existing blog category.');
  const current=pageCatalogue(seed,documents);
  if([...current.byId.values()].some(item=>item.id!==id&&item.path===record.path)) throw conflict('A page already uses that address.');
  if((current.aliases.has(record.path) || current.aliases.has(record.path+'/')) && !(documents[id]?.aliases??[]).includes(record.path)) {
    throw conflict('A redirect already uses that address.');
  }
}

export function descriptor(page) {
  return {
    title:page.heading, slug:page.path, visibility:page.visibility, navigation:page.navigation, navOrder:page.navOrder,
    protected:page.protected, ...(page.article?{article:page.article}:{})
  };
}

export function commitPage(seed,id,draft,documents) {
  const record=pageRecord(seed,id,draft);
  reservePage(seed,documents,id,record);
  const old=pageRecord(seed,id,documents[id]);
  const aliases=(documents[id]?.aliases??[]).filter(path=>path!==record.path);
  if(old && old.path!==record.path && !aliases.includes(old.path))aliases.push(old.path);
  return {...draft,aliases,publishedDate:new Date().toISOString().slice(0,10)};
}
