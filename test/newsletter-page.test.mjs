import test from 'node:test';
import assert from 'node:assert/strict';
import { contentStore } from '../src/store.mjs';
import { ensureNewsletterPage } from '../src/newsletter-page.mjs';
import { pageCatalogue } from '../src/pages.mjs';

const seed={pages:{},posts:[],categories:[],redirects:[]};
test('newsletter page is published once and remains editable',()=>{
  const store=contentStore(':memory:');
  try {
    ensureNewsletterPage(store,seed);
    const first=store.published();
    const page=pageCatalogue(seed,first.documents).paths.get('/newsletter-signup');
    assert.ok(page);
    assert.ok(first.documents[page.id].sections.some(section=>section.blocks.some(block=>block.type==='newsletter')));
    ensureNewsletterPage(store,seed);
    assert.equal(store.published().id,first.id);
    const draft=store.draft(page.id);
    const changed={...draft.document,page:{...draft.document.page,visibility:'offline'}};
    const {version}=store.save(page.id,draft.version,changed,'editor');
    store.publish(page.id,first.id,version,'editor');
    ensureNewsletterPage(store,seed);
    assert.equal(pageCatalogue(seed,store.published().documents).paths.has('/newsletter-signup'),false);
  } finally {store.close();}
});
test('existing redirect is not overwritten',()=>{
  const store=contentStore(':memory:');
  try {
    store.saveRedirect('/newsletter-signup','/',301);
    ensureNewsletterPage(store,seed);
    const redirect=store.redirect('/newsletter-signup');
    assert.equal(redirect?.target,'/');
    assert.equal(redirect?.status,301);
    assert.equal(pageCatalogue(seed,store.published().documents).paths.has('/newsletter-signup'),false);
  } finally {store.close();}
});

test('failed initial publication leaves no stranded draft',()=>{
  const store=contentStore(':memory:');
  try {
    assert.throws(()=>store.createPublished('new-page-test',{},'test',()=>{throw Error('failed');}));
    assert.equal(store.draft('new-page-test').version,0);
    assert.equal(store.published().id,0);
    ensureNewsletterPage(store,seed);
    assert.ok(pageCatalogue(seed,store.published().documents).paths.has('/newsletter-signup'));
  } finally {store.close();}
});
test('existing unpublished newsletter is preserved',()=>{
  const store=contentStore(':memory:');
  try {
    const document={page:{title:'Existing',slug:'/newsletter-signup',visibility:'offline',navigation:false,navOrder:100}};
    store.save('new-page-existing',0,document,'editor');
    ensureNewsletterPage(store,seed);
    assert.equal(store.published().id,0);
    assert.deepEqual(store.draft('new-page-existing').document,document);
  } finally {store.close();}
});
