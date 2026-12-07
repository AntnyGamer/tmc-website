import { readFileSync } from 'node:fs';
import { load } from 'cheerio';
import { escape as e, json, picture } from './html.mjs';
import { renderSlot } from './widgets.mjs';
import { emptyDocument } from './document.mjs';

const root = new URL('../content/', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
export const seed = JSON.parse(read('site.json'));
export const media = JSON.parse(read('media.json'));
const articleAvatar = '/media/341bf8_5da41766a9864e7c8802bc6522c5ac0f~mv2.png';
const sources = new Map(Object.values(seed.pages).map(page => [page.key, read('pages/' + page.key + '.html')]));
const componentSelector = 'main section, main h1, main h2, main h3, main h4, main p, main img, main a, main [data-testid="internal-container-content"]';

function identify($) {
  const registry = new Map();
  const indexes = new Map();
  $(componentSelector).filter((_, element) => !$(element).closest('[data-site-slot]').length).each((_, element) => {
    const $element = $(element);
    const container = element.attribs.id || $element.parent().closest('[id]').attr('id') || 'section';
    const base = 'p-' + (container + '-' + element.name).replace(/[^\w-]/g, '-').slice(0, 99);
    const ordinal = (indexes.get(base) ?? 0) + 1;
    indexes.set(base, ordinal);
    const id = base + '-' + ordinal;
    const editableText = $element.is('h1,h2,h3,h4,p,a') && !$element.find('a,img,svg').length;
    const text = $element.text().trim();
    if (['h1','h2','h3','h4','p','a'].includes(element.name) && text.length === 0 && !element.attribs.href) return;
    const label = element.name === 'section' ? $element.find('h1,h2,h3').first().text().trim() || 'Section' :
      element.name === 'img' ? element.attribs.alt || 'Image' : element.name === 'div' ? 'Layout group' :
      text || element.name;
    if (element.name === 'section' && $element.parent().is('main')) $element.attr('data-page-section', id);
    $element.attr('data-component', id);
    const parent = $element.parent().closest('[data-component]').attr('data-component') ?? null;
    registry.set(id, { id, element: $element, text, label, parent, tag: element.name, editableText,
      href: element.attribs.href, src: element.attribs.src, alt: element.attribs.alt });
  });
  return registry;
}

function insertSections($, registry, document, variants) {
  const main = $('main').first();
  for (const section of document.sections) {
    const element = $('<section class="site-user-section">').attr({ 'data-page-section': section.id, 'data-component': section.id });
    const title = $('<h2>').text(section.title);
    element.append(title);
    registry.set(section.id, { id: section.id, element, label: section.title, tag: 'section', parent: null, editableText: true, text: section.title, target: title });
    for (const block of section.blocks) {
      if (block.type === 'image' && !Object.hasOwn(media,block.src.slice(7))) throw Error('Image is unavailable');
      const node = block.type === 'image' ? $(picture(block.src, block.alt, variants)) :
        $('<' + { heading: 'h3', paragraph: 'p', link: 'a' }[block.type] + '>').text(block.text);
      if (block.type === 'link') node.attr('href', block.href);
      node.attr('data-component', block.id).appendTo(element);
      registry.set(block.id, { ...block, label: block.text || block.alt || 'Image', parent: section.id, element: node,
        tag: node[0]?.name, editableText: block.type !== 'image' });
    }
    main.append(element);
  }
}

const variants = () => {
  try { return JSON.parse(readFileSync(new URL('../public/media/variants.json', import.meta.url), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return {}; }
};
const variantsAtStart = variants();
const sizes = ['desktop', 'tablet', 'mobile'];
const panels = ['', '(max-width: 1023px)', '(max-width: 600px)'];
const cssName = name => name.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase());

function renderAppearance(styles, id, level, rules) {
  if (!styles) return;
  const properties = Object.entries(styles).flatMap(([name, value]) => {
    if (name === 'hidden') return value ? ['display:none !important'] : ['display:revert-layer !important'];
    if (name === 'width') return ['width:' + value + ' !important', 'max-width:100%'];
    return [cssName(name) + ':' + value + ' !important'];
  });
  if (!properties.length) return;
  const rule = '[data-component="' + id + '"]{' + properties.join(';') + '}';
  rules.push(level === 0 ? rule : '@media ' + panels[level] + '{' + rule + '}');
}

function applyChanges($, doc, registry, strict) {
  const order = $('main').first().children('[data-page-section]').toArray();
  const lookup = new Map(order.map(element => [$(element).attr('data-page-section'), element]));
  const rules = [];
  for (let level = 0; level < sizes.length; level++) {
    for (const [id, change] of Object.entries(doc.changes)) {
      const item = registry.get(id);
      if (!item) {
        if (strict) throw Error('Unknown component: ' + id);
        continue;
      }
      const { element } = item;
      if (level === 0) {
        if (change.removed) {
          if (element.is('h1') || element.find('h1').length) {
            if (strict) throw Error('Keep the section containing the page heading.');
          } else element.remove();
        }
        if (change.text !== undefined && item.editableText) (item.target ?? element).text(change.text);
        if (change.href !== undefined && item.tag === 'a') element.attr('href', change.href);
        if (change.src !== undefined && item.tag === 'img') {
          if (!Object.hasOwn(media,change.src.slice(7))) throw Error('Image is unavailable');
          element.attr('src', change.src).removeAttr('srcset');
        }
        if (change.alt !== undefined && item.tag === 'img') element.attr('alt', change.alt);
      }
      renderAppearance(change.styles?.[sizes[level]], id, level, rules);
    }
  }
  if (doc.sections.length || doc.order.length) $('main').first().addClass('site-flow');
  if (doc.order.length) {
    if (strict && doc.order.some(id => !lookup.has(id))) throw Error('Order contains a component outside the main page');
    const ids = [...new Set([...doc.order, ...lookup.keys()])];
    const main = $('main').first();
    for (const id of ids) {
      const element = lookup.get(id);
      if (element?.parent) main.append(element);
    }
  }
  $('img[src^="/media/"]').each((_, element) => {
    const node = $(element);
    const src = node.attr('src');
    const modified = picture(src, node.attr('alt'), variantsAtStart, {
      lazy: !node.closest('main > section:first-child,header').length,
      sizes: node.attr('data-size-hint') ?? (node.closest('header').length ? '220px' : node.closest('footer').length ? '320px' : '(max-width: 1023px) 96vw, 75vw')
    });
    if (modified) {
      const props = $(modified).attr();
      if (props?.srcset) node.attr({ srcset: props.srcset, sizes: props.sizes });
      if (props?.width && !node.attr('width')) node.attr({ width: props.width, height: props.height });
      if (!node.attr('alt')) node.attr('alt', '');
      node.attr('loading', props.loading);
    }
  });
  return rules.join('\n');
}

export function buildPage(page, options = {}) {
  const document = options.document ?? emptyDocument();
  const $ = load(sources.get(page.key));
  $('a[href="/home"]').attr('href', '/');
  $('img[data-hook="post-metadata-avatar"]:not([src])').attr({ src: articleAvatar, 'data-size-hint': '40px' });
  const registry = identify($);
  insertSections($, registry, document, variantsAtStart);
  const styles = applyChanges($, document, registry, options.strict);
  if (options.strict) return;
  $('[data-site-slot]').each((_, element) => {
    const node = $(element);
    node.html(renderSlot(node.attr('data-site-slot'), { ...options, cms: seed.cms, variants: variantsAtStart, upcoming: options.upcoming ?? [] }));
    if (node.attr('data-site-slot') === 'contact') node.attr('data-contact', options.mode ?? 'preview');
  });
  if (page.path === '/events' && options.past?.length) {
    const existing = new Set($('#comp-mukkyv651 h3').map((_,node) => $(node).text().trim().toLowerCase()).get());
    const past = options.past.filter(item => !existing.has(item.title.trim().toLowerCase()));
    const recaps = renderSlot('past',{ past });
    if (recaps) $('#comp-mukkyv651').append(recaps);
  }
  if (page.path === '/blog' || page.path.startsWith('/blog/category/')) {
    const category = seed.categories.find(item => '/blog/category/' + item.slug === page.path);
    const posts = seed.posts.filter(post => !category || post.categoryIds?.includes(category.id));
    const shown = new Set($('main a[href^="/blog/post/"]').map((_, element) => element.attribs.href).get());
    const archive = posts.filter(post => !shown.has('/blog/post/' + post.slug));
    if (archive.length) $('main').append('<section class="blog-archive"><h2>More posts</h2><ul>' + archive.map(post =>
      '<li><a href="/blog/post/' + e(post.slug) + '">' + e(post.title) + '</a></li>').join('') + '</ul></section>');
  }
  const metadata = { ...page.meta };
  if (document.seo.description !== undefined) metadata.description = document.seo.description;
  if (document.seo.title) metadata['og:title'] = document.seo.title;
  if (options.noindex || document.seo.indexable === false || !page.indexable) metadata.robots = 'noindex, nofollow';
  const title = document.seo.title || page.title;
  const canvasBase = options.canvas ? options.canvasBase ?? '' : '';
  if (canvasBase) {
    for (const node of $('img[src^="/media/"],video[poster^="/media/"],source[src^="/media/"],a[href^="/media/"]')) {
      for (const attr of ['src', 'poster', 'href']) {
        const element = $(node);
        if (element.attr(attr)?.startsWith('/media/')) element.attr(attr, canvasBase + element.attr(attr));
      }
    }
    for (const node of $('[srcset]')) {
      const element = $(node);
      element.attr('srcset', element.attr('srcset').replaceAll('/media/', canvasBase + '/media/'));
    }
  }
  const script = options.canvas && !options.interactive ? '' : '<script src="' + canvasBase + '/site.js" defer></script>';
  const style = styles ? '<style>' + styles + '</style>' : '';
  const frameFix = '<div id="SITE_CONTAINER">' + $('#main_MF').prop('outerHTML') + '</div>';
  const head = Object.entries(metadata).map(([name, value]) =>
    '<meta ' + (/^(og|article):/.test(name) ? 'property' : 'name') + '="' + e(name) + '" content="' + e(value) + '">').join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + e(title) + '</title><link rel="canonical" href="' + e(page.canonical) + '">' + head +
    '<link rel="stylesheet" href="' + canvasBase + '/layout/' + page.key + '.css"><link rel="stylesheet" href="' + canvasBase + '/site.css">' + style +
    (options.canvas || !page.schema.length ? '' : page.schema.map(schema => '<script type="application/ld+json">' + json(schema) + '</script>').join('')) +
    '</head><body class="responsive"' + (options.canvas ? ' data-canvas="true"' : '') + '><a class="site-skip" href="#' + e($('main').first().attr('id')) + '">Skip to content</a>' +
    frameFix + script + '</body></html>';
}
