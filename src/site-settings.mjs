import { z } from 'zod';
import { address,picture } from './html.mjs';

export const siteSettingsId='@site-settings';
const title=z.string().trim().min(1).max(100);
const href=z.string().max(1800).refine(value=>address(value,'https://www.themoralcoalition.org'));
const colour=z.string().regex(/^#[a-f0-9]{6}$/i);
const font=z.enum(['gloock','instrument-sans','system-ui']);
const child=z.strictObject({label:title,href});
const item=z.strictObject({label:title,href,children:z.array(child).max(12)});
const networkNames=['facebook','youtube','x','tiktok','discord','reddit'];
const socialUrl=z.string().max(1800).refine(value=>value.startsWith('https://')&&address(value,'https://www.themoralcoalition.org'));
export const siteSettingsSchema=z.strictObject({
  header:z.string().trim().max(240).optional(),
  footer:z.string().trim().max(240).optional(),
  brand:colour.optional(), surface:colour.optional(), text:colour.optional(),
  headings:font.optional(), body:font.optional(),
  radius:z.number().int().min(0).max(100).optional(),
  spacing:z.number().int().min(4).max(96).optional(),
  navigation:z.array(item).max(18).optional(),
  logo:z.string().regex(/^\/(?:media|uploads)\/[a-z0-9_~.-]+\.(?:png|avif|gif|jpe?g|svg|webp)$/i).optional(),
  socials:z.partialRecord(z.enum(networkNames),socialUrl).optional()
});

export function applySiteSettings($,settings={},variants={}){
  if(settings.header!==undefined){
    $('header [id$="_r_comp-mu4obuao"] p').text(settings.header);
  }
  if(settings.footer!==undefined){
    $('footer [id$="_r_comp-mu4d6v7e"] p').text(settings.footer);
  }
  if(settings.logo){
    $('header img[alt="The Moral Coalition home"],footer img[alt="The Moral Coalition logo"]').each((_,element)=>{
      const node=$(element);
      const image=picture(settings.logo,node.attr('alt'),variants,{sizes:'320px',lazy:node.closest('footer').length>0});
      const attributes=$(image).attr();
      if(!attributes)return;
      for(const name of ['srcset','sizes','width','height'])node.removeAttr(name);
      node.attr(attributes);
    });
  }
  if(settings.socials){
    $('footer a[href]').each((_,element)=>{
      const item=$(element);
      const host=URL.parse(item.attr('href'))?.hostname.replace(/^www\./,'');
      const key=host==='discord.gg'||host==='discord.com'?'discord':host==='twitter.com'?'x':host?.split('.')[0];
      if(key&&networkNames.includes(key)&&settings.socials[key])item.attr('href',settings.socials[key]);
    });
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
