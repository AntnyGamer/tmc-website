import { z } from 'zod';
import { address } from './html.mjs';

export const siteSettingsId='@site-settings';
const title=z.string().trim().min(1).max(100);
const href=z.string().max(1800).refine(value=>address(value,'https://www.themoralcoalition.org'));
const colour=z.string().regex(/^#[a-f0-9]{6}$/i);
const font=z.enum(['gloock','instrument-sans','system-ui']);
const child=z.strictObject({label:title,href});
const item=z.strictObject({label:title,href,children:z.array(child).max(12)});
export const siteSettingsSchema=z.strictObject({
  header:z.string().trim().max(240).optional(),
  footer:z.string().trim().max(240).optional(),
  brand:colour.optional(), surface:colour.optional(), text:colour.optional(),
  headings:font.optional(), body:font.optional(),
  radius:z.number().int().min(0).max(100).optional(),
  spacing:z.number().int().min(4).max(96).optional(),
  navigation:z.array(item).max(18).optional()
});

export function applySiteSettings($,settings={}){
  if(settings.header!==undefined){
    $('header p').filter((_,node)=>$(node).text().trim()==='Support our mission to restore moral standards in our communities.').text(settings.header);
  }
  if(settings.footer!==undefined){
    $('footer p').filter((_,node)=>$(node).text().trim()==='Saving the world from indecency, one step at a time.').text(settings.footer);
  }
  const roots=[];
  for(const [input,variable] of [['brand','--wst-accent-1-color'],['surface','--wst-base-1-color'],['text','--wst-base-2-color']]){
    if(settings[input])roots.push(variable+':'+settings[input]+'!important');
  }
  if(settings.spacing!==undefined)roots.push('--managed-spacing:'+settings.spacing+'px');
  const css=roots.length?'#main_MF,#main_MF .theme-vars{'+roots.join(';')+'}':'';
  return css+
    (settings.headings?'#main_MF :is(h1,h2,h3,h4,h5,h6){font-family:'+settings.headings+'!important}':'')+
    (settings.body?'#main_MF :is(p,li,button,.form-grid label){font-family:'+settings.body+'!important}':'')+
    (settings.radius===undefined?'':'#main_MF :is(a.button,button.button,.site-form-wrap button){border-radius:'+settings.radius+'px!important}');
}
