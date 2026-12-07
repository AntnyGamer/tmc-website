export const homeHero='/media/341bf8_3bd74a124bc94fdb8d73f578dc69b536~mv2.webp';

export const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
export const json = value => JSON.stringify(value).replaceAll('<', '\\u003c');

export function address(value, origin) {
  if (typeof value !== 'string' || /[\x00-\x20\\]/.test(value) || value.startsWith('//')) return null;
  const url = URL.parse(value, origin);
  if (!url || !['https:', 'mailto:', 'tel:'].includes(url.protocol) || url.username || url.password) return null;
  if (value.startsWith('/') || value.startsWith('#')) return value;
  return url.href;
}

export function picture(src, alt, variants, options = {}) {
  if (!src || !/^\/(?:media|uploads)\/[a-z0-9_~.-]+$/i.test(src)) return '';
  const split=src.lastIndexOf('/')+1;
  const folder=src.slice(0,split);
  const image=variants[src.slice(split)];
  const { lazy = true, sizes = '100vw' } = options;
  const sources = image?.sizes.map(([file, width]) => folder + file + ' ' + width + 'w') ?? [];
  if (image) sources.push(src + ' ' + image.width + 'w');
  return '<img src="' + escape(src) + '" alt="' + escape(alt) + '"' +
    (image ? ' width="' + image.width + '" height="' + image.height + '"' : '') +
    (sources.length > 1 ? ' srcset="' + escape(sources.join(', ')) + '" sizes="' + escape(sizes) + '"' : '') +
    ' loading="' + (lazy ? 'lazy' : 'eager') + '" decoding="async">';
}
