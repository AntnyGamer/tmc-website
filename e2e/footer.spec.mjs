import {test,expect} from '@playwright/test';
import {defaultSocials} from '../src/socials.mjs';
test('all public pages share the same responsive footer',async({page,request})=>{
 test.setTimeout(120_000);
 const xml=await (await request.get('/sitemap.xml')).text();
 const paths=[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>new URL(m[1]).pathname);
 const dimensions=()=>page.locator('footer').evaluate(f=>({text:f.innerText, sizes:[f,...f.querySelectorAll('img,a svg')].map(n=>{const r=n.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)]})}));
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await page.goto('/');await page.evaluate(()=>document.fonts.ready);const original=await dimensions();for(const path of paths){await page.goto(path);await page.evaluate(()=>document.fonts.ready);await expect(page.locator('footer')).toHaveCount(1);const icons=await page.locator('footer nav[aria-label="Social Bar"] li').evaluateAll(items=>items.map(n=>{const r=n.getBoundingClientRect();return {y:Math.round(r.y),left:r.left,right:r.right}}));expect(icons).toHaveLength(defaultSocials.length);if(defaultSocials.length<=6)expect(new Set(icons.map(i=>i.y)).size).toBe(1);expect(icons.every(i=>i.left>=0&&i.right<=width)).toBe(true);expect(await dimensions(),path+' at '+width).toEqual(original);}}
});

test('social icons fit their container at responsive breakpoints and varying link counts',async({page})=>{
  test.setTimeout(120_000);
  await page.goto('/');
  const list=page.locator('footer nav[aria-label="Social Bar"] ul');
  const template=await list.locator('li').first().evaluate(node=>node.outerHTML);
  for(const width of [320,375,390,768,1023,1024,1100,1280,1440,1920]){
    await page.setViewportSize({width,height:900});
    for(const count of [1,3,5,6,7,10,20]){
      // Exercise layout independently of which platforms are configured.
      const geometry=await list.evaluate((ul,{template,count})=>{
        ul.innerHTML=template.repeat(count);
        const bounds=ul.getBoundingClientRect();
        const items=[...ul.children].map(node=>{
          const r=node.getBoundingClientRect();
          const svg=node.querySelector('svg').getBoundingClientRect();
          return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,
            svgWidth:svg.width,svgHeight:svg.height};
        });
        return {left:bounds.left,right:bounds.right,items};
      },{template,count});
      const message=width+'px / '+count+' links';
      expect(geometry.items,message).toHaveLength(count);
      const rows=new Map();
      for(const icon of geometry.items){
        expect(icon.left,message).toBeGreaterThanOrEqual(Math.max(0,geometry.left)-1);
        expect(icon.right,message).toBeLessThanOrEqual(Math.min(width,geometry.right)+1);
        expect(icon.width,message).toBeGreaterThanOrEqual(23);
        expect(Math.abs(icon.width-icon.height),message).toBeLessThan(1);
        expect(Math.abs(icon.svgWidth-icon.width),message).toBeLessThan(1);
        expect(Math.abs(icon.svgHeight-icon.height),message).toBeLessThan(1);
        const row=Math.round(icon.top);
        if(!rows.has(row))rows.set(row,[]);
        rows.get(row).push(icon);
      }
      if(count<=6)expect(rows.size,message).toBe(1);
      for(const row of rows.values()){
        expect(Math.abs((row[0].left+row.at(-1).right)/2-(geometry.left+geometry.right)/2),message).toBeLessThan(1);
        for(let i=1;i<row.length;i++)expect(row[i].left,message).toBeGreaterThanOrEqual(row[i-1].right);
      }
    }
  }
});
