import {test,expect} from '@playwright/test';
test('all public pages share the same responsive footer',async({page,request})=>{
 const xml=await (await request.get('/sitemap.xml')).text();
 const paths=[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>new URL(m[1]).pathname);
 const dimensions=()=>page.locator('footer').evaluate(f=>({text:f.innerText, sizes:[f,...f.querySelectorAll('img,a svg')].map(n=>{const r=n.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)]})}));
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await page.goto('/');await page.evaluate(()=>document.fonts.ready);const original=await dimensions();for(const path of paths){await page.goto(path);await page.evaluate(()=>document.fonts.ready);await expect(page.locator('footer')).toHaveCount(1);const icons=await page.locator('footer nav[aria-label="Social Bar"] li').evaluateAll(items=>items.map(n=>{const r=n.getBoundingClientRect();return {y:Math.round(r.y),left:r.left,right:r.right}}));expect(icons).toHaveLength(6);expect(new Set(icons.map(i=>i.y)).size).toBe(1);expect(icons.every(i=>i.left>=0&&i.right<=width)).toBe(true);expect(await dimensions(),path+' at '+width).toEqual(original);}}
});
