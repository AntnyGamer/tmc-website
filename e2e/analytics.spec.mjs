import { expect,test } from '@playwright/test';
import { buildPage,seed } from '../src/render.mjs';
import { pageRecord } from '../src/pages.mjs';

test('analytics controls work by keyboard and send only selected website activity',async({page})=>{
 let choice=null;
 const requests=[],external=[];
 await page.route('**/*',route=>{
  const request=route.request();
  const url=new URL(request.url());
  if(url.origin!=='http://127.0.0.1:4179'){
   external.push(url.hostname);
   return route.abort();
  }
  if(url.pathname==='/analytics-fixture')return route.fulfill({
   contentType:'text/html',body:buildPage(pageRecord(seed,'/',null),{analytics:true,mode:'production'})
  });
  if(url.pathname==='/analytics/consent'){
   if(request.method()==='POST')choice=request.postDataJSON().choice;
   return route.fulfill({json:{choice}});
  }
  if(url.pathname==='/analytics/event'){
   requests.push(request.postDataJSON());
   return route.fulfill({status:204});
  }
  return route.continue();
 });
 await page.goto('/analytics-fixture?ref=example%40example.test');
 const panel=page.getByRole('complementary',{name:'Optional analytics'});
 await expect(panel).toBeHidden();
 const preferences=page.getByRole('button',{name:'Analytics preferences'});
 await preferences.focus();
 await page.keyboard.press('Enter');
 await expect(panel).toBeVisible();
 await expect(preferences).toHaveAttribute('aria-expanded','true');
 await page.keyboard.press('Escape');
 await expect(panel).toBeHidden();
 await expect(preferences).toBeFocused();
 await page.keyboard.press('Enter');
 const decline=panel.getByRole('button',{name:'Decline analytics'});
 await decline.focus();
 await page.keyboard.press('Enter');
 await expect(panel).toBeHidden();
 expect(requests).toEqual([]);
 await expect(preferences).toBeFocused();
 await page.keyboard.press('Enter');
 const allow=panel.getByRole('button',{name:'Allow analytics'});
 await expect(allow).toBeFocused();
 await page.keyboard.press('Enter');
 await expect.poll(()=>requests.length).toBe(1);
 expect(requests[0]).toMatchObject({name:'page_view',page:'/'});
 await page.evaluate(()=>{
   const link=document.querySelector('a[href*="gofundme.com/f/support-the-moral-coalitions-mission"]');
   link.addEventListener('click',event=>event.preventDefault(),{once:true});
   link.click();
 });
 await expect.poll(()=>requests.length).toBe(2);
 expect(requests[1]).toMatchObject({name:'donation_link_clicked',page:'/'});
 await preferences.click();
 await decline.click();
 await expect(panel).toBeHidden();
 await preferences.click();
 await allow.click();
 await expect(panel).toBeHidden();
 expect(requests).toHaveLength(2);
 expect(JSON.stringify(requests)).not.toContain('example.test');
 expect(external).toEqual([]);
});
