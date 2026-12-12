import {readFileSync} from 'node:fs';
export const defaultSocials=JSON.parse(readFileSync(new URL('../content/socials.json',import.meta.url),'utf8'));
export function socialHost(href){
  const host=URL.parse(href)?.hostname.replace(/^www\./,'');
  return host==='discord.gg'?'discord.com':host==='twitter.com'?'x.com':host;
}
export function socialLinks(value){
  return value??defaultSocials;
}
