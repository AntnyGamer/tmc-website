import { readdir, readFile, writeFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';

const original = new URL('../../wix-export/packages/site-app/src/pages/', import.meta.url);
const types = new Set(['FadeIn','FloatIn','BlurIn','SlideIn','RevealIn','BgReveal']);
const pages = {};
for (const dir of await readdir(original, { withFileTypes:true })) {
  if (!dir.isDirectory()) continue;
  const file = new URL(dir.name + '/servicesConfigs/interactions.ts', original);
  const source = await readFile(file, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!source) continue;
  const module = await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source)).toString('base64'));
  const actions = module.interactions.interactions.flatMap(({trigger,params,effects})=>effects.flatMap(effect=>{
    const {selector,delay=0,duration=0,namedEffect}=effect;
    if (!types.has(namedEffect?.type) || !/^\.comp-[a-z0-9]+$/i.test(selector)) return [];
    return [{ selector, trigger, threshold:params?.threshold ?? 0.15, delay, duration,
      type:namedEffect.type, direction:namedEffect.direction }];
  }));
  if (actions.length) pages[dir.name === '(home)' ? 'home' : dir.name] = actions;
}
await writeFile(new URL('../content/interaction-presentation.json', import.meta.url), JSON.stringify(pages, null, 2)+'\n');
