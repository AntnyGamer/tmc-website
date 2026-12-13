export const siteIcon='/media/341bf8_5da41766a9864e7c8802bc6522c5ac0f~mv2.png';
export const homeHero='/media/341bf8_3bd74a124bc94fdb8d73f578dc69b536~mv2.webp';

const entities = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};
export const escape = value => String(value ?? '').replace(/[&<>"']/g, char => entities[char]);
export const json = value => JSON.stringify(value).replaceAll('<', '\\u003c');

export function address(value, origin) {
  if (typeof value !== 'string' || /[\x00-\x20\\]/.test(value) || value.startsWith('//')) return null;
  const url = URL.parse(value, origin);
  if (!url || !['https:', 'mailto:', 'tel:'].includes(url.protocol) || url.username || url.password) return null;
  if (value.startsWith('/') || value.startsWith('#')) return value;
  return url.href;
}

export function pictureAttributes(src, variants, options = {}) {
  if (!src || !/^\/(?:media|uploads|crops)\/[a-z0-9_~.-]+$/i.test(src)) return null;
  const split=src.lastIndexOf('/')+1;
  const folder=src.slice(0,split);
  const image=variants[src.slice(split)];
  const { lazy = true, sizes = '100vw' } = options;
  const sources = image?.sizes.map(([file, width]) => folder + file + ' ' + width + 'w') ?? [];
  if (image) sources.push(src + ' ' + image.width + 'w');
  return {
    ...(image ? {width: String(image.width), height: String(image.height)} : {}),
    ...(sources.length > 1 ? {srcset: sources.join(', '), sizes} : {}),
    loading: lazy ? 'lazy' : 'eager'
  };
}
export function picture(src, alt, variants, options = {}) {
  const attrs = pictureAttributes(src, variants, options);
  if (!attrs) return '';
  return '<img src="' + escape(src) + '" alt="' + escape(alt) + '"' +
    (attrs.width !== undefined ? ' width="' + attrs.width + '" height="' + attrs.height + '"' : '') +
    (attrs.srcset ? ' srcset="' + escape(attrs.srcset) + '" sizes="' + escape(attrs.sizes) + '"' : '') +
    ' loading="' + attrs.loading + '" decoding="async">';
}
