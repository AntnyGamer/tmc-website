import test from 'node:test';
import assert from 'node:assert/strict';
import {load} from 'cheerio';
import {renderSlot} from '../src/widgets.mjs';
import {siteSettingsSchema} from '../src/site-settings.mjs';
test('built-in form wording is configurable without changing submitted fields',()=>{
for (const slot of ['contact','application']){
 for(const mode of ['preview','production']){
  const options={cms:{},variants:{},mode,portal:'https://portal.themoralcoalition.org',contactKey:'test-key'};
  const original=renderSlot(slot,options),same=renderSlot(slot,{...options,siteSettings:{widgetCopy:{}}});
  assert.equal(same,original,'Unchanged settings must preserve markup');
  const changed=renderSlot(slot,{...options,siteSettings:{widgetCopy:{[slot]:{submit:'Send <now>',firstName:'Given & name',email:'Email customized'},feedback:{submitting:'Working...'}}}});
  const $=load(changed,{},false);
  assert.equal($('[name=firstName]').closest('label').text().trim().startsWith('Given & name'),true);
  assert.equal($('[name=email]').closest('label').text().trim().startsWith('Email customized'),true);
  assert.equal($('button[type=submit]').text(),'Send <now>');
  assert.match(changed,/Send &lt;now&gt;/);
  assert.equal($('input[name=firstName]').attr('name'),'firstName');
  assert.equal($('[name=email]').attr('required')!==undefined,true);
  assert.equal((slot==='contact'?$('.contact-shell'):$('form')).attr('data-copy-submitting'),'Working...');
 }
}
assert.equal(siteSettingsSchema.safeParse({widgetCopy:{contact:{submit:'Hello'}}}).success,true);
assert.equal(siteSettingsSchema.safeParse({widgetCopy:{contact:{notKnown:'no'}}}).success,false);
const options={cms:{},variants:{},mode:'preview'};
const $=load(renderSlot('contact',{...options,siteSettings:{widgetCopy:{contact:{general:'General question',volunteer:'Help us',partnership:'Partner with us',other:'Something else'}}}}),{},false);
assert.equal($('select[name=inquiry] option').eq(1).attr('value'),'General inquiry');
assert.equal($('select[name=inquiry] option').eq(1).text(),'General question');
assert.equal($('select[name=inquiry] option').eq(2).attr('value'),'Volunteer');
});

test('FAQ, gallery, and video widget copy can be overridden',()=>{
  const cms={TmcFaqQuestions:[{categoryId:'one',categoryPosition:0,category:'Topic',title:'Question',answer:'Answer'}],
    TmcEventPhotos:[{photo:'/media/demo.jpg',gallery:'Album',galleryPosition:0,position:0,caption:'Caption',description:'Description',altText:'Image'},{photo:'/media/another.jpg',gallery:'Album',galleryPosition:0,position:1,caption:'More',description:'More',altText:'Another'}],
    TmcFeaturedVideos:[{videoUrl:'https://youtu.be/abcdefghijk',title:'Test clip'}]};
  const options={cms,variants:{}};
  const settings={widgetCopy:{faq:{region:'Frequently asked',categories:'Topics',questionSuffix:' answers'},
    galleries:{previous:'Back',next:'Forward',viewPrefix:'Inspect ',footerIntro:'More photos ',footerLink:'Browse events',pressLabel:'Press: '},
    videos:{playPrefix:'Watch '}}};
  const faq=load(renderSlot('faq',{...options,siteSettings:settings}),{},false);
  assert.equal(faq('.faq-root').attr('aria-label'),'Frequently asked');
  assert.equal(faq('.faq-categories').attr('aria-label'),'Topics');
  assert.equal(faq('.faq-questions').attr('aria-label'),'Topic answers');
  const gallery=load(renderSlot('galleries',{...options,siteSettings:settings}),{},false);
  assert.equal(gallery('.album-previous').attr('aria-label'),'Back');
  assert.equal(gallery('.album-next').attr('aria-label'),'Forward');
  assert.equal(gallery('[data-gallery-photo]').first().attr('aria-label'),'Inspect Image');
  assert.match(gallery('.album-footer').text(),/More photos Browse events/);
  const video=load(renderSlot('videos',{...options,siteSettings:settings}),{},false);
  assert.equal(video('.video-play').attr('aria-label'),'Watch Test clip');
});
