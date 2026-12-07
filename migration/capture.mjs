import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { load } from 'cheerio';

export const origin = 'https://www.themoralcoalition.org';
export const cache = new URL('../.cache/', import.meta.url);
export const discovery = new URL('../../discovery/', import.meta.url);
export const fileKey = path => path === '/' ? 'home' : path.slice(1).replaceAll('/', '__');

export async function inventory() {
  const pages = new Map();
  for (const name of ['pages', 'blog-posts', 'blog-categories']) {
    const $ = load(await readFile(new URL(name + '-sitemap.xml', discovery), 'utf8'), { xml: true });
    $('url').each((_, element) => {
      const loc = new URL($(element).find('loc').text().trim(), origin);
      if (loc.origin !== origin) throw Error('Unexpected sitemap host');
      pages.set(loc.pathname, $(element).find('lastmod').text().trim());
    });
  }
  return pages;
}

export async function capture(path) {
  const file = new URL(fileKey(path) + '.html', cache);
  if (!process.argv.includes('--refresh')) {
    const cached = await readFile(file, 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (cached) return cached;
  }
  const response = await fetch(origin + path, { redirect: 'error', signal: AbortSignal.timeout(20000) });
  if (response.status !== (path === '/error404' ? 404 : 200)) throw Error(path + ' returned HTTP ' + response.status);
  const html = await response.text();
  await writeFile(file, html);
  return html;
}

if (process.argv[1]?.endsWith('capture.mjs')) {
  await mkdir(cache, { recursive: true });
  const paths = [...(await inventory()).keys(), '/error404'];
  for (let offset = 0; offset < paths.length; offset += 4) {
    const results = await Promise.allSettled(paths.slice(offset, offset + 4).map(async path => {
      const html = await capture(path);
      console.log(path, html.length);
    }));
    if (results.some(result => result.status === 'rejected')) {
      console.error(results.filter(result => result.status === 'rejected').map(result => String(result.reason)).join('\n'));
      process.exitCode = 1;
    }
  }
}
