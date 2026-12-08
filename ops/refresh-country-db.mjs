import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { countryDatabase } from '../src/country-geolocation.mjs';

const destination=resolve(process.argv[2]??'/var/lib/tmc-geolocation/country.mmdb');
const directory=dirname(destination);
const today=new Date();
const month=date=>date.toISOString().slice(0,7);
const previous=new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth()-1,1));
const sizeLimit=24*1024*1024;

try{
  const existing=countryDatabase(await readFile(destination));
  if(month(existing.metadata.buildEpoch)===month(today)){
    console.log('The current country database is already in place.');
    process.exit(0);
  }
}catch{
  // A missing, expired, or invalid file is replaced only after validating the download.
}

for(const date of [today,previous]){
  const url='https://download.db-ip.com/free/dbip-country-lite-'+month(date)+'.mmdb.gz';
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(35_000)});
  if(response.status===404){
    await response.body?.cancel();
    continue;
  }
  const length=Number(response.headers.get('content-length'));
  if(!response.ok||length>sizeLimit)throw Error('Country database download failed.');
  const reader=response.body.getReader();
  const chunks=[];
  let size=0;
  try{
    for(let data=await reader.read();!data.done;data=await reader.read()){
      size+=data.value.length;
      if(size>sizeLimit)throw Error('Country database download exceeded its size limit.');
      chunks.push(data.value);
    }
  }finally{
    await reader.cancel();
  }
  const bytes=gunzipSync(Buffer.concat(chunks),{maxOutputLength:sizeLimit});
  const database=countryDatabase(bytes);
  await mkdir(directory,{recursive:true,mode:0o755});
  const pending=destination+'.'+randomUUID()+'.tmp';
  try{
    await writeFile(pending,bytes,{flag:'wx',mode:0o644});
    await rename(pending,destination);
  }finally{
    await rm(pending,{force:true});
  }
  console.log('Installed DB-IP Country Lite dated '+database.metadata.buildEpoch.toISOString().slice(0,10)+'.');
  process.exit(0);
}
throw Error('The current and previous country databases were unavailable.');
