import {readFileSync} from 'node:fs';
export const defaultSocials=JSON.parse(readFileSync(new URL('../content/socials.json',import.meta.url),'utf8'));
export function socialHost(href){
  const host=URL.parse(href)?.hostname.replace(/^www\./,'');
  return host==='discord.gg'?'discord.com':host==='twitter.com'?'x.com':host;
}
export function socialLinks(value){
  if(Array.isArray(value))return value.map(link=>({...link,identity:link.identity??defaultSocials.some(item=>item.identity&&socialHost(item.href)===socialHost(link.href))}));
  return defaultSocials.map(link=>{
    const key=socialHost(link.href)?.split('.')[0];
    return {...link,href:value?.[key]??link.href};
  });
}
