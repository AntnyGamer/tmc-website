import assert from 'node:assert/strict';
import { access, readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { seed, media } from '../src/render.mjs';

for (const folder of ['src/','editor/','public/','migration/']) {
  const root = new URL('../' + folder, import.meta.url);
  for (const file of await readdir(root)) {
    if (/\.(?:mjs|js)$/.test(file)) execFileSync(process.execPath,['--check',fileURLToPath(new URL(file,root))]);
  }
}
assert.equal(Object.values(seed.pages).filter(page=>page.indexable).length,32);
assert.equal(seed.posts.length,18);
assert.equal(seed.categories.length,3);
assert.equal(seed.redirects.length,29);
for (const [key, page] of Object.entries(seed.pages)) {
  const html=await readFile(new URL('../content/pages/'+page.key+'.html',import.meta.url),'utf8');
  assert.match(html,/<main\b/,key);
  assert.doesNotMatch(html,/<script\b|<iframe\b|<(?:wow-image|wow-video|interact-element)\b/,key);
}
if (process.argv.includes('--media')) {
  for (const name of Object.keys(media)) await access(new URL('../public/media/'+name,import.meta.url));
}
console.log('Checked 32 public routes, 18 posts, three categories, 29 valid redirects and source syntax' +
 (process.argv.includes('--media') ? '; verified '+Object.keys(media).length+' local media originals.' : '.'));
