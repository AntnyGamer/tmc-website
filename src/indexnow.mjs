import {createHash} from 'node:crypto';
import {readFile,writeFile,rename} from 'node:fs/promises';
export const digest=value=>createHash('sha256').update(value).digest('hex');
function changedUrls(previous,current){
  return [...new Set([...Object.keys(previous),...Object.keys(current)])].filter(url=>previous[url]!==current[url]);
}
export function indexNowWorker({origin,key,stateFile,snapshot,fetcher=fetch}){
  return async()=>{
    let previous={};
    try{previous=JSON.parse(await readFile(stateFile,'utf8'));if(!previous||Array.isArray(previous)||typeof previous!=='object'||Object.entries(previous).some(([url,value])=>!(url===origin||url.startsWith(origin+'/'))||typeof value!=='string'))throw new SyntaxError('Invalid IndexNow state');}catch(error){if(error.code!=='ENOENT'&&!(error instanceof SyntaxError))throw error;previous={};}
    const current=await snapshot(previous);
    const urls=changedUrls(previous,current);
    for(let i=0;i<urls.length;i+=10000){
      const response=await fetcher('https://api.indexnow.org/indexnow',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json'},body:JSON.stringify({host:new URL(origin).host,key,keyLocation:origin+'/'+key+'.txt',urlList:urls.slice(i,i+10000)})});
      await response.body?.cancel().catch(()=>{});
      if(![200,202].includes(response.status))throw Error('IndexNow HTTP '+response.status);
    }
    if(urls.length){await writeFile(stateFile+'.tmp',JSON.stringify(current),{mode:0o600});await rename(stateFile+'.tmp',stateFile);}
  };
}
