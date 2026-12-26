import test from 'node:test';
import assert from 'node:assert/strict';
import {load} from 'cheerio';
import {renderSlot} from '../src/widgets.mjs';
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
