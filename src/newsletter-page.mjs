import { documentSchema, emptyDocument } from './document.mjs';
import { commitPage, pageCatalogue, pageRecord, reservePage } from './pages.mjs';

const id = 'new-page-newsletter-signup';
const slug = '/newsletter-signup';
const actor = 'Default newsletter page';

export function ensureNewsletterPage(store, seed) {
  const current = store.published();
  const drafts = store.draftDocuments();
  const documents = {...current.documents, ...drafts};
  const catalogue = pageCatalogue(seed, documents);
  if (Object.hasOwn(documents,id) ||
      [...catalogue.byId.values()].some(page => page.path === slug) ||
      [...pageCatalogue(seed,current.documents).byId.values()].some(page => page.path === slug) ||
      catalogue.aliases.has(slug) || catalogue.aliases.has(slug+'/') ||
      store.redirect(slug) || store.redirect(slug+'/')) return;
  const document = documentSchema.parse({
    ...emptyDocument(),
    page: {title:'Newsletter',slug,visibility:'public',navigation:false,navOrder:100},
    seo: {description:'Subscribe to receive news and updates from The Moral Coalition.'},
    sections: [{id:'new-newsletter-section',title:'Subscribe to our newsletter',
      blocks:[
        {id:'new-newsletter-intro',type:'paragraph',text:'Receive updates on TMC events, volunteer opportunities, and news.'},
        {id:'new-newsletter-form',type:'newsletter'}
      ]}]
  });
  reservePage(seed,documents,id,pageRecord(seed,id,document));
  store.createPublished(id,document,actor,(draft,docs)=>commitPage(seed,id,draft,docs));
}
