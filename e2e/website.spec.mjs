import { expect,test } from '@playwright/test';

test('desktop, tablet, mobile and an intermediate width render SSR without Wix traffic',async({browser})=>{
 for(const width of [1440,1024,768,390]){
  const page=await browser.newPage({javaScriptEnabled:false,viewport:{width,height:900}});
  const external=[], broken=[];
  await page.route('**/*',route=>{
   if(new URL(route.request().url()).hostname!=='127.0.0.1'){external.push(route.request().url());return route.abort();}
   return route.continue();
  });
  page.on('response',response=>{if(response.status()>=400)broken.push(response.url());});
  await page.goto('http://127.0.0.1:4179/');
  await expect(page.locator('h1')).toHaveText('Saving the world from indecency, one step at a time.');
  expect(external).toEqual([]);
  expect(broken).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  if(width===390){
   await page.getByText('Menu',{exact:true}).click();
   await expect(page.getByRole('navigation',{name:'Mobile navigation'}).getByText('Our Mission')).toBeVisible();
  }
  await page.close();
 }
});

test('gallery controls open the photo viewer and restore keyboard focus',async({page})=>{
 await page.goto('/event-galleries');
 const album=page.locator('[data-gallery]').first();
 await expect(album.getByRole('status')).toContainText('1 /');
 await album.getByRole('button',{name:'Next photo'}).click();
 await expect(album.getByRole('status')).toContainText('2 /');
 await album.locator('[data-slide]:not([hidden]) [data-gallery-photo]').click();
 await expect(page.getByRole('dialog',{name:'Photo viewer'})).toBeVisible();
 await page.keyboard.press('ArrowRight');
 await page.keyboard.press('Escape');
 await expect(page.getByRole('dialog',{name:'Photo viewer'})).not.toBeVisible();
 await expect(album.locator('[data-slide]:not([hidden]) [data-gallery-photo]')).toBeFocused();
});

test('selecting, resizing, editing, undo, publishing and restoring on the canvas',async({page})=>{
 const original='Saving the world from indecency, one step at a time.';
 await page.goto('/_manage/');
 const canvas=page.frameLocator('#canvas');
 const heading=canvas.locator('main h1');
 await expect(heading).toHaveText(original);
 await heading.click();
 await expect(page.locator('#selection')).toHaveText(original);
 await page.locator('#text').fill('A draft from the visual canvas');
 await page.locator('#text').press('Tab');
 await expect(heading).toHaveText('A draft from the visual canvas');
 await page.getByRole('button',{name:'Undo',exact:true}).click();
 await expect(heading).toHaveText(original);
 await page.getByRole('button',{name:'Redo',exact:true}).click();
 await expect(heading).toHaveText('A draft from the visual canvas');
 await page.locator('#viewport').selectOption('mobile');
 await page.locator('#styles').getByLabel('Width',{exact:true}).fill('88%');
 await page.locator('#styles').getByLabel('Width',{exact:true}).press('Tab');
 await expect.poll(async()=>Number.parseFloat(await heading.evaluate(node=>getComputedStyle(node).width))).toBeGreaterThan(100);
 await page.getByRole('button',{name:'Add section',exact:true}).click();
 await expect(canvas.locator('main .site-user-section')).toHaveCount(1);
 await page.getByRole('button',{name:'Save draft'}).click();
 await expect(page.getByRole('status')).toHaveText('Draft saved');
 const saved=await (await page.request.get('/_manage/draft?path=%2F')).json();
 expect(Object.values(saved.document.changes).find(item=>item.text)?.styles.mobile.width).toBe('88%');
 expect(await (await page.request.get('/')).text()).toContain(original);
 page.on('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'Publish',exact:true}).click();
 await expect(page.getByRole('status')).toHaveText('Page published');
 expect(await (await page.request.get('/')).text()).toContain('A draft from the visual canvas');
 await page.getByText('Publishing history',{exact:true}).click();
 await page.getByRole('button',{name:'Refresh history'}).click();
 await page.getByRole('button',{name:'Original migration'}).click();
 await expect(page.getByRole('status')).toHaveText('Published version restored');
 expect(await (await page.request.get('/')).text()).toContain(original);
});
