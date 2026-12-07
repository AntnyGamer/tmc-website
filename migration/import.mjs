import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { load } from 'cheerio';
import postcss from 'postcss';
import { capture, discovery, fileKey, inventory, origin } from './capture.mjs';

const content = new URL('../content/', import.meta.url);
const loadDiscovery = async name => JSON.parse(await readFile(new URL(name + '.json', discovery), 'utf8'));
const manifest = await loadDiscovery('asset-manifest');
const mediaById = new Map(manifest.assets.map(item => [item.mediaId, item]));
const references = {};
const omissions = new Set();

function validHref(value) {
  try {
    const url = new URL(value, origin);
    if (!['https:', 'http:', 'mailto:', 'tel:'].includes(url.protocol) || url.username || url.password) return null;
    if (value.startsWith('#')) return value;
    if (url.origin === origin || url.origin === 'https://themoralcoalition.org') return url.pathname + url.search + url.hash;
    return url.href;
  } catch {
    return null;
  }
}

function localMedia(source) {
  if (!source) return null;
  if (source.startsWith('/media/')) return source;
  const url = new URL(source.startsWith('//') ? 'https:' + source : source, origin);
  const path = decodeURIComponent(url.pathname);
  const id = url.protocol === 'wix:' ? path.split('/')[3] :
    ['static.wixstatic.com', 'image.wixstatic.com'].includes(url.hostname) ? path.split('/')[2] : source;
  if (mediaById.has(id)) {
    const item = mediaById.get(id);
    references[item.fileName] = { url: item.url, sha256: item.sha256, type: item.contentType };
    return '/media/' + item.fileName;
  }
  if (['static.wixstatic.com', 'video.wixstatic.com', 'image.wixstatic.com'].includes(url.hostname)) {
    const video = path.match(/^\/video\/([a-z0-9_]+)\/(\d+p)\/mp4\/file\.mp4$/i);
    const image = path.match(/^\/(media|shapes)\/([a-z0-9_~.-]+\.(?:png|avif|gif|jpe?g|webp|svg))(?:\/|$)/i);
    if (video || image) {
      const name = video ? video[1] + '-' + video[2] + '.mp4' : image[2];
      const sourceUrl = video ? url.origin + path : url.origin + '/' + image[1] + '/' + image[2];
      references[name] ??= { url: sourceUrl, type: video ? 'video/mp4' : null };
      return '/media/' + name;
    }
  }
  omissions.add(source.slice(0, 200));
  return null;
}

function localizeSources(value) {
  return value.split(/,\s+(?=(?:https?:|\/))/).map(part => {
    const [source, size] = part.trim().split(/\s+/);
    const local = localMedia(source);
    return local ? [local, size].filter(Boolean).join(' ') : null;
  }).filter(Boolean).filter((value, index, entries) => entries.indexOf(value) === index).join(', ');
}

function cleanInline(value) {
  return value.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (_, quote, source) => {
    if (source.startsWith('data:image/') || source.startsWith('#')) return 'url(' + quote + source + quote + ')';
    const local = localMedia(source);
    return local ? 'url("' + local + '")' : 'none';
  });
}

function styleSheet(styles) {
  const root = postcss.parse(styles.join('\n').replaceAll('</style', ''));
  root.walkComments(comment => {
    if (comment.text.includes('sourceMappingURL')) comment.remove();
  });
  root.walkAtRules(rule => {
    if (['import', 'font-face'].includes(rule.name)) rule.remove();
  });
  root.walkDecls(decl => {
    if (/\burl\(/i.test(decl.value)) decl.value = cleanInline(decl.value);
  });
  return root.toString();
}

const allowed = new Set('a article aside audio b blockquote br button caption circle clipPath code col colgroup dd defs details div dl dt em figcaption figure footer form g h1 h2 h3 h4 h5 h6 header hr i img input label legend li line main nav ol option p path picture polygon polyline pre rect section select small source span strong sub summary sup svg table tbody td textarea tfoot th thead time tr u ul use video wbr'.toLowerCase().split(' '));
const discard = new Set('script noscript style link template meta base object embed iframe canvas'.split(' '));
const classOrText = /^(?:(?:aria-[\w-]+)|class|id|dir|lang|role|tabindex|title|alt|datetime|width|height|colspan|rowspan|scope|start|type|for|name|value|checked|selected|disabled|hidden|open|controls|muted|loop|preload|autoplay|playsinline|required|autocomplete|placeholder|maxlength|minlength|min|max|rows|multiple|rel|target|viewbox|preserveaspectratio|fill|fill-rule|clip-rule|clip-path|d|xmlns|stroke|stroke-width|stroke-linecap|stroke-linejoin|r|cx|cy|x|y|x1|x2|y1|y2|points|rx|ry|transform|focusable)$/i;
const cssHooks = new Set(['data-part','data-hook','data-testid','data-semantic-classname','data-block-level-container','data-motion-part','data-main-content-parent','data-bg-effect-name','data-section-id','data-variant']);

function sanitize($, scope) {
  scope.find('*').toArray().forEach(element => {
    const node = $(element);
    const tag = element.name.toLowerCase();
    if (discard.has(tag)) {
      if (tag === 'iframe' && element.attribs?.src) {
        const youtube = element.attribs.src.match(/^https:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/([-\w]{11})/);
        if (youtube) {
          const button = $('<button type="button" class="video-button">Play video on YouTube</button>');
          button.attr('data-youtube', youtube[1]);
          node.replaceWith(button);
          return;
        }
        omissions.add('Embed: ' + element.attribs.src.slice(0, 150));
      }
      node.remove();
      return;
    }
    if (tag === 'video') node.attr('preload', 'none');
    if (tag === 'wow-image' || tag === 'wow-video') {
      let imageData;
      try {
        imageData = JSON.parse(node.attr('data-image-info') || '{}').imageData;
      } catch {
        omissions.add('Invalid image metadata on ' + (node.attr('id') ?? tag));
      }
      if (imageData) {
        const img = node.find('img').first();
        const src = localMedia(imageData.uri || imageData.url);
        if (src && img.length) img.attr('src', src);
        if (imageData.width > 0 && imageData.height > 0) img.attr({ width: imageData.width, height: imageData.height });
        const focal = imageData.focalPoint;
        if (Number.isFinite(focal?.x) && Number.isFinite(focal?.y)) img.attr('style', 'object-position:' + focal.x + '% ' + focal.y + '%');
      }
      node.addClass('migrated-image-element');
    }
    if (!allowed.has(tag)) {
      if (tag === 'interact-element') {
        element.name = 'div';
        node.addClass('migrated-interaction');
      } else if (tag.includes('-')) {
        element.name = 'div';
      } else {
        node.replaceWith(node.contents());
        return;
      }
    }
    for (const [attribute, value] of Object.entries(element.attribs)) {
      if (attribute === 'href' || attribute === 'xlink:href') {
        const next = tag === 'use' || tag === 'svg' ? (value.startsWith('#') ? value : null) : validHref(value);
        if (next) node.attr(attribute, next); else node.removeAttr(attribute);
        if (node.attr('target') === '_blank') node.attr('rel', 'noopener noreferrer');
      } else if (attribute === 'src' || attribute === 'poster' || attribute === 'srcset') {
        const next = attribute === 'srcset' ? localizeSources(value) : localMedia(value);
        if (next) node.attr(attribute, next); else node.removeAttr(attribute);
      } else if (attribute === 'style') {
        node.attr(attribute, cleanInline(value));
      } else if (!classOrText.test(attribute) && !cssHooks.has(attribute) && attribute !== 'data-youtube') {
        node.removeAttr(attribute);
      }
    }
  });
}

const cmsSource = await loadDiscovery('wix-cms-items-full');
const cms = Object.fromEntries(Object.entries(cmsSource).map(([collection, value]) => [collection, value.items.map(item => {
  const { _owner, _createdDate, _updatedDate, ...publicFields } = item;
  for (const key of ['photo', 'image']) if (publicFields[key]) publicFields[key] = localMedia(publicFields[key]);
  return publicFields;
}).sort((a, b) => (a.position ?? 0) - (b.position ?? 0))]));
const blog = await loadDiscovery('wix-blog-export');
const redirects = (await loadDiscovery('wix-forms-redirects-dns')).redirects.filter(({from,to})=>from!=='/blank'||to!=='/offers').map(({ from, to }) => [from, ['/member-support','/member-resources'].includes(from) ? 'https://portal.themoralcoalition.org/' : to]);
const paths = await inventory();
paths.set('/error404', '');

function rewriteMetadata(value) {
  if (typeof value === 'string' && /^https:\/\/(?:static|video|image)\.wixstatic\.com\//.test(value)) {
    const local = localMedia(value);
    return local ? origin + local : undefined;
  }
  if (Array.isArray(value)) return value.map(rewriteMetadata).filter(value => value !== undefined);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, rewriteMetadata(child)]).filter(([, child]) => child !== undefined));
  return value;
}

await mkdir(new URL('pages/', content), { recursive: true });
await mkdir(new URL('styles/', content), { recursive: true });
const pages = {};
for (const [path, lastmod] of paths) {
  const $ = load(await capture(path));
  const $site = $('#main_MF');
  const $main = $site.find('main').first();
  if (!$main.length || !$site.find('header').length) throw Error('Missing page landmarks: ' + path);

  const metadata = {};
  $('meta[name], meta[property]').each((_, element) => {
    const key = $(element).attr('name') || $(element).attr('property');
    if (/^(?:description|keywords|robots|og:[\w:]+|twitter:[\w:]+|article:[\w:]+)$/.test(key)) {
      const value = rewriteMetadata($(element).attr('content'));
      if (value) metadata[key] = value;
    }
  });
  const schema = $('script[type="application/ld+json"]').toArray().flatMap(node => {
    try { return [rewriteMetadata(JSON.parse($(node).text()))]; } catch { return []; }
  });
  const styles = $('style').toArray().filter(node => {
    const attributes = node.attribs;
    return /^(?:display-var-no-inherit|css_|compCssMappers_|builder-components-css_)/.test(attributes.id ?? '') ||
      /(?:main\.renderer|BackgroundGroup|Anchor|HeaderContainer|PageGroup|FooterContainer|ResponsiveContainer|PageSections|RefComponent|Section\])/.test(attributes['data-href'] ?? attributes['data-url'] ?? '');
  }).map(node => $(node).text());
  sanitize($, $site);
  if (path === '/10-moral-points') {
    const source = await readFile(new URL('../../wix-export/packages/site-app/src/pages/10-moral-points/structure.jsx', import.meta.url), 'utf8');
    const boundIds = [...source.matchAll(/<WRichText\s+id="([^"]+)"(?:(?!<WRichText)[\s\S])*?ctx\('points(\d+)(Title|Description)'/g)];
    for (const [, id, position, field] of boundIds) {
      const element = $site.find('#' + id);
      const item = cms.TmcMoralPoints.find(item => item.position === Number(position));
      if (!item || !element.length) throw Error('Missing moral point binding: ' + position);
      element.empty().append($('<' + (field === 'Title' ? 'h2' : 'p') + '>').text(item[field.toLowerCase()]));
    }
  }
  for (const [id, slot] of Object.entries({
    'comp-mx6he8r2kpy0': 'promo',
    'comp-mx6dvgslt69b': 'faq',
    'comp-mx6he9likpy0': 'videos',
    'comp-mx6dp2kem4cf': 'galleries',
    'comp-mx6he9s0kpy0': 'team',
    'comp-mukkyve5': 'upcoming',
    'form-7350039a-a431-4324-be72-b04273e49594': 'contact'
  })) {
    $site.find('#' + id).empty().attr('data-site-slot', slot);
  }
  $site.find('#comp-mwxqovsg p[role="status"]').replaceWith('<div data-site-slot="application"></div>');
  $site.find('footer .migrated-image-element').first().addClass('tmc-footer-poster');
  $site.find('header nav').last().replaceWith('<details class="tmc-mobile-menu"><summary>Menu</summary><nav aria-label="Mobile navigation">' +
    $site.find('header nav').first().find('a').map((_, item) =>
      $.html($('<a>').attr('href', $(item).attr('href')).text($(item).text()))).get().join('') + '</nav></details>');
  $main.attr('tabindex', '-1');

  const key = fileKey(path);
  const page = {
    title: $('title').text(),
    path, key, lastmod, meta: metadata, schema,
    canonical: $('link[rel="canonical"]').attr('href') || (origin + path),
    indexable: path !== '/error404' && !/\bnoindex\b/i.test(metadata.robots ?? '')
  };
  pages[path] = page;
  await writeFile(new URL('pages/' + key + '.html', content), $.html($site));
  await writeFile(new URL('styles/' + key + '.css', content), styleSheet(styles));
  console.log(path + ' — ' + page.title);
}
await writeFile(new URL('site.json', content), JSON.stringify({ pages, redirects, cms, categories: blog.categories, posts: blog.posts.map(({ richContent, ...post }) => ({ ...rewriteMetadata(post), cover: localMedia(post.media?.wixMedia?.image?.id) })) }, null, 2));
await writeFile(new URL('media.json', content), JSON.stringify(references, null, 2));
if (omissions.size) console.log('Unmapped optional media / embeds:\n' + [...omissions].join('\n'));
