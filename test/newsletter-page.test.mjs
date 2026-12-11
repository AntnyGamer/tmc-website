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
    assert.equal(first.documents[page.id].sections[0].blocks[0].type,'newsletter');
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
    assert.equal(store.published().id,0);
  } finally {store.close();}
});
