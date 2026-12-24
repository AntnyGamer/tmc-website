import {lookup} from 'node:dns/promises';
import {request as http} from 'node:http';
import {request as https} from 'node:https';
import {BlockList,isIP} from 'node:net';
import {randomUUID} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import {load} from 'cheerio';
import {livePage} from './pages.mjs';
import {pageEvents} from './events.mjs';

const origin='https://www.themoralcoalition.org';
const internal=new Set([origin,'https://themoralcoalition.org']);
const excluded=new BlockList(),globalIPv6=new BlockList();
for(const [network,prefix] of [
  ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],
  ['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.88.99.0',24],['192.168.0.0',16],
  ['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3]
])excluded.addSubnet(network,prefix,'ipv4');
globalIPv6.addSubnet('2000::',3,'ipv6');
for(const [network,prefix] of [['2001::',23],['2001:db8::',32],['2002::',16],['3fff::',20]])excluded.addSubnet(network,prefix,'ipv6');

function publicIP(address){
  const family=isIP(address);
  return family===4?!excluded.check(address,'ipv4'):family===6&&globalIPv6.check(address,'ipv6')&&!excluded.check(address,'ipv6');
}
function webAddress(value,base){
  if(typeof value!=='string'||value.length>2048||/[\x00-\x20\\]/.test(value.trim()))return null;
  const url=URL.parse(value.trim(),base);
  return url&&['http:','https:'].includes(url.protocol)&&!url.username&&!url.password&&!url.port?url:null;
}
async function resolvePublic(url,resolver){
  const host=url.hostname.replace(/^\[|\]$/g,'').replace(/\.$/,'');
  if(isIP(host))return publicIP(host)?{address:host,family:isIP(host)}:null;
  if(!host.includes('.')||host.endsWith('.local')||host.endsWith('.localhost')||host.endsWith('.internal'))return null;
  const timer=new AbortController();
  try{
    const addresses=await Promise.race([
      resolver(host,{all:true,verbatim:true}),
      sleep(2200,null,{signal:timer.signal})
    ]);
    return addresses?.length&&addresses.every(item=>publicIP(item.address))?addresses[0]:null;
  }finally{timer.abort();}
}
function probe(url,endpoint,method){
  return new Promise((resolve,reject)=>{
    const request=(url.protocol==='https:'?https:http)(url,{
      method,agent:false,autoSelectFamily:false,signal:AbortSignal.timeout(3200),
      lookup:(_host,_options,done)=>done(null,endpoint.address,endpoint.family),
      headers:{'User-Agent':'TMC Website Link Check',Accept:'*/*',...(method==='GET'?{Range:'bytes=0-0'}:{})}
    },response=>{
      const status=response.statusCode,redirect=response.headers.location;
      response.destroy();
      resolve({status,redirect});
    });
    request.on('error',reject);
    request.end();
  });
}
export async function checkExternal(value,{resolver=lookup,fetchHeaders=probe}={}){
  let url=webAddress(value),method='HEAD',hops=0;
  while(url&&hops<4){
    try{
      const target=await resolvePublic(url,resolver);
      if(!target)return {state:'unverified',detail:'Destination unresolved or excluded'};
      const {status,redirect}=await fetchHeaders(url,target,method);
      if([301,302,303,307,308].includes(status)){
        url=webAddress(redirect,url);
        hops++;
        continue;
      }
      if([404,410,405,501].includes(status)&&method==='HEAD'){
        if(url.search)return {state:'unverified',detail:'HTTP '+status+' from HEAD; link requires a separate check'};
        method='GET';
        continue;
      }
      if(status>=200&&status<300)return {state:'ok',detail:'HTTP '+status};
      if(status===404||status===410)return {state:'broken',detail:'HTTP '+status};
      if(status===429||status>=500)return {state:'temporary',detail:'HTTP '+status};
      return {state:'unverified',detail:'HTTP '+status};
    }catch{return {state:'temporary',detail:'DNS, connection or TLS failure'};}
  }
  return {state:'unverified',detail:'Excluded destination or redirect limit'};
}

function collect({catalogue,documents},render,events){
  const links=new Map(),anchors=new Map();
  for(const page of catalogue.paths.values()){
    if(!page.indexable||documents[page.id]?.seo?.indexable===false)continue;
    const $=load(render(page,documents,events,catalogue));
    anchors.set(page.path,new Set($('[id],a[name]').map((_,node)=>$(node).attr('id')??$(node).attr('name')).get()));
    $('main a[href],header a[href],footer a[href]').each((_,node)=>{
      if($(node).closest('[data-share-url]').length)return;
      const url=webAddress($(node).attr('href'),page.canonical);
      if(!url)return;
      if(!internal.has(url.origin))url.hash='';
      if(internal.has(url.origin))url.search='';
      const href=url.href;
      if(!links.has(href)&&links.size<5000)links.set(href,new Set());
      links.get(href)?.add(page.path);
    });
  }
  return {links,anchors};
}
function checkInternal(url,catalogue,anchors,store,knownAsset,eventIds){
  const path=url.pathname.replace(/\/+$/,'')||'/';
  const alias=catalogue.aliases.get(path);
  const redirect=!alias&&!catalogue.paths.has(path)?store.redirect(path):null;
  const target=alias??(redirect?catalogue.byId.get(redirect.target)?.path:null)??path;
  const page=catalogue.paths.get(target);
  if(!page||!livePage(page)||page.id==='/error404'){
    if(/^\/events\/[1-9]\d{0,17}$/.test(target)){
      return eventIds===null?{state:'temporary',detail:'Public event feed unavailable'}:
        eventIds.has(target.slice(8))?{state:'ok',detail:'Public event'}:{state:'broken',detail:'Public event missing'};
    }
    if(knownAsset(target))return {state:'ok',detail:'Site resource'};
    return {state:'broken',detail:'Page missing'};
  }
  if(url.hash&&anchors.has(target)){
    let id;
    try{id=decodeURIComponent(url.hash.slice(1));}catch{id=url.hash.slice(1);}
    if(!anchors.get(target).has(id))return {state:'broken',detail:'Page anchor missing'};
  }
  return {state:'ok',detail:target!==path?'Redirect':'Published page'};
}

export function linkChecker({store,published,render,knownAsset,getEvents,external}){
  let activeToken,stopped=false;
  async function scan(token,offset){
    const snapshot=published();
    const events=await getEvents();
    if(stopped)return;
    const visibleEvents=pageEvents(events);
    const eventIds=getEvents.ready?new Set([...visibleEvents.upcoming,...visibleEvents.past].map(item=>item.id)):null;
    const {links,anchors}=collect(snapshot,render,visibleEvents);
    const results=[],outgoing=[];
    for(const [href,sources] of links){
      const url=new URL(href);
      const diagnostic=new URL(url);
      diagnostic.search='';
      const item={url:diagnostic.href,pages:[...sources].slice(0,40)};
      if(internal.has(url.origin))results.push({...item,...checkInternal(url,snapshot.catalogue,anchors,store,knownAsset,eventIds)});
      else outgoing.push({item,href});
    }
    const start=offset<outgoing.length?offset:0;
    const selected=external?outgoing.slice(start,start+80):[];
    const pending=[...selected];
    const busyHosts=new Set();
    async function check(){
      while(pending.length&&!stopped){
        const index=pending.findIndex(({href})=>!busyHosts.has(new URL(href).hostname));
        if(index<0){await sleep(100);continue;}
        const [{item,href}]=pending.splice(index,1);
        const host=new URL(href).hostname;
        busyHosts.add(host);
        try{results.push({...item,...await checkExternal(href)});}
        finally{busyHosts.delete(host);}
      }
    }
    await Promise.all(Array.from({length:4},check));
    const next=external&&start+selected.length<outgoing.length?start+selected.length:0;
    if(stopped)return;
    store.completeLinkScan(token,{results:results.filter(item=>item.state!=='ok').slice(0,250),checked:results.length,
      externalChecked:selected.length,externalTotal:outgoing.length,revision:snapshot.id},next);
  }
  return {
    status:()=>store.linkScan(),
    start(scheduled=false){
      if(stopped||activeToken)return false;
      const token=randomUUID(),record=store.claimLinkScan(token,scheduled);
      if(!record)return false;
      activeToken=token;
      setImmediate(()=>{void scan(token,record.cursor).catch(error=>{
        console.error('Website link scan failed:',error.code??error.name);
        if(!stopped)store.failLinkScan(token);
      }).finally(()=>{activeToken=undefined;});});
      return true;
    },
    stop(){
      stopped=true;
      if(activeToken)store.failLinkScan(activeToken);
    }
  };
}
