import { expect,test } from '@playwright/test';

test('blog footer preserves the shared footer layout on desktop and mobile',async({page})=>{
  const dimensions=()=>page.locator('footer').evaluate(footer=>{
    const size=node=>{const {width,height}=node.getBoundingClientRect();return [Math.round(width),Math.round(height)];};
    return [size(footer),...Array.from(footer.querySelectorAll('img, a svg'),size)];
  });
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:900});
    await page.goto('/');
    const original=await dimensions();
    for(const path of ['/blog','/blog/categories/bible-verses']){
      expect((await page.goto(path)).status()).toBe(200);
      await expect(page.locator('footer')).toBeVisible();
      expect(await dimensions()).toEqual(original);
    }
  }
});
