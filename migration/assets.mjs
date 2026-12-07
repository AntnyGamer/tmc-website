import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { copyFile, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import sharp from 'sharp';
import { homeHero } from '../src/html.mjs';

const media = new URL('../public/media/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('../content/media.json', import.meta.url), 'utf8'));
const archive = new URL('../../public-assets/', import.meta.url);
const heroOnly=process.argv.includes('--hero-only');
const index=new URL('variants.json',media);
const variants=heroOnly?JSON.parse(await readFile(index,'utf8')):{};
const heroName=homeHero.slice('/media/'.length);
await mkdir(media, { recursive: true });

async function digest(file) {
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(file)) hash.update(bytes);
  return hash.digest('hex');
}

async function ensure(name, source) {
  const file = new URL(name, media);
  const exists = await stat(file).then(() => true, error => {
    if (error.code !== 'ENOENT') throw error;
    return false;
  });
  if (!exists) {
    const temp = new URL(name + '.tmp', media);
    try {
      await copyFile(new URL(name, archive), temp);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const response = await fetch(source.url, { redirect: 'error', signal: AbortSignal.timeout(90000) });
      if (!response.ok || !/^(?:image\/|video\/mp4)/.test(response.headers.get('content-type') ?? '')) throw Error(name + ' returned HTTP ' + response.status);
      let size = 0;
      const limit = new Transform({ transform(chunk, _, callback) {
        size += chunk.length;
        callback(size > 140 * 1024 * 1024 ? Error('File exceeds the migration size limit') : null, chunk);
      } });
      await pipeline(response.body, limit, createWriteStream(temp, { mode: 0o644 }));
    }
    if (source.sha256 && await digest(temp) !== source.sha256) throw Error('Hash differs from the verified archive: ' + name);
    await rename(temp, file);
  } else if (source.sha256 && await digest(file) !== source.sha256) {
    throw Error('Hash differs from the verified archive: ' + name);
  }
  if (!/\.(?:png|avif|webp|jpe?g)$/i.test(name)) return;
  const raw = await readFile(file);
  const info = await sharp(raw).metadata();
  const { width, height } = info.autoOrient ?? info;
  const sizes = [];
  for (const target of (name===heroName?[360,480,720,1080,1440]:[360,720,1080,1440])) {
    if (target >= width * .92) break;
    const variant = name + '.' + target + '.webp';
    const dest = new URL(variant, media);
    if (!(await stat(dest).catch(() => false))) await sharp(raw).autoOrient().resize({ width: target }).webp({ quality: 82 }).toFile(decodeURIComponent(dest.pathname).replace(/^\/([A-Z]:\/)/i, '$1'));
    sizes.push([variant, target]);
  }
  variants[name] = { width, height, sizes };
}

const entries=heroOnly?[[heroName,manifest[heroName]]]:Object.entries(manifest);
let failures = 0;
for (let start = 0; start < entries.length; start += 4) {
  for (const status of await Promise.allSettled(entries.slice(start, start + 4).map(([name, source]) => ensure(name, source)))) {
    if (status.status === 'rejected') {
      failures++;
      console.error(status.reason.message);
    }
  }
}
if(!failures){
  const temporary=new URL('variants.json.tmp',media);
  await writeFile(temporary,JSON.stringify(variants));
  await rename(temporary,index);
}
console.log(entries.length - failures + '/' + entries.length + ' assets staged');
if (failures) process.exitCode = 1;
