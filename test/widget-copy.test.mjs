import test from 'node:test';
import assert from 'node:assert/strict';
import {load} from 'cheerio';
import {renderSlot} from '../src/widgets.mjs';
import {siteSettingsSchema} from '../src/site-settings.mjs';
test('built-in form wording is configurable without changing submitted fields',()=>{
for (const slot of ['contact','application']){
 for(const mode of ['preview','production']){
  const options={cms:{},variants:{},mode,portal:'https://portal.themoralcoalition.org',contactKey:'test-key'};
  const changed=renderSlot(slot,{...options,siteSettings:{widgetCopy:{[slot]:{submit:'Send <now>',firstName:'Given & name',email:'Email customized'},feedback:{submitting:'Working...'}}}});
  const $=load(changed,{},false);
  assert.ok($('[name=firstName]').closest('label').text().includes('Given & name'));
  assert.ok($('[name=email]').closest('label').text().includes('Email customized'));
  assert.equal($('button[type=submit]').text(),'Send <now>');
  assert.equal($('now').length,0,'Editable copy must never be interpreted as markup.');
  assert.equal($('input[name=firstName]').attr('name'),'firstName');
  assert.equal($('[name=email]').attr('required')!==undefined,true);
  assert.equal((slot==='contact'?$('.contact-shell'):$('form')).attr('data-copy-submitting'),'Working...');
 }
}
assert.equal(siteSettingsSchema.safeParse({widgetCopy:{contact:{submit:'Hello'}}}).success,true);
assert.equal(siteSettingsSchema.safeParse({widgetCopy:{contact:{notKnown:'no'}}}).success,false);
const options={cms:{},variants:{},mode:'preview'};
const $=load(renderSlot('contact',{...options,siteSettings:{widgetCopy:{contact:{general:'General question',volunteer:'Help us',partnership:'Partner with us',other:'Something else'}}}}),{},false);
assert.equal($('select[name=inquiry] option[value="General inquiry"]').text(),'General question');
assert.ok($('select[name=inquiry] option[value="Volunteer"]').length);
});

test('FAQ, gallery, and video widget copy can be overridden',()=>{
  const cms={TmcFaqQuestions:[{categoryId:'one',categoryPosition:0,category:'Topic',title:'Question',answer:'Answer'}],
    TmcEventPhotos:[{photo:'/media/demo.jpg',gallery:'Album',galleryPosition:0,position:0,caption:'Caption',description:'Description',altText:'Image'},{photo:'/media/another.jpg',gallery:'Album',galleryPosition:0,position:1,caption:'More',description:'More',altText:'Another'}],
    TmcFeaturedVideos:[{videoUrl:'https://youtu.be/abcdefghijk',title:'Test clip'}]};
  const options={cms,variants:{}};
  const unsafe='"><img src=x onerror="alert(1)">';
  const settings={widgetCopy:{faq:{region:unsafe},galleries:{previous:unsafe},videos:{playPrefix:unsafe}}};
  for(const slot of ['faq','galleries','videos']){
    const $=load(renderSlot(slot,{...options,siteSettings:settings}),{},false);
    assert.equal($('[onerror],img[src="x"]').length,0,slot+' copy must not inject markup.');
    assert.ok($('[aria-label]').toArray().some(node=>$(node).attr('aria-label').includes(unsafe)),
      slot+' must honor the configured label without breaking its attribute.');
  }
});
