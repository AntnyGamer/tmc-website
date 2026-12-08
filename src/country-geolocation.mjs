import { readFile, stat } from 'node:fs/promises';
import { isIP } from 'node:net';
import { Reader } from 'mmdb-lib';

const monthWindow=62*86400_000;
const refreshInterval=60*60_000;
const acceptableSize=24*1024*1024;

function fresh(db,now=Date.now()){
  const age=now-Number(db.metadata.buildEpoch);
  return Number.isFinite(age)&&age>=-86400_000&&age<=monthWindow;
}

export function countryDatabase(bytes){
  const reader=new Reader(bytes);
  if(!/^DBIP-Country-Lite$/i.test(reader.metadata.databaseType)||!fresh(reader)){
    throw Error('The country database is invalid or stale.');
  }
  return reader;
}

export async function loadCountryLookup(file){
  let reader;
  let modified;
  async function refresh(){
    try{
      const fileInfo=await stat(file);
      if(!fileInfo.isFile()||fileInfo.size>acceptableSize)throw Error('Invalid country database size');
      if(fileInfo.mtimeMs===modified)return;
      reader=countryDatabase(await readFile(file));
      modified=fileInfo.mtimeMs;
    }catch{
      if(!reader||!fresh(reader))reader=undefined;
      console.error('Country lookup update unavailable; unknown visitors require consent.');
    }
  }
  await refresh();
  setInterval(refresh,refreshInterval).unref();
  return address=>{
    if(!reader||!fresh(reader)||!isIP(address??''))return undefined;
    return reader.get(address)?.country?.iso_code;
  };
}
