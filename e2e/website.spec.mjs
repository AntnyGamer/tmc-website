import { expect,test } from '@playwright/test';

test('contact and application validation describes and focuses the field to correct',async({page})=>{
 for(const [path,formName] of [['/events','contact'],['/apply','application']]){
  await page.goto(path);
  const form=page.locator('form[data-'+formName+']');
  const name=form.getByRole('textbox',{name:formName==='contact'?'First name':'Email'});
  const error=form.locator('[data-validation-error]');
  await form.getByRole('button',{name:formName==='contact'?'Submit':'Submit application',exact:true}).press('Enter');
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute('aria-invalid','true');
  await expect(name).toHaveAccessibleDescription(/fill out|required/i);
  await expect(error).toBeVisible();
  await name.fill(formName==='contact'?'Sample':'sample@example.test');
  await expect(name).not.toHaveAttribute('aria-invalid','true');
  await expect(error).toBeHidden();
 }
});

test('the original FAQ and team controls preserve their visible and keyboard states',async({page})=>{
 await page.goto('/');
 const faq=page.getByRole('region',{name:'Common questions'});
 await expect(faq.getByRole('button',{name:'Membership',exact:true})).toHaveAttribute('aria-pressed','true');
 const contact=faq.getByRole('button',{name:'Contact',exact:true});
 await contact.click();
 await expect(contact).toHaveAttribute('aria-pressed','true');
 const panel=faq.getByRole('region',{name:'Contact questions'});
 const questions=panel.getByRole('button');
 await expect(questions.first()).toHaveAttribute('aria-expanded','true');
 await expect(questions.first().locator('.faq-chevron')).toHaveCSS('transform','matrix(-1, 0, 0, -1, 0, 0)');
 await expect(questions.last().locator('.faq-chevron')).toHaveCSS('transform','none');
 await questions.last().click();
 await expect(questions.last()).toHaveAttribute('aria-expanded','true');
 await expect(questions.first()).toHaveAttribute('aria-expanded','false');
 await expect(questions.last().locator('.faq-chevron')).toHaveCSS('transform','matrix(-1, 0, 0, -1, 0, 0)');
 await page.goto('/our-team');
 const team=page.getByRole('region',{name:'Key volunteers'});
 const next=team.getByRole('button',{name:'Next team profiles'});
 await next.press('ArrowRight');
 await expect(team.getByRole('status')).toContainText('2 /');
 await expect(team.getByRole('group',{name:/Slide 2 of/})).toBeVisible();
});

test('the centered hamburger opens a dismissible full-screen menu on mobile and tablet',async({page})=>{
 for(const width of [390,768]){
  await page.setViewportSize({width,height:844});
  await page.goto('/');
  const opener=page.getByRole('button',{name:'Menu',exact:true});
  const icon=await opener.locator('span').boundingBox();
  const container=await page.locator('.tmc-mobile-menu').boundingBox();
  expect(icon.x+icon.width/2).toBeCloseTo(container.x+container.width/2,0);
  expect(icon.y+icon.height/2).toBeCloseTo(container.y+container.height/2,0);
  await opener.press('Enter');
  const drawer=page.getByRole('dialog',{name:'Site menu'});
  await expect(drawer.getByRole('link',{name:'Home',exact:true})).toHaveAttribute('aria-current','page');
  await expect(drawer.getByRole('link',{name:'Our Team',exact:true})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).not.toBeVisible();
  await expect(opener).toBeFocused();
 }
});

test('the application supports the original country search and a formatted phone number',async({page})=>{
 await page.goto('/apply');
 const form=page.locator('[data-application]');
 const country=form.getByRole('button',{name:/Country code: United States/});
 await country.click();
 const search=form.getByRole('searchbox',{name:'Search countries'});
 await search.fill('United Kingdom');
 await form.getByRole('button',{name:/United Kingdom/}).click();
 await expect(form.getByRole('button',{name:/Country code: United Kingdom/})).toBeFocused();
 for(const [name,value] of Object.entries({email:'sample@example.test',firstName:'Sample',lastName:'Person',
  birthdate:'1990-04-02',phone:'020 7946 0018',reason:'Preview design acceptance fixture.'})){
  await form.locator('[name='+name+']').fill(value);
 }
 await form.locator('[name=acceptTerms]').check();
 let requestBody;
 await page.route('**/submit/application',route=>{
  requestBody=route.request().postDataJSON();
  return route.fulfill({status:202,json:{preview:true}});
 });
 await form.getByRole('button',{name:'Submit application'}).click();
 await expect(form.getByRole('status')).toHaveText('Your sample submission was saved in the preview.');
 expect(requestBody.phone).toBe('+442079460018');
 expect(requestBody).not.toHaveProperty('phoneCountry');
});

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
   const toggle=page.locator('.tmc-mobile-menu > summary');
   await expect(toggle).toHaveAccessibleName('Menu');
   await toggle.focus();
   await page.keyboard.press('Enter');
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
 await expect(page.getByRole('dialog',{name:/photo viewer/i})).toBeVisible();
 await page.keyboard.press('ArrowRight');
 await page.keyboard.press('Escape');
 await expect(page.getByRole('dialog',{name:/photo viewer/i})).not.toBeVisible();
 await expect(album.locator('[data-slide]:not([hidden]) [data-gallery-photo]')).toBeFocused();
});

test('original blog video covers load local posters and play on demand',async({page})=>{
 await page.goto('/blog/category/member-spotlight-monday');
 const play=page.locator('[data-hook=cover-media-play]').first();
 const clip=page.locator('main video[data-hook=cover-media-first-frame]').first();
 const poster=await clip.getAttribute('poster');
 expect(poster).toMatch(/^\/posters\/.+\.webp$/);
 expect((await page.request.get(poster)).ok()).toBe(true);
 expect(await clip.evaluate(node=>node.readyState)).toBe(0);
 await expect(play).toHaveAccessibleName('Play video');
 await play.click();
 await expect.poll(()=>clip.evaluate(node=>node.currentTime)).toBeGreaterThan(0);
 await expect(clip).toHaveJSProperty('controls',true);
 await expect(play).toBeHidden();
 await page.goto('/error404');
 const seal=page.locator('main img[data-wix-fit=none]');
 await expect(seal).toHaveCSS('object-fit','none');
 await expect(seal).not.toHaveAttribute('srcset');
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


test('section order survives undo and redo in the visual canvas',async({page})=>{
 await page.goto('/_manage/');
 await page.locator('#viewport').selectOption('mobile');
 await page.locator('#page').selectOption('/our-mission');
 const canvas=page.frameLocator('#canvas');
 const panels=canvas.locator('main > [data-page-section]');
 await expect(panels.first()).toBeVisible();
 const ids=()=>panels.evaluateAll(nodes=>nodes.map(node=>node.dataset.pageSection));
 const original=await ids();
 expect(original.length).toBeGreaterThan(1);
 await page.locator('#sections li button[data-select]').first().click();
 await page.locator('#move-down').click();
 const changed=[original[1],original[0],...original.slice(2)];
 await expect.poll(ids).toEqual(changed);
 await page.getByRole('button',{name:'Undo',exact:true}).click();
 await expect.poll(ids).toEqual(original);
 await page.getByRole('button',{name:'Redo',exact:true}).click();
 await expect.poll(ids).toEqual(changed);
});

test('a newer edit stays unsaved while an earlier draft request is in flight',async({page})=>{
 await page.goto('/_manage/');
 await page.locator('#page').selectOption('/10-moral-points');
 const canvas=page.frameLocator('#canvas');
 const heading=canvas.locator('main h1');
 await expect(heading).toHaveText(/10 Points/);
 await heading.click();
 const text=page.locator('#text');
 await text.fill('First draft revision');
 await text.press('Tab');
 let submit, release;
 const started=new Promise(resolve=>{submit=resolve;});
 const wait=new Promise(resolve=>{release=resolve;});
 await page.route('**/_manage/draft',async route=>{
  if(route.request().method()!=='POST')return route.continue();
  submit();
  await wait;
  return route.continue();
 });
 try {
  await page.getByRole('button',{name:'Save draft'}).click();
  await started;
  await expect(page.locator('#page')).toBeDisabled();
  await text.fill('Second draft revision');
  await text.press('Tab');
  await expect(heading).toHaveText('Second draft revision');
 } finally { release(); }
 await expect(page.getByRole('status')).toContainText('New changes are unsaved');
 const saved=await(await page.request.get('/_manage/draft?path=%2F10-moral-points')).json();
 expect(Object.values(saved.document.changes).some(change=>change.text==='First draft revision')).toBe(true);
 expect(Object.values(saved.document.changes).some(change=>change.text==='Second draft revision')).toBe(false);
});

test('internal links in interactive preview change the editor page',async({page})=>{
 await page.goto('/_manage/');
 const canvas=page.frameLocator('#canvas');
 await expect(canvas.locator('main h1')).toBeVisible();
 await page.getByRole('button',{name:'Preview',exact:true}).click();
 const link=canvas.locator('header a[href="/our-mission"]').filter({visible:true}).first();
 await link.click();
 await expect(page.locator('#page')).toHaveValue('/our-mission');
 await expect(canvas.locator('main h1')).toBeVisible();
});

test('create and preview a page, set its menu visibility, and publish through the editor',async({page})=>{
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/_manage/');
 await expect(page.frameLocator('#canvas').locator('main h1')).toBeVisible();
 await page.getByText('Pages and articles',{exact:true}).click();
 await page.getByRole('button',{name:'New page',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'New page'});
 await dialog.getByLabel('Name',{exact:true}).fill('Community links');
 await dialog.getByLabel('URL',{exact:true}).fill('/community-links');
 await dialog.getByRole('button',{name:'Create draft'}).click();
 const canvas=page.frameLocator('#canvas');
 await expect(canvas.locator('main h1')).toHaveText('Community links');
 await page.getByText('Page settings',{exact:true}).click();
 await page.getByRole('checkbox',{name:'Show in navigation'}).check();
 await page.getByRole('button',{name:'Add section',exact:true}).click();
 await expect(canvas.locator('main .site-user-section')).toHaveCount(2);
 await expect(canvas.locator('main h1')).toHaveText('Community links');
 await page.getByRole('button',{name:'Preview',exact:true}).click();
 expect((await page.request.get('/community-links')).status()).toBe(404);
 await page.locator('#preview').click();
 page.on('dialog',prompt=>prompt.accept());
 await page.getByRole('button',{name:'Publish',exact:true}).click();
 await expect(page.getByRole('status')).toHaveText('Page published');
 await page.goto('/community-links');
 await expect(page.locator('main h1')).toHaveText('Community links');
 await expect(page.getByRole('navigation',{name:'Site',exact:true}).getByRole('link',{name:'Community links'})).toBeVisible();
 expect(errors).toEqual([]);
});
test('visual movement, resizing and independent panels persist in a draft',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.goto('/_manage/');
 const canvas=page.frameLocator('#canvas');
 await expect(canvas.locator('main h1')).toBeVisible();
 for(const [name,panel] of [['Layers','#left-panel'],['Properties','#right-panel']]){
  await page.getByRole('button',{name,exact:true}).click();
  await expect(page.locator(panel)).toBeHidden();
 }
 await page.locator('#viewport').selectOption('mobile');
 const heading=canvas.locator('main h1');
 await heading.click();
 const move=canvas.getByRole('button',{name:'Move selected component'});
 await expect(move).toBeVisible();
 const box=await move.boundingBox();
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
 await page.mouse.down();
 await page.mouse.move(box.x+box.width/2+10,box.y+box.height/2,{steps:5});
 await page.mouse.up();
 await expect(heading).toHaveCSS('translate','10px');
 await page.getByRole('button',{name:'Undo',exact:true}).click();
 await expect(heading).toHaveCSS('translate','none');
 await page.getByRole('button',{name:'Redo',exact:true}).click();
 const resize=canvas.getByRole('button',{name:'Resize selected component'});
 const grip=await resize.boundingBox();
 await page.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2);
 await page.mouse.down();
 await page.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2+16,{steps:5});
 await page.mouse.up();
 await page.getByRole('button',{name:'Save draft'}).click();
 await expect(page.getByRole('status')).toHaveText('Draft saved');
 const saved=await(await page.request.get('/_manage/draft?path=%2F')).json();
 expect(Object.values(saved.document.changes).some(c=>c.styles?.mobile?.translate==='10px 0px'&&c.styles.mobile.height)).toBe(true);
 await page.getByRole('button',{name:'Layers',exact:true}).click();
 await expect(page.locator('#left-panel')).toBeVisible();
 await expect(page.locator('#right-panel')).toBeHidden();
});
