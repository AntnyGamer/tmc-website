import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { createWebsite } from '../../server.mjs';

test('category links accept taps and clicks on the Blog and in Recent Posts',async t=>{
  const {app,store}=createWebsite({fetcher:async()=>Response.json({items:[]})});
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve));
    store.close();
  });
  const executablePath=process.env.CHROME_PATH||['/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync);
  const browser=await chromium.launch(executablePath?{executablePath}:{channel:'chrome'});
  try{
    for(const width of [390,768,1366]){
      const touch=width<1024;
      const page=await browser.newPage({viewport:{width,height:850},hasTouch:touch,reducedMotion:'reduce'});
      page.setDefaultTimeout(6000);
      await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      for(const path of ['/blog','/blog/post/the-moral-coalition-brings-members-together-for-trivia-night']){
        await page.goto(origin+path);
        const link=page.locator('.post-preview-meta a').first();
        const target=await link.getAttribute('href');
        const label=await link.innerText();
        assert.match(target,/^\/blog\/category\//);
        if(touch)await link.tap();
        else await link.click();
        await page.waitForURL(origin+target);
        assert.equal(await page.locator('main h1').innerText(),label);
      }
      await page.close();
    }
  }finally{await browser.close();}
});
