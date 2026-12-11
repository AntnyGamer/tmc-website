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
 await questions.last().click();
 await expect(questions.last()).toHaveAttribute('aria-expanded','true');
 await expect(questions.first()).toHaveAttribute('aria-expanded','false');
 await page.goto('/our-team');
 const team=page.getByRole('region',{name:'Key volunteers'});
 const next=team.getByRole('button',{name:'Next team profiles'});
 await next.press('ArrowRight');
 await expect(team.getByRole('status')).toContainText('2 /');
 await expect(team.getByRole('group',{name:/Slide 2 of/})).toBeVisible();
});

test('the hamburger opens a dismissible full-screen menu on mobile and tablet',async({page})=>{
 for(const width of [390,768]){
  await page.setViewportSize({width,height:844});
  await page.goto('/');
  const opener=page.getByRole('button',{name:'Menu',exact:true});
  await opener.press('Enter');
  const drawer=page.getByRole('dialog',{name:'Site menu'});
  await expect(drawer.locator('a[href="/"]')).toHaveAttribute('aria-current','page');
  await expect(drawer.getByRole('link').first()).toBeVisible();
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
  await expect(page.locator('h1')).toBeVisible();
  expect(external).toEqual([]);
  expect(broken).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  if(width===390){
   const toggle=page.locator('.tmc-mobile-menu > summary');
   await expect(toggle).toHaveAccessibleName('Menu');
   await toggle.focus();
   await page.keyboard.press('Enter');
   await expect(page.getByRole('navigation',{name:'Mobile navigation'}).getByRole('link').first()).toBeVisible();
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
});

test('selecting, resizing, editing, undo, publishing and restoring on the canvas',async({page})=>{
 await page.goto('/_manage/');
 const canvas=page.frameLocator('#canvas');
 const heading=canvas.locator('main h1');
 await expect(heading).toBeVisible();
 const original=await heading.innerText();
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
 await page.getByRole('button',{name:/Add section/}).click();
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
 await page.getByRole('button',{name:'History',exact:true}).click();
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
 await expect(heading).toBeVisible();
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
 await page.getByRole('button',{name:'Pages',exact:true}).click();
 await page.getByRole('button',{name:'New page',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'New page'});
 await dialog.getByLabel('Name',{exact:true}).fill('Community links');
 await dialog.getByLabel('URL',{exact:true}).fill('/community-links');
 await dialog.getByRole('button',{name:'Create draft'}).click();
 const canvas=page.frameLocator('#canvas');
 await expect(canvas.locator('main h1')).toHaveText('Community links');
 await page.getByText('Page settings',{exact:true}).click();
 await page.getByRole('checkbox',{name:'Show in navigation'}).check();
 await page.getByRole('button',{name:'Layer list',exact:true}).click();
 await page.getByRole('button',{name:/Add section/}).click();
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

test('workspace tools preserve responsive edits, formatting and cross-page clipboard content',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.goto('/_manage/');
 const canvas=page.frameLocator('#canvas');
 await expect(canvas.locator('main h1')).toBeVisible();
 await page.getByRole('button',{name:'Pages',exact:true}).click();
 await page.getByLabel('Find a page').fill('mission');
 await expect(page.locator('#page-results button').first()).toContainText('Mission');
 await page.getByRole('button',{name:'New page',exact:true}).click();
 const create=page.getByRole('dialog',{name:'New page'});
 await create.getByLabel('Name',{exact:true}).fill('Workspace fixture');
 await create.getByLabel('URL',{exact:true}).fill('/workspace-fixture');
 await create.getByRole('button',{name:'Create draft'}).click();
 await expect(canvas.locator('main h1')).toHaveText('Workspace fixture');
 const sourceId=await page.locator('#page').inputValue();

 await page.getByRole('button',{name:'Insert',exact:true}).click();
 await page.getByRole('button',{name:'Insert section',exact:true}).click();
 const inserted=canvas.locator('.site-user-section').filter({has:canvas.getByRole('heading',{name:'Welcome',exact:true})});
 const sectionId=await inserted.getAttribute('data-component');
 const section=canvas.locator('[data-component="'+sectionId+'"]');
 await expect(section).toBeVisible();
 await page.getByLabel('Layer name').fill('Reusable welcome');
 await page.getByLabel('Layer name').press('Tab');
 await page.getByLabel('Find a layer').fill('Reusable welcome');
 await expect(page.locator('#sections button:visible')).toHaveCount(1);
 await page.getByLabel('Find a layer').clear();

 await page.getByRole('button',{name:'Lock',exact:true}).click();
 await expect(page.locator('#text')).toBeDisabled();
 await page.getByRole('button',{name:'Unlock',exact:true}).click();
 await page.getByRole('button',{name:'Hide',exact:true}).click();
 await expect(section).toBeHidden();
 await page.getByRole('button',{name:'Show',exact:true}).click();
 await expect(section).toBeVisible();

 await page.getByRole('button',{name:'Format selected text',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Format text'});
 const text=dialog.getByRole('textbox',{name:'Formatted text'});
 await text.fill('Editable welcome');
 await text.press('Home');
 await text.press('Control+Shift+ArrowRight');
 await dialog.getByRole('button',{name:'Bold',exact:true}).click();
 await dialog.getByRole('button',{name:'Apply formatting'}).click();
 await expect(section.locator('h2 strong')).toContainText('Editable');

 await page.getByRole('button',{name:'Insert',exact:true}).click();
 await page.getByRole('button',{name:'Save selected section'}).click();
 await expect(page.getByRole('status')).toHaveText('Section shared with administrators');
 await page.getByRole('button',{name:'Actions',exact:true}).press('Shift+F10');
 await expect(page.getByRole('menu',{name:'Element actions'})).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(page.getByRole('button',{name:'Actions',exact:true})).toBeFocused();
 await expect(page.locator('#selection')).toHaveText('Reusable welcome');
 await page.getByRole('button',{name:'Actions',exact:true}).click();
 await page.getByRole('menuitem',{name:/^Copy Ctrl C$/}).click();
 await page.getByRole('button',{name:'Save draft',exact:true}).click();
 await expect(page.getByRole('status')).toHaveText('Draft saved');

 await page.locator('#page').selectOption('/our-mission');
 await expect(page.getByRole('status')).toHaveText('Draft loaded');
 await canvas.locator('main h1').click({button:'right'});
 await page.getByRole('menuitem',{name:/^Paste Ctrl V$/}).click();
 await expect(canvas.locator('.site-user-section h2 strong')).toContainText('Editable');
 await page.getByRole('button',{name:'Save draft',exact:true}).click();
 await expect(page.getByRole('status')).toHaveText('Draft saved');
 const source=await (await page.request.get('/_manage/draft?path='+encodeURIComponent(sourceId))).json();
 const destination=await (await page.request.get('/_manage/draft?path=/our-mission')).json();
 const copied=source.document.sections.find(s=>source.document.changes[s.id]?.layerName==='Reusable welcome');
 const pasted=destination.document.sections.find(s=>destination.document.changes[s.id]?.layerName==='Reusable welcome');
 expect(pasted.id).not.toBe(copied.id);
 expect(destination.document.changes[pasted.id].richText).toEqual(source.document.changes[copied.id].richText);
 expect(await(await page.request.get('/our-mission')).text()).not.toContain('Editable welcome');

 await page.getByRole('button',{name:'Insert',exact:true}).click();
 await page.locator('#block-type').selectOption('list');
 await page.getByRole('button',{name:'Add element',exact:true}).click();
 await page.getByLabel('List items, one per line').fill('First fixture item\nSecond fixture item');
 await page.getByLabel('List items, one per line').press('Tab');
 await page.getByRole('checkbox',{name:'Numbered list'}).check();
 await expect(canvas.locator('.site-user-section ol li')).toHaveCount(2);
 await page.locator('#block-type').selectOption('gallery');
 await page.getByRole('button',{name:'Add element',exact:true}).click();
 for(const index of [1,2]){
  await page.getByRole('combobox',{name:'Gallery image',exact:true}).selectOption({index});
  await page.getByRole('button',{name:'Add photo',exact:true}).click();
 }
 await page.getByLabel('Photo 2 alt text').fill('Second gallery photo');
 await page.getByLabel('Photo 2 alt text').press('Tab');
 await page.getByRole('button',{name:'Up photo 2'}).click();
 const gallery=canvas.getByRole('group',{name:'Photo gallery'});
 await expect(gallery.locator('img').first()).toHaveAttribute('alt','Second gallery photo');
 page.on('dialog',prompt=>prompt.accept());
 await page.getByRole('button',{name:'Publish',exact:true}).click();
 await expect(page.getByRole('status')).toHaveText('Page published');
 const publicPage=await page.request.get('/our-mission');
 await expect(publicPage).toBeOK();
 expect(await publicPage.text()).toContain('aria-label="Open photo: Second gallery photo"');
});

test('shared footer social links preview without publishing',async({page})=>{
 await page.goto('/_manage/');
 const canvas=page.frameLocator('#canvas');
 await expect(canvas.locator('main h1')).toBeVisible();
 await page.getByRole('button',{name:'Design',exact:true}).click();
 const design=page.getByRole('dialog',{name:'Site appearance'});
 await design.getByText('Footer and social links',{exact:true}).click();
 const href='https://www.youtube.com/@TMCWorkspaceFixture';
 const links=design.getByRole('textbox',{name:/Social links/});
 const existing=await links.inputValue();
 await links.fill(existing.replace(/^YouTube\s*\|[^\n]*$/m,'YouTube | '+href));
 await design.getByRole('button',{name:'Save and preview'}).click();
 await expect(canvas.locator('footer a[href="'+href+'"]')).toHaveCount(1);
 expect(await(await page.request.get('/')).text()).not.toContain(href);
 const draft=await(await page.request.get('/_manage/site-settings')).json();
 expect(draft.settings.socials.find(link=>link.label==='YouTube')?.href).toBe(href);
 const denied=await page.request.post('/_manage/site-settings',{headers:{origin:new URL(page.url()).origin},
   data:{version:draft.version,settings:{socials:[{label:'YouTube',href:'javascript:test'}]}}});
 expect(denied.status()).toBe(400);
});

test('multiple layers group, move together, align, and ungroup in one saved document',async({page})=>{
 await page.setViewportSize({width:1440,height:920});
 await page.goto('/_manage/');
 const canvas=page.frameLocator('#canvas');
 await expect(canvas.locator('main h1')).toBeVisible();
 await page.getByRole('button',{name:'Insert',exact:true}).click();
 await page.getByRole('button',{name:'Insert section',exact:true}).click();
 const section=canvas.locator('.site-user-section').filter({has:canvas.getByRole('heading',{name:'Welcome',exact:true})});
 const ids=await section.locator('[data-component]').evaluateAll(items=>items.map(item=>item.dataset.component));
 await page.getByLabel('Select multiple layers').check();
 await page.locator('[data-select="'+ids[0]+'"]').click();
 await page.locator('[data-select="'+ids[1]+'"]').click();
 await expect(page.getByRole('button',{name:'Group',exact:true})).toBeEnabled();
 await page.getByRole('button',{name:'Group',exact:true}).click();
 const group=section.locator('[data-layer-group]');
 await expect(group.locator('[data-component]')).toHaveCount(2);
 const movable=canvas.getByRole('button',{name:'Move selected component'});
 const initial=await group.evaluate(node=>node.getBoundingClientRect().left);
 await movable.press('ArrowRight');
 await expect.poll(()=>group.evaluate(node=>node.getBoundingClientRect().left)).toBeGreaterThan(initial+8);
 await page.getByRole('button',{name:'Ungroup',exact:true}).click();
 await expect(group).toHaveCount(0);
 await page.getByRole('button',{name:'Right',exact:true}).click();
 const rights=await section.locator('[data-component]').evaluateAll(items=>items.map(item=>item.getBoundingClientRect().right));
 expect(Math.abs(rights[0]-rights[1])).toBeLessThan(2);
 await page.getByRole('button',{name:'Save draft',exact:true}).click();
 await expect(page.getByRole('status')).toHaveText('Draft saved');
});

test('a copied Wix section and new interactive blocks work on a published mobile page',async({page})=>{
 await page.setViewportSize({width:1440,height:960});
 await page.goto('/_manage/');
 const canvas=page.frameLocator('#canvas');
 const source=canvas.locator('main > section[data-page-section]').first();
 const heading=await source.locator('h1,h2').first().textContent();
 const sourceId=await source.getAttribute('data-component');
 await page.locator('[data-select="'+sourceId+'"]').click();
 await page.getByRole('button',{name:'Actions',exact:true}).click();
 await page.getByRole('menuitem',{name:/^Copy Ctrl C$/}).click();

 await page.getByRole('button',{name:'Pages',exact:true}).click();
 await page.getByRole('button',{name:'New page',exact:true}).click();
 const create=page.getByRole('dialog',{name:'New page'});
 await create.getByLabel('Name',{exact:true}).fill('Interactive review fixture');
 await create.getByLabel('URL',{exact:true}).fill('/interactive-review-fixture');
 await create.getByRole('button',{name:'Create draft'}).click();
 await expect(canvas.getByRole('heading',{name:'Interactive review fixture'})).toBeVisible();
 await page.getByRole('button',{name:'Insert',exact:true}).click();
 await page.getByRole('button',{name:'Paste copied section',exact:true}).click();
 const cloned=canvas.locator('[data-import-instance]');
 await expect(cloned.locator('h1,h2').first()).toHaveText(heading.trim());
 await expect(cloned.locator('img').first()).toBeVisible();

 await page.getByRole('button',{name:'Insert',exact:true}).click();
 await page.getByRole('button',{name:'Insert section',exact:true}).click();
 await page.getByRole('button',{name:'Insert',exact:true}).click();
 for(const [type,settings] of [['gallery','Gallery display'],['popup','Edit popup'],['form','Edit form fields']]){
  await page.getByLabel('Element',{exact:true}).selectOption(type);
  await page.getByRole('button',{name:'Add element',exact:true}).click();
  if(type==='gallery'){
   for(const index of [1,2]){
    await page.getByRole('combobox',{name:'Gallery image',exact:true}).selectOption({index});
    await page.getByRole('button',{name:'Add photo',exact:true}).click();
   }
  }
  await page.getByRole('button',{name:settings,exact:true}).click();
  const dialog=page.locator('#block-dialog');
  if(type==='gallery'){
   await dialog.getByRole('combobox',{name:'Layout',exact:true}).selectOption('carousel');
   await dialog.getByRole('combobox',{name:'Photo interaction',exact:true}).selectOption('lightbox');
  }
  if(type==='popup'){
   await dialog.getByLabel('Title',{exact:true}).fill('A fixture popup');
   await dialog.getByLabel('Open button label').fill('Open fixture popup');
  }
  if(type==='form'){
   await dialog.getByLabel('Form name').fill('Fixture intake');
   await dialog.getByLabel('Required consent statement (optional)').fill('I agree to fixture processing.');
   await dialog.getByRole('button',{name:'Add field',exact:true}).click();
   await dialog.getByLabel('Label',{exact:true}).last().fill('Favorite activity');
   await dialog.getByRole('combobox',{name:'Type',exact:true}).last().selectOption('select');
   await dialog.getByRole('textbox',{name:'Options, one per line'}).fill('Walking\nCycling');
  }
  await dialog.getByRole('button',{name:'Apply settings',exact:true}).click();
 }
 await page.getByRole('button',{name:'Motion and hover'}).click();
 await page.getByRole('combobox',{name:'Entrance',exact:true}).selectOption('fade');
 await page.getByRole('button',{name:'Apply settings',exact:true}).click();
 page.on('dialog',prompt=>prompt.accept());
 await page.getByRole('button',{name:'Publish',exact:true}).click();
 await expect(page.getByRole('status')).toHaveText('Page published');
 const visitor=await page.context().newPage();
 await visitor.setViewportSize({width:390,height:844});
 await visitor.emulateMedia({reducedMotion:'reduce'});
 await visitor.goto('/interactive-review-fixture');
 await expect(visitor.locator('[data-import-instance] img').first()).toBeVisible();
 const overflow=await visitor.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
 expect(overflow).toBeLessThan(2);
 const carousel=visitor.getByRole('group',{name:'Photo carousel'});
 await carousel.getByRole('button',{name:'Next slide'}).focus();
 await visitor.keyboard.press('ArrowRight');
 await expect(carousel.locator('[data-slide-status]')).toHaveText('2 / 2');
 const photo=carousel.getByRole('link').nth(1);
 await photo.click();
 const viewer=visitor.getByRole('dialog').filter({has:visitor.getByRole('button',{name:'Close photo viewer'})});
 await expect(viewer).toBeVisible();
 await visitor.keyboard.press('Escape');
 await expect(photo).toBeFocused();
 const trigger=visitor.getByRole('button',{name:'Open fixture popup'});
 await trigger.click();
 await expect(visitor.getByRole('dialog',{name:'A fixture popup'})).toBeVisible();
 await visitor.keyboard.press('Escape');
 await expect(trigger).toBeFocused();
 const intake=visitor.getByRole('form',{name:'Fixture intake'});
 await intake.getByLabel(/Email address/).fill('fixture@example.test');
 await intake.getByRole('combobox',{name:'Favorite activity',exact:true}).selectOption('Cycling');
 await intake.getByLabel('I agree to fixture processing.').check();
 await intake.getByRole('button',{name:'Submit',exact:true}).click();
 await expect(intake.getByRole('status')).toContainText('Your submission was received');
 await page.getByRole('button',{name:'History',exact:true}).click();
 await page.getByRole('button',{name:'Form submissions',exact:true}).click();
 const inbox=page.getByRole('dialog',{name:'Form submissions'});
 await inbox.getByText(/^Fixture intake/).click();
 await expect(inbox.getByText('fixture@example.test')).toBeVisible();
 await expect(inbox.getByText('Cycling')).toBeVisible();
});

test('crop handles make a new local asset and shared layout controls preview a responsive sticky header',async({page})=>{
 await page.setViewportSize({width:1440,height:920});
 await page.goto('/_manage/');
 const canvas=page.frameLocator('#canvas');
 const image=canvas.locator('main img[src$=".webp"]').first();
 await expect(image).toBeVisible();
 const component=await image.getAttribute('data-component');
 const original=await image.getAttribute('src');
 await page.getByLabel('Find a layer').fill(await image.getAttribute('alt')||'Image');
 await page.locator('[data-select="'+component+'"]').click();
 await page.getByRole('button',{name:'Crop and focus'}).click();
 const crop=page.getByRole('dialog',{name:'Crop and focus'});
 await expect.poll(()=>crop.locator('img').evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
 const handle=await crop.locator('[data-corner="nw"]').boundingBox();
 const stage=await crop.locator('#crop-stage').boundingBox();
 await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);
 await page.mouse.down();
 await page.mouse.move(stage.x+stage.width*.2,stage.y+stage.height*.2,{steps:4});
 await page.mouse.up();
 expect(Number(await crop.getByLabel('Left',{exact:true}).inputValue())).toBeGreaterThan(10);
 await crop.getByRole('button',{name:'Apply crop'}).click();
 await expect(crop).toBeHidden();
 await expect(image).not.toHaveAttribute('src',original);
 await expect(image).toHaveAttribute('src',/uploads\//);

 const designButton=page.getByRole('button',{name:'Design',exact:true});
 await designButton.click();
 const design=page.getByRole('dialog',{name:'Site appearance'});
 await design.getByText('Header and navigation',{exact:true}).click();
 await design.getByText('Custom header layout',{exact:true}).click();
 await design.getByLabel('Use a custom header').check();
 await design.getByLabel('Keep the header visible while scrolling').check();
 await design.getByRole('button',{name:'Add layout block'}).click();
 await design.locator('#header-layout').getByLabel('Text',{exact:true}).fill('Fixture announcement');
 await design.getByRole('button',{name:'Save and preview',exact:true}).click();
 const header=canvas.locator('header[data-managed-region=header]');
 await expect(header.getByText('Fixture announcement',{exact:true})).toBeVisible();
 for(const [mode,width] of [['desktop',1440],['tablet',768],['mobile',390]]){
  await page.getByRole('combobox',{name:'Viewport',exact:true}).selectOption(mode);
  await expect.poll(()=>header.evaluate(node=>node.ownerDocument.defaultView.innerWidth)).toBe(width);
  const measurements=await header.evaluate(node=>{
   node.ownerDocument.defaultView.scrollTo(0,700);
   return [Math.round(node.getBoundingClientRect().top),node.ownerDocument.documentElement.scrollWidth];
  });
  expect(Math.abs(measurements[0])).toBeLessThan(3);
  expect(measurements[1]).toBeLessThan(width+2);
 }
 const publicHome=await page.request.get('/');
 expect(await publicHome.text()).not.toContain('Fixture announcement');
});

test('team members edit as a collection and carousel pagination follows the draft',async({page})=>{
 await page.setViewportSize({width:1440,height:940});
 await page.goto('/_manage/');
 await page.locator('#page').selectOption('/our-team');
 const canvas=page.frameLocator('#canvas');
 const carousel=canvas.getByRole('region',{name:'Key volunteers'});
 await expect(carousel).toBeVisible();
 const names=carousel.locator('.team-name');
 const initial=await names.count();
 const slides=carousel.locator('[data-slide]');
 const pages=Math.ceil(initial/4);
 const next=carousel.getByRole('button',{name:'Next team profiles'});
 const counter=carousel.getByRole('status');
 for(let index=1;index<pages;index++){
  await next.click();
  await expect(counter).toHaveText((index+1)+' / '+pages);
 }
 await next.press('ArrowRight');
 await expect(counter).toHaveText('1 / '+pages);
 await carousel.getByRole('button',{name:'Previous team profiles'}).click();
 await expect(counter).toHaveText(pages+' / '+pages);
 await slides.last().locator('.team-name').first().click();
 const manage=page.getByRole('button',{name:'Manage team members'});
 await manage.click();
 const dialog=page.getByRole('dialog',{name:'Manage team members'});
 const picker=dialog.getByRole('combobox',{name:'Team member',exact:true});
 await expect(picker).toHaveValue(String((pages-1)*4));
 const removed=await picker.locator('option').nth(1).textContent();
 await picker.selectOption('0');
 await dialog.getByLabel('Name',{exact:true}).fill('Edited fixture member');
 await dialog.getByLabel('Position',{exact:true}).fill('Volunteer mentor');
 await dialog.getByLabel('Biography',{exact:true}).fill('Leads a weekly reading group.');
 const photo=dialog.getByRole('combobox',{name:'Portrait',exact:true});
 const originalPhoto=await photo.inputValue();
 await photo.selectOption({index:1+(await photo.locator('option').nth(1).getAttribute('value')===originalPhoto?1:0)});
 const selectedPhoto=await photo.inputValue();
 expect(selectedPhoto).not.toBe(originalPhoto);
 await dialog.getByLabel('Portrait alt text',{exact:true}).fill('Portrait of the volunteer mentor');

 await dialog.getByRole('button',{name:'Add member',exact:true}).click();
 await dialog.getByLabel('Name',{exact:true}).fill('Added fixture member');
 await photo.selectOption({index:1});
 await dialog.getByRole('button',{name:'Move member up'}).click();
 await dialog.getByRole('button',{name:'Apply team changes'}).click();
 await expect(names).toHaveCount(initial+1);
 await expect(slides).toHaveCount(Math.ceil((initial+1)/4));
 await expect(names.nth(initial-1)).toHaveText('Added fixture member');
 const firstCard=carousel.locator('.team-card').first();
 await expect(firstCard.locator('.team-name')).toHaveText('Edited fixture member');
 await expect(firstCard.locator('.team-role')).toHaveText('Volunteer mentor');
 await expect(firstCard.locator('.team-description')).toHaveText('Leads a weekly reading group.');
 await expect(firstCard.locator('img')).toHaveAttribute('alt','Portrait of the volunteer mentor');
 expect((await firstCard.locator('img').getAttribute('src')).endsWith(selectedPhoto)).toBe(true);

 const previewFrame=page.waitForEvent('framenavigated',{predicate:frame=>new URL(frame.url()).searchParams.get('interactive')==='true'});
 await page.getByRole('button',{name:'Preview',exact:true}).click();
 await (await previewFrame).waitForLoadState('domcontentloaded');
 await expect(next).toBeVisible();
 await next.click();
 await expect(counter).toHaveText('2 / '+Math.ceil((initial+1)/4));
 const editorFrame=page.waitForEvent('framenavigated',{predicate:frame=>new URL(frame.url()).searchParams.get('interactive')==='false'});
 await page.getByRole('button',{name:'Back to editing',exact:true}).click();
 await (await editorFrame).waitForLoadState('domcontentloaded');
 await slides.first().locator('.team-name').first().click();
 await manage.click();
 await picker.selectOption('1');
 await dialog.getByRole('button',{name:'Remove member'}).click();
 await dialog.getByRole('button',{name:'Apply team changes'}).click();
 await expect(names).toHaveCount(initial);
 await expect(slides).toHaveCount(pages);
 await expect(names.filter({hasText:removed})).toHaveCount(0);
 await page.getByRole('button',{name:'Save draft',exact:true}).click();
 await expect(page.getByRole('status')).toHaveText('Draft saved');
 const response=await page.request.get('/our-team');
 expect(await response.text()).not.toContain('Edited fixture member');
 await page.reload();
 await page.locator('#page').selectOption('/our-team');
 await expect(canvas.locator('.team-name').first()).toHaveText('Edited fixture member');
});
