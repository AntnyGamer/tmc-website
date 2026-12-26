import assert from 'node:assert/strict';
import {test} from 'node:test';
import {siteSettingsSchema} from '../src/site-settings.mjs';

test('social settings validate URLs',()=>{
  const link={label:'Example',href:'https://example.org/profile'};
  assert.ok(siteSettingsSchema.safeParse({socials:[link]}).success);
  for(const href of ['javascript:alert(1)','https://','https://user:pass@example.org'])assert.equal(siteSettingsSchema.safeParse({socials:[{...link,href}]}).success,false);
  assert.equal(siteSettingsSchema.safeParse({socials:[link,link]}).success,false);
});
