import { escape, safeLink } from '../editor/components.js';

export const siteIcon='/media/341bf8_5da41766a9864e7c8802bc6522c5ac0f~mv2.png';
export const homeHero='/media/341bf8_3bd74a124bc94fdb8d73f578dc69b536~mv2.webp';

export { escape };
export const json = value => JSON.stringify(value).replaceAll('<', '\\u003c');
export const address = (value, origin = '') => safeLink(value, origin);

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
