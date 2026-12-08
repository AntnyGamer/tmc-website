import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { load } from 'cheerio';
import sharp from 'sharp';
import { capture } from './capture.mjs';

const { pages } = JSON.parse(await readFile(new URL('../content/site.json', import.meta.url)));
const directory = new URL('../public/crops/', import.meta.url);
const layouts = {};
const generated = new Set();
await mkdir(directory, { recursive: true });

for (const [route, { key }] of Object.entries(pages)) {
  const $ = load(await capture(route));
  const images = {};
  for (const element of $('wow-image[id]').toArray()) {
    const node = $(element);
    const info = JSON.parse(node.attr('data-image-info') || '{}');
    const { uri, crop } = info.imageData ?? {};
    if (!uri || !/^[a-z0-9_.~-]+\.(?:jpe?g|webp|png|avif|gif)$/i.test(uri)) continue;
    const fit = { fit:'contain', fill:'cover', stretch:'fill', original_size:'none' }[info.displayMode ?? info.imageData.displayMode];
    if (!fit && !crop) continue;
    const entry = { photo:'/media/' + uri, ...(fit ? { fit } : {}) };
    if (crop) {
      const source = await readFile(new URL('../public/media/' + uri, import.meta.url)).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (source) {
        const { x, y, width, height } = crop;
        if (![x,y,width,height].every(Number.isInteger) || x < 0 || y < 0 || width < 1 || height < 1) {
          throw Error('Invalid original image crop: ' + node.attr('id'));
        }
        const name = createHash('sha256').update(JSON.stringify([uri, x, y, width, height])).digest('hex').slice(0, 24) + '.webp';
        if (!generated.has(name)) {
          const cropped = await sharp(source).extract({ left:x, top:y, width, height }).toBuffer();
          const image = await sharp(cropped).resize({ width:1280, height:1280, fit:'inside', withoutEnlargement:true }).webp({ quality:88 }).toBuffer();
          await writeFile(new URL(name, directory), image);
          generated.add(name);
        }
        entry.crop = '/crops/' + name;
      }
    }
    images[node.attr('id')] = entry;
  }
  if (Object.keys(images).length) layouts[key] = images;
}
await writeFile(new URL('../content/image-presentation.json', import.meta.url), JSON.stringify(layouts, null, 2) + '\n');
console.log('Reproduced Wix object fit and ' + generated.size + ' authored crop regions.');
