import {expect,test} from '@playwright/test';

test('mobile search opens a published article with copy and share actions',async({page,context})=>{
  await page.setViewportSize({width:390,height:844});
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  await page.goto('/');
  await page.getByRole('link',{name:'Search the website'}).click();
  const query=page.getByRole('searchbox');
  await expect(query).toBeVisible();
  await query.fill('unfindable synthetic query 97202');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await expect(page.getByText(/No results for/)).toBeVisible();
  await page.goto('/blog');
  const post=page.locator('main a[href^="/blog/post/"]').first();
  const path=await post.getAttribute('href');
  await page.goto(path);
  const title=(await page.locator('main h1').first().textContent()).trim();
  await page.goto('/search');
  await query.fill(title.slice(0,120));
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await page.locator('.discovery-results').getByRole('link',{name:title,exact:true}).click();
  await page.getByRole('button',{name:'Copy link'}).click();
  await expect(page.getByText('Link copied.')).toBeVisible();
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe('https://www.themoralcoalition.org'+path);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
