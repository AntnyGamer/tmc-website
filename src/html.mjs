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
  if (!src || !src.startsWith('/media/') || !/^\/media\/[a-z0-9_~.-]+$/i.test(src)) return '';
  const image = variants[src.slice(7)];
  const { lazy = true, sizes = '100vw' } = options;
  const sources = image?.sizes.map(([file, width]) => '/media/' + file + ' ' + width + 'w') ?? [];
  if (image) sources.push(src + ' ' + image.width + 'w');
  return '<img src="' + escape(src) + '" alt="' + escape(alt) + '"' +
    (image ? ' width="' + image.width + '" height="' + image.height + '"' : '') +
    (sources.length > 1 ? ' srcset="' + escape(sources.join(', ')) + '" sizes="' + escape(sizes) + '"' : '') +
    ' loading="' + (lazy ? 'lazy' : 'eager') + '" decoding="async">';
}
