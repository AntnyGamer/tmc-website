import assert from 'node:assert/strict';
import {test} from 'node:test';
import {structuredData} from '../src/seo.mjs';

test('published article edits replace stale structured data without mutating the source',()=>{
  const page={path:'/blog/post/new',canonical:'https://www.themoralcoalition.org/blog/post/new',heading:'Updated',lastmod:'2026-12-08',managed:true,article:{author:'The Moral Coalition',date:'2026-11-01',summary:'New summary',cover:'/media/new.webp'},schema:[{'@type':'BlogPosting',headline:'Old',url:'https://example.org/old'}]};
  const article=structuredData(page).find(block=>block['@type']==='BlogPosting');
  assert.equal(article.headline,page.heading);
  assert.equal(article.url,page.canonical);
  assert.equal(article.dateModified,page.lastmod);
  assert.equal(article.author['@type'],'Organization');
  assert.equal(article.image,'https://www.themoralcoalition.org/media/new.webp');
  assert.equal(page.schema[0].headline,'Old');
});
test('event metadata follows the public upcoming feed and excludes events without a location',()=>{
  const event={title:'Book drive',start:'2026-12-19T11:00:00-05:00',end:'2026-12-19T16:00:00-05:00',location:'Turnersville, NJ'};
  const page={path:'/events',schema:[]};
  const events=structuredData(page,{upcoming:[event,{...event,location:''}]}).filter(block=>block['@type']==='Event');
  const [result]=events;
  assert.equal(result.startDate,event.start);
  assert.equal(result.location.name,event.location);
  assert.equal(events.length,1);
  assert.ok(!structuredData(page,{upcoming:[]}).some(block=>block['@type']==='Event'));
});

import {indexNowWorker} from '../src/indexnow.mjs';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('IndexNow retries failed submissions, remembers successful snapshots and reports removals',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'tmc-indexnow-'));
  const a='https://www.themoralcoalition.org/a',b='https://www.themoralcoalition.org/b';
  let current={[a]:'one'},status=500;const requests=[];
  const worker=indexNowWorker({origin:'https://www.themoralcoalition.org',key:'testkey123',stateFile:join(dir,'state.json'),snapshot:async()=>current,fetcher:async(url,options)=>{requests.push(JSON.parse(options.body).urlList);return new Response(null,{status});}});
  try{
    const submitted=async()=>{await worker();return requests.splice(0).flat().sort();};
    await assert.rejects(worker());assert.deepEqual(requests.splice(0).flat(),[a]);
    status=200;assert.deepEqual(await submitted(),[a]);assert.deepEqual(await submitted(),[]);
    current={[b]:'two'};assert.deepEqual(await submitted(),[a,b].sort());
    await writeFile(join(dir,'state.json'),'{broken');assert.deepEqual(await submitted(),[b]);assert.deepEqual(await submitted(),[]);
  }finally{await rm(dir,{recursive:true,force:true});}
});

import {socialLinks,defaultSocials} from '../src/socials.mjs';
import {siteSettingsSchema,applySiteSettings} from '../src/site-settings.mjs';
import {load} from 'cheerio';
test('social settings validate URLs and preserve intentional empty lists and legacy overrides',()=>{
  const link={label:'Example',href:'https://example.org/profile'};
  assert.ok(siteSettingsSchema.safeParse({socials:[link]}).success);
  for(const href of ['javascript:alert(1)','https://','https://user:pass@example.org'])assert.equal(siteSettingsSchema.safeParse({socials:[{...link,href}]}).success,false);
  assert.equal(siteSettingsSchema.safeParse({socials:[link,link]}).success,false);
  assert.equal(siteSettingsSchema.safeParse({socials:{unknown:link.href}}).success,false);
  assert.deepEqual(socialLinks([]),[]);
  const legacy=socialLinks({youtube:link.href,reddit:'https://reddit.com/user/old'});
  assert.equal(legacy.find(item=>item.label==='YouTube').href,link.href);
  assert.ok(!legacy.some(item=>item.href.includes('reddit.com')));
  assert.deepEqual(legacy.map(item=>item.href).sort(),defaultSocials.map(item=>item.label==='YouTube'?link.href:item.href).sort());
});
test('empty social settings remove footer social links and metadata',()=>{
  const $=load('<footer><nav aria-label="Social Bar"><ul><li><a href="https://x.com/example">X</a></li></ul></nav></footer>');
  applySiteSettings($,{socials:[]});
  assert.equal($('footer a[href]').length,0);
  const page={schema:[{'@type':'Organization','@id':'https://www.themoralcoalition.org/#organization',sameAs:['https://www.reddit.com/user/old','https://example.org/directory']}]};
  const [org]=structuredData(page);
  assert.ok(org.sameAs.includes('https://example.org/directory'));
  assert.ok(defaultSocials.every(link=>org.sameAs.includes(link.href)));
  assert.deepEqual(structuredData(page,{siteSettings:{socials:[]}})[0].sameAs,['https://example.org/directory']);
});

test('all configured social platforms automatically appear in metadata',()=>{
  const page={schema:[{'@type':'Organization','@id':'https://www.themoralcoalition.org/#organization'}]};
  const links=[{label:'New platform',href:'https://example.org/profile'},{label:'Community',href:'https://example.net/group'}];
  assert.deepEqual(structuredData(page,{siteSettings:{socials:links}})[0].sameAs.toSorted(),links.map(link=>link.href).sort());
});

test('rendered footer links take precedence over configured socials in metadata',()=>{
  const page={schema:[{'@type':'Organization','@id':'https://www.themoralcoalition.org/#organization',sameAs:['https://example.org/directory']}]};
  const siteSettings={socials:[{label:'Hidden',href:'https://example.net/hidden'}]};
  assert.deepEqual(structuredData(page,{siteSettings,footerSocialUrls:[]})[0].sameAs,['https://example.org/directory']);
  assert.deepEqual(structuredData(page,{siteSettings,footerSocialUrls:['https://example.net/visible','https://example.net/visible']})[0].sameAs.toSorted(),['https://example.net/visible','https://example.org/directory']);
});
