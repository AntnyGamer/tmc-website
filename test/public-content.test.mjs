import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { load } from 'cheerio';
import { createWebsite } from '../server.mjs';
import { emptyDocument } from '../src/document.mjs';
import { feedDependencies,eventsForPage,pageEvents,publicEvents } from '../src/events.mjs';
import { descriptor,pageCatalogue } from '../src/pages.mjs';
import { eventDetail } from '../src/public-discovery.mjs';
import { buildPage,seed } from '../src/render.mjs';

const initial=pageCatalogue(seed,{});
const trivia='/blog/post/the-moral-coalition-brings-members-together-for-trivia-night';
function managed(id,overrides){
  const {protected:_,...page}=descriptor(initial.byId.get(id));
  return {...emptyDocument(),page:{...page,...overrides}};
}
function render(id,documents={},options={}){
  const catalogue=pageCatalogue(seed,documents);
  return load(buildPage(catalogue.byId.get(id),{document:documents[id],catalogue,...options}));
}

test('homepage previews use a bounded wait and share a refresh with Events',async t=>{
  const response=Promise.withResolvers();
  let requests=0;
  const getEvents=publicEvents(()=>{requests++;return response.promise;});
  const home=feedDependencies({key:'home'});
  const imported=component=>feedDependencies({},{sections:[{imported:{source:'home',component}}]});
  assert.equal(imported('p-comp-mu4d2lj4-section-1'),undefined);
  assert.deepEqual(home,{events:'preview',impact:true});
  assert.deepEqual(imported('p-next-event-section-1'),{events:'preview',impact:false});
  assert.deepEqual(imported('p-our-impact-section-1'),home);
  t.mock.timers.enable({apis:['setTimeout']});
  const slow=eventsForPage(getEvents,home);
  const full=eventsForPage(getEvents,feedDependencies({key:'events'}));
  t.mock.timers.tick(200);
  const fallback=await slow;
  assert.equal(fallback.eventsUnavailable,true);
  const $=render('/',{},fallback);
  assert.equal($('.home-event').length,0);
  assert.equal($('.home-impact h3').first().text(),'7+');
  response.resolve(Response.json({items:[{id:1,title:'Meeting',starts_at:'2099-01-15T12:00:00Z'}]}));
  assert.equal((await full).next.id,'1');
  const fresh=await eventsForPage(getEvents,home);
  assert.equal(fresh.eventsUnavailable,false);
  assert.equal(fresh.next.id,'1');
  assert.equal(requests,1);
});

test('older homepage orders place new sections beside their neighbours and respect explicit moves',()=>{
  const next={title:'Meeting',id:'1',start:'2099-01-15T12:00:00Z'};
  const order=$=>$('main > [data-page-section]').map((_,node)=>node.attribs['data-page-section']).get();
  const current=order(render('/',{},{next}));
  const old=current.filter(id=>!id.includes('our-impact')&&!id.includes('next-event'));
  assert.equal(old.length,6);
  const withOrder=ids=>order(render('/',{'/':{...emptyDocument(),order:ids}},{next}));
  assert.deepEqual(withOrder(old),current);
  assert.deepEqual(withOrder(current.toReversed()),current.toReversed());
});

test('the count, listing and detail pages share local start dates and one album per historic match',()=>{
  const lemonade={id:'1',title:'Lemonade Stand',start:'2026-06-07T01:00:00Z',end:'2026-06-07T19:00:00Z',
    timeZone:'America/New_York',recap:'Published recap'};
  const trenton={...lemonade,id:'2',title:'Trenton Trip',start:'2026-08-09T12:00:00Z',end:'2026-08-09T15:00:00Z'};
  const events=pageEvents([lemonade,trenton,{...trenton,id:'3'}],Date.parse('2026-12-31'));
  const check=(documents,settings,count)=>{
    const options={...events,siteSettings:settings};
    const home=render('/',documents,options);
    const listing=render('/events',documents,options);
    assert.equal(home('.home-impact h3').first().text(),String(count));
    assert.equal(listing('#comp-mx25f23y li').length,count);
    for(const event of events.past){
      const detail=render('/events',documents,{...options,eventDetail:eventDetail(event)});
      const card=listing('[data-recap-id="'+event.id+'"]');
      assert.equal(card.length,1);
      assert.equal(detail('.recap-gallery').attr('href'),card.find('.recap-gallery').attr('href'));
    }
    return {home,listing};
  };
  const {listing}=check({},undefined,8);
  assert.equal(listing('#comp-mx25f23z__6 h3 a').attr('href'),'/events/1');
  assert.equal(listing('[data-recap-id="1"] .recap-gallery').length,1);
  assert.equal(listing('[data-recap-id="2"] .recap-gallery').length,1);
  assert.equal(listing('[data-recap-id="3"] .recap-gallery').length,0);
  const assigned=check({},{albumEvents:{'Trenton Trip':'3'}},8);
  assert.equal(assigned.listing('#comp-mx25f23z__3 h3 a').attr('href'),'/events/3');
  const id=listing('#comp-mx25f23z__5').attr('data-component');
  const removed=check({'/events':{...emptyDocument(),changes:{[id]:{removed:true}}}},undefined,7);
  assert.equal(removed.home('a[href="/events#comp-mx25f23z__5"]').length,0);
  const section=listing('#comp-mukkyv651').attr('data-component');
  const noArchive={'/events':{...emptyDocument(),changes:{[section]:{removed:true}}}};
  assert.equal(render('/',noArchive,events)('.home-impact a[href^="/events#"]').length,0);
});

test('resource links follow public slugs and hide unavailable destinations',()=>{
  const documents={
    '/event-galleries':managed('/event-galleries',{visibility:'offline'}),
    '/our-team':managed('/our-team',{visibility:'unlisted'}),
    '/our-mission':managed('/our-mission',{slug:'/mission'}),
    [trivia]:managed(trivia,{visibility:'offline'})
  };
  const media=render('/media',documents);
  assert.equal(media('main a[href^="/event-galleries"],main [data-site-slot="gallery-preview"]').length,0);
  const founder=render('/our-team/anthony-bongiovanni',documents);
  assert.equal(founder('main a[href="/our-team"],main a[href="'+trivia+'"]').length,0);
  assert.equal(render('/transparency',documents)('main a[href="/mission"]').length,1);
});

test('Recent Posts hides an empty selection, category names match and saved categories win',()=>{
  const post=render(trivia);
  const recent=post('.post-preview h2 a').map((_,node)=>node.attribs.href).get();
  assert.ok(recent.length);
  assert.equal(post('#comp-mwz8uuor').attr('href'),'/blog');
  const documents=Object.fromEntries(recent.map(id=>[id,managed(id,{visibility:'unlisted'})]));
  assert.equal(render(trivia,documents)('#comp-mwz8uuke').length,0);
  const saved=managed(trivia,{article:{...initial.byId.get(trivia).article,categories:[]}});
  const blog=render('/blog',{[trivia]:saved});
  const card=blog('h2 a[href="'+trivia+'"]').closest('.post-preview');
  assert.equal(card.length,1);
  assert.equal(card.find('.post-preview-meta a').length,0);
  for(const link of blog('.post-preview-meta a')){
    const path=link.attribs.href;
    assert.equal(blog(link).text(),initial.byId.get(path).categoryLabel);
  }
});

async function website(t){
  const {app,store}=createWebsite({fetcher:async()=>Response.json({items:[]})});
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve));
    store.close();
  });
  async function get(path){
    const response=await fetch('http://127.0.0.1:'+server.address().port+path);
    assert.equal(response.status,200);
    return response.text();
  }
  function draft(path,changes){
    const {version}=store.save(path,store.draft(path).version,{...emptyDocument(),changes},'test');
    return ()=>store.publish(path,store.publicationId(),version,'test');
  }
  return {get,draft};
}

test('only published Donate destinations feed FAQ links, with shared buttons pointing to giving options',async t=>{
  const {get,draft}=await website(t);
  const campaign='https://www.gofundme.com/f/updated';
  const cash='https://cash.app/$Updated';
  const publish=draft('/donate',{'p-ways-to-give-a-1':{href:campaign},'p-ways-to-give-a-2':{href:cash}});
  assert.ok(!(await get('/faq')).includes(campaign));
  publish();
  for(const path of ['/donate','/faq']){
    const $=load(await get(path));
    assert.equal($('main a[data-provider="gofundme"]').attr('href'),campaign);
    assert.equal($('main a[href^="https://cash.app/"]').attr('href'),cash);
    if(path==='/faq')assert.equal($('.faq-answer a[href^="https://cash.app/"]').text(),'$Updated');
    const target=path==='/donate'?'/donate#ways-to-give':'/donate';
    for(const link of ['header a[id$="mu4obubs"]','footer [data-footer-action="donation"]']){
      assert.equal($(link).attr('href'),target);
      assert.equal($(link).text().trim(),'Donate');
    }
  }
  draft('/donate',{'p-ways-to-give-a-1':{removed:true}})();
  assert.equal(load(await get('/faq'))('main a[href*="gofundme.com"]').length,0);
  draft('/donate',{'p-ways-to-give-section-1':{removed:true}})();
  assert.equal(load(await get('/donate'))('a[href$="#ways-to-give"]').length,0);
  const siteSettings={donation:{label:'Support us',href:campaign}};
  assert.equal(render('/donate',{},{siteSettings})('[data-provider="gofundme"]').attr('href'),campaign);
});

test('nonprofit TXT reflects published contact, visibility and download changes',async t=>{
  const {get,draft}=await website(t);
  const txt=()=>get('/media/tmc-nonprofit.txt');
  const publish=draft('/transparency',{
    'p-public-records-a-1':{styles:{mobile:{hidden:true}}},
    'p-public-records-a-2':{styles:{desktop:{hidden:true}}},
    'p-public-records-a-3':{text:'Email us',href:'mailto:info@example.org?subject=Information'},
    'p-public-records-a-7':{text:'Determination letter',href:'https://example.org/letter.pdf'}
  });
  assert.doesNotMatch(await txt(),/info@example|letter\.pdf|tmc-nonprofit\.txt/);
  publish();
  const text=await txt();
  assert.match(text,/Email us — info@example\.org/);
  assert.match(text,/https:\/\/apps\.irs\.gov/);
  assert.match(text,/Determination letter — https:\/\/example\.org\/letter.pdf/);
  assert.doesNotMatch(text,/njportal|subject=/);
  draft('/transparency',{'p-public-records-a-2':{styles:{desktop:{hidden:true},mobile:{hidden:false}}}})();
  assert.match(await txt(),/njportal/);
});
