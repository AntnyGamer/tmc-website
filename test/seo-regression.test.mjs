import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {load} from 'cheerio';
import {createWebsite} from '../server.mjs';

test('Published sitemap URLs resolve to unique canonical pages with valid JSON-LD',async()=>{
  const website=createWebsite({fetcher:async()=>Response.json({items:[]})});
  const server=website.app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const host='http://127.0.0.1:'+server.address().port;
  try{
    const xml=load(await (await fetch(host+'/sitemap.xml')).text(),{xmlMode:true});
    const urls=xml('loc').map((_,node)=>xml(node).text()).get();
    assert.ok(urls.length);
    assert.equal(new Set(urls).size,urls.length);
    for(const url of urls){
      const response=await fetch(host+new URL(url).pathname,{redirect:'manual'});
      assert.equal(response.status,200,url);
      const $=load(await response.text());
      assert.equal($('link[rel="canonical"]').length,1,url);
      assert.equal($('link[rel="canonical"]').attr('href'),url);
      $('script[type="application/ld+json"]').each((_,node)=>assert.doesNotThrow(()=>JSON.parse($(node).text()),url));
    }
  }finally{await new Promise(resolve=>server.close(resolve));website.store.close();}
});
