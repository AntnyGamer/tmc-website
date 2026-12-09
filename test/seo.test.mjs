import assert from 'node:assert/strict';
import {test} from 'node:test';
import {structuredData} from '../src/seo.mjs';

test('published article edits replace stale structured data without mutating the source',()=>{
  const page={path:'/blog/post/new',canonical:'https://www.themoralcoalition.org/blog/post/new',heading:'Updated',lastmod:'2026-12-08',managed:true,article:{author:'The Moral Coalition',date:'2026-11-01',summary:'New summary',cover:'/media/new.webp'},schema:[{'@type':'BlogPosting',headline:'Old',url:'https://example.org/old'}]};
  const [article]=structuredData(page);
  assert.equal(article.headline,'Updated');
  assert.equal(article.url,page.canonical);
  assert.equal(article.dateModified,page.lastmod);
  assert.equal(article.author['@type'],'Organization');
  assert.equal(article.image,'https://www.themoralcoalition.org/media/new.webp');
  assert.equal(page.schema[0].headline,'Old');
});
test('event metadata follows the public upcoming feed and excludes events without a location',()=>{
  const event={title:'Book drive',start:'2026-12-19T11:00:00-05:00',end:'2026-12-19T16:00:00-05:00',location:'Turnersville, NJ'};
  const page={path:'/events',schema:[]};
  const [result,...rest]=structuredData(page,{upcoming:[event,{...event,location:''}]});
  assert.equal(result.startDate,event.start);
  assert.equal(result.location.name,event.location);
  assert.equal(rest.length,0);
  assert.deepEqual(structuredData(page,{upcoming:[]}),[]);
});

import {changedUrls,indexNowWorker} from '../src/indexnow.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('IndexNow retries failed submissions, remembers successful snapshots and reports removals',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'tmc-indexnow-'));
  const a='https://www.themoralcoalition.org/a',b='https://www.themoralcoalition.org/b';
  let current={[a]:'one'},status=500;const requests=[];
  const worker=indexNowWorker({origin:'https://www.themoralcoalition.org',key:'testkey123',stateFile:join(dir,'state.json'),snapshot:async()=>current,fetcher:async(url,options)=>{requests.push(JSON.parse(options.body).urlList);return new Response(null,{status});}});
  try{
    await assert.rejects(worker(),/500/);status=200;await worker();await worker();
    current={[b]:'two'};await worker();
    assert.deepEqual(requests,[[a],[a],[a,b]]);
    assert.deepEqual(changedUrls({[b]:'two'},current),[]);
  }finally{await rm(dir,{recursive:true,force:true});}
});
