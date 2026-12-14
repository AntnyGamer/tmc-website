import assert from 'node:assert/strict';
import { access, readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { seed, media } from '../src/render.mjs';

for (const folder of ['src/','editor/','public/','scripts/']) {
  const root = new URL('../' + folder, import.meta.url);
  for (const file of await readdir(root)) {
    if (/\.(?:mjs|js)$/.test(file)) execFileSync(process.execPath,['--check',fileURLToPath(new URL(file,root))]);
  }
}
for (const [key, page] of Object.entries(seed.pages)) {
  const html=await readFile(new URL('../content/pages/'+(page.key??'home')+'.html',import.meta.url),'utf8');
  assert.match(html,/<main\b/,key);
  assert.doesNotMatch(html,/<script\b|<iframe\b|<(?:wow-image|wow-video|interact-element)\b/,key);
}
if (process.argv.includes('--media')) {
  for (const name of Object.keys(media)) await access(new URL('../public/media/'+name,import.meta.url));
}
console.log('Checked page templates and source syntax' +
 (process.argv.includes('--media') ? '; verified '+Object.keys(media).length+' local media originals.' : '.'));
