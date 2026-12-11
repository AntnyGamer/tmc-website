import { expect,test } from '@playwright/test';
import { buildPage,seed } from '../src/render.mjs';
import { pageRecord } from '../src/pages.mjs';

test('Google tag waits for privacy-page consent and receives only selected browsing and successful outcomes',async({page})=>{
 let choice='decline',loads=0,jurisdiction={};
 const collector=[];
 async function events(){
  return page.evaluate(()=>[...window.dataLayer??[]].map(value=>Array.from(value)).filter(([verb])=>verb==='event'));
 }
 await page.route('**/*',route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.hostname==='www.googletagmanager.com'){loads++;return route.fulfill({body:'',contentType:'application/javascript'});}
  if(url.hostname!=='127.0.0.1'){collector.push(url.hostname);return route.abort();}
  if(url.pathname==='/ga-confirmed')return route.fulfill({
   contentType:'text/html',body:'<script src="/analytics.js" data-ga-path="/apply" data-verification="newsletter" defer></script>'
  });
  if(url.pathname==='/ga-newsletter-confirmed')return route.fulfill({
   contentType:'text/html',body:'<script src="/analytics.js" data-ga-path="/newsletter-signup" data-verification="standalone-newsletter" defer></script>'
  });
  if(['/ga-home','/privacy-policy'].includes(url.pathname))return route.fulfill({
   contentType:'text/html',body:buildPage(pageRecord(seed,url.pathname==='/ga-home'?'/':url.pathname,null),
    {analytics:true,mode:'production',campaigns:['winter-news']})
  });
  if(url.pathname==='/analytics/consent'){
   if(request.method()==='POST'){
    choice=request.postDataJSON().choice;
    jurisdiction={explicit:true};
   }
   return route.fulfill({json:{choice,...jurisdiction}});
  }
  return route.continue();
 });
 await page.goto('/ga-home');
 expect(loads).toBe(0);
 await expect(page.getByRole('button',{name:'Allow analytics'})).toHaveCount(0);
 await page.goto('/privacy-policy');
 const allow=page.getByRole('button',{name:'Allow analytics'});
 await allow.focus();
 await page.keyboard.press('Enter');
 await expect.poll(()=>loads).toBe(1);
 await expect.poll(async()=> (await events()).map(event=>event[1])).toEqual(['page_view']);
 await page.getByRole('button',{name:'Turn analytics off'}).click();
 await expect(page.getByRole('status').filter({hasText:'Analytics is off on this browser.'})).toBeVisible();
 await page.goto('/ga-home');
 expect(loads).toBe(1);

 choice='allow';
 await page.goto('/ga-home?email=applicant%40example.test');
 expect(await events()).toEqual([]);
 expect(loads).toBe(1);
 await page.goto('/ga-home?utm_source=newsletter&utm_medium=email&utm_campaign=winter-news');
 await expect.poll(()=>loads).toBe(2);
 const config=await page.evaluate(()=>Array.from(window.dataLayer.find(value=>value[0]==='config')));
 expect(config[2].page_location).toBe('http://127.0.0.1:4179/?utm_source=newsletter&utm_medium=email&utm_campaign=winter-news');
 expect(config[2]).toMatchObject({send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false});
 expect(await events()).toHaveLength(1);
 await page.evaluate(()=>{
  document.dispatchEvent(new Event('tmc:contact-stored'));
  const link=document.querySelector('a[href*="gofundme.com/f/support-the-moral-coalitions-mission"]');
  link.addEventListener('click',event=>event.preventDefault(),{once:true});
  link.click();
 });
 expect((await events()).map(event=>event[1])).toEqual(['page_view','contact_submission_completed','donation_link_clicked']);
 await page.goto('/ga-confirmed');
 await expect.poll(async()=> (await events()).map(event=>event[1])).toEqual([
  'membership_application_completed','newsletter_subscription_confirmed'
 ]);
 expect((await events()).every(event=>event[2].send_to==='G-ZEL3RRECJP')).toBeTruthy();
 await page.goto('/ga-newsletter-confirmed');
 await expect.poll(async()=> (await events()).map(event=>event[1])).toEqual(['newsletter_subscription_confirmed']);

 choice='allow';
 jurisdiction={automatic:true};
 await page.goto('/ga-home');
 await expect.poll(()=>loads).toBe(5);
 await expect(page.getByRole('complementary',{name:'Optional website analytics'})).toBeHidden();

 choice='decline';
 jurisdiction={offer:true};
 await page.goto('/ga-home');
 const region=page.getByRole('complementary',{name:'Optional website analytics'});
 await expect(region).toBeVisible();
 expect(loads).toBe(5);
 await region.getByRole('button',{name:'Turn analytics off'}).click();
 await expect(region).toBeHidden();
 expect(loads).toBe(5);
 expect(collector).toEqual([]);
});
