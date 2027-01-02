import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, mkdtemp, open, readFile, readlink, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { backup, DatabaseSync } from 'node:sqlite';

const require=createRequire(import.meta.url);
const group=process.env.TMC_BACKUP_REHEARSAL==='true'?'tmc_website_rehearsal':
  process.env.TMC_BACKUP_MODE==='production'?'tmc_website':'tmc_website_preview';
async function driveConnection(){
  const api=require(process.env.TMC_BACKUP_DRIVE_HELPER || '/opt/tmc-website-backup/backup-drive.cjs');
  const credentials=JSON.parse(await readFile(join(process.env.CREDENTIALS_DIRECTORY,'drive-auth'),'utf8'));
  const options={credentials,folder:process.env.BACKUP_DRIVE_FOLDER};
  return {
    upload:values=>api.uploadBackup({...options,...values}),
    download:(id,database)=>api.downloadBackup({...options,id,database})
  };
}
const objectGroup='tmc_website_object';
const chunkSize=8*1024*1024;
const uploadFile=/^[a-f0-9]{64}(?:(?:\.(?:360|720|1440))?\.(?:webp|mp4)|\.woff2)$/;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const releasePattern=/^[a-f0-9]{7,40}$/;
const driveId=/^[A-Za-z0-9_-]{10,120}$/;
const checksumPattern=/^[a-f0-9]{64}$/;
const manifestPath=/^(?:website\.sqlite|site-service\.conf|site-env\.conf|bundled-media\.tar|uploads\/[a-f0-9]{64}(?:(?:\.(?:360|720|1440))?\.(?:webp|mp4)|\.woff2))$/;

function gpg(home,args,input){
  const result=spawnSync('gpg',['--no-options','--batch','--homedir',home,...args],{
    input,maxBuffer:20*1024*1024,timeout:30_000,windowsHide:true
  });
  if(result.status!==0)throw Error('GPG encryption or decryption failed');
  return result.stdout;
}
function snapshotRows(file){
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('SQLite integrity verification failed');
    const mediaTable=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='uploaded_media'").get();
    const rows=mediaTable?db.prepare('SELECT file,sizes FROM uploaded_media').all():[];
    const uploads=rows.flatMap(row=>
      [row.file,...JSON.parse(row.sizes).map(([name])=>name)]);
    if(!uploads.every(name=>uploadFile.test(name)))throw Error('Invalid upload name in backup database');
    return {uploads,revision:db.prepare('SELECT revision_id FROM publication WHERE id=1').get().revision_id??0};
  }finally{db.close();}
}
async function sourceCopies(source,target){
  const db=new DatabaseSync(source,{readOnly:true});
  try { await backup(db,target); } finally {db.close();}
  return snapshotRows(target);
}
async function fileObjects(path,home,recipient,counts,drive,compress=false){
  const parts=[];
  const args=['--trust-model','always','--compress-algo',compress?'zlib':'none','--recipient',recipient,'--encrypt'];
  for await(const bytes of createReadStream(path,{highWaterMark:chunkSize})){
    const checksum=digest(bytes);
    const objectKey=digest(recipient.toUpperCase()+':'+checksum);
    const encrypt=()=>gpg(home,args,bytes);
    const item=await drive.upload({database:objectGroup,bytes:encrypt,objectKey});
    counts[item.reused?'reused':'uploaded']++;
    parts.push({id:item.id,sha256:checksum,size:bytes.length});
  }
  return parts;
}
async function includeFile(sources,path,name,optional=false){
  if(!path)return;
  try { await copyFile(path,join(sources.directory,name)); }
  catch(error){if(optional&&error.code==='ENOENT')return;throw error;}
  sources.files.set(name,join(sources.directory,name));
}
async function save(source,releaseDirectory,config,serviceFile,statusDirectory){
  if(!source||!releaseDirectory||!statusDirectory)throw Error('SQLite source, release and status directories are required');
  const drive=await driveConnection();
  const directory=await mkdtemp(join(tmpdir(),'tmc-website-backup-'));
  try{
    const home=join(directory,'gpg');
    await mkdir(home,{mode:0o700});
    const recipient=(await readFile(process.env.TMC_BACKUP_RECIPIENT || '/etc/tmc-backup/recipient','utf8')).trim();
    if(!/^[a-f0-9]{40}$/i.test(recipient))throw Error('Invalid recovery key fingerprint');
    await readFile(process.env.TMC_BACKUP_PUBLIC_KEY || '/etc/tmc-backup/recovery-public.asc')
      .then(key=>gpg(home,['--import'],key));
    const sqlite=join(directory,'website.sqlite');
    const {uploads,revision}=await sourceCopies(source,sqlite);
    const release=basename(await readlink(releaseDirectory));
    if(!releasePattern.test(release))throw Error('Invalid website release reference');
    const sources={directory,files:new Map([['website.sqlite',sqlite]])};
    await includeFile(sources,config,'site-env.conf',true);
    await includeFile(sources,serviceFile,'site-service.conf');
    if(process.env.TMC_BACKUP_MEDIA_ARCHIVE)sources.files.set('bundled-media.tar',process.env.TMC_BACKUP_MEDIA_ARCHIVE);
    for(const file of new Set(uploads))sources.files.set('uploads/'+file,join(dirname(source),'uploads',file));
    const files=[];
    const counts={uploaded:0,reused:0};
    for(const [name,path] of sources.files){
      files.push({name,parts:await fileObjects(path,home,recipient,counts,drive,name==='website.sqlite')});
    }
    const data=JSON.stringify({version:1,createdAt:new Date().toISOString(),release,revision,files});
    const encrypted=gpg(home,['--trust-model','always','--recipient',recipient,'--encrypt'],Buffer.from(data));
    const result=await drive.upload({database:group,bytes:encrypted,snapshotKey:recipient.toLowerCase()});
    if(group!=='tmc_website_rehearsal'){
      const marker=join(statusDirectory,'latest.next');
      await writeFile(marker,JSON.stringify({id:result.id,createdAt:new Date().toISOString(),release,revision})+'\n',{mode:0o600});
      await rename(marker,join(statusDirectory,'latest.json'));
    }
    console.info('Verified off-site website snapshot '+result.id+' at release '+release+' and revision '+revision+
      ' with '+counts.uploaded+' chunks uploaded and '+counts.reused+' reused');
  }finally{await rm(directory,{recursive:true,force:true});}
}
function recoveryHome(){
  const home=process.env.TMC_BACKUP_GPG_HOME;
  if(!home)throw Error('Set TMC_BACKUP_GPG_HOME to the private recovery GPG home');
  return home;
}

function unpackManifest(home,encrypted){
  const manifest=JSON.parse(gpg(home,['--decrypt'],encrypted));
  if(manifest.version!==1||!releasePattern.test(manifest.release)||!Number.isSafeInteger(manifest.revision)||
    !Array.isArray(manifest.files)||manifest.files.length>5000)throw Error('Invalid website snapshot manifest');
  const names=manifest.files.map(file=>file.name);
  const validParts=manifest.files.every(file=>Array.isArray(file.parts)&&file.parts.every(part=>
    driveId.test(part.id)&&checksumPattern.test(part.sha256)&&Number.isSafeInteger(part.size)&&part.size>0&&part.size<=chunkSize));
  if(!names.every(name=>manifestPath.test(name))||new Set(names).size!==names.length||!names.includes('website.sqlite')||!validParts){
    throw Error('Invalid website snapshot files');
  }
  return manifest;
}

async function restoreFiles(home,manifest,download,destination){
  const names=new Set(manifest.files.map(file=>file.name));
  const root=resolve(destination);
  await mkdir(root,{mode:0o700});
  await mkdir(join(root,'uploads'),{mode:0o700});
  for(const file of manifest.files){
    const handle=await open(join(root,file.name),'wx',0o600);
    try{
      for(const part of file.parts){
        const ciphertext=await download(part.id);
        const bytes=gpg(home,['--decrypt'],ciphertext);
        if(bytes.length!==part.size||digest(bytes)!==part.sha256)throw Error('Restored chunk checksum mismatch');
        await handle.writeFile(bytes);
      }
    }finally{await handle.close();}
  }
  const restored=snapshotRows(join(root,'website.sqlite'));
  if(restored.revision!==manifest.revision||restored.uploads.some(name=>!names.has('uploads/'+name))){
    throw Error('Restored website state is incomplete');
  }
  console.info('Restored and verified '+manifest.release+' revision '+restored.revision+' with '+restored.uploads.length+' uploaded files');
}

async function restore(id,destination){
  const home=recoveryHome(),drive=await driveConnection();
  await restoreFiles(home,unpackManifest(home,await drive.download(id,group)),id=>drive.download(id,objectGroup),destination);
}
async function encryptedManifest(id,destination){
  const drive=await driveConnection();
  await writeFile(destination,await drive.download(id,group),{flag:'wx',mode:0o600});
}
async function makePlan(manifestFile,planFile){
  const home=recoveryHome(),manifest=unpackManifest(home,await readFile(manifestFile));
  const ids=[...new Set(manifest.files.flatMap(file=>file.parts.map(part=>part.id)))];
  await writeFile(planFile,JSON.stringify(ids)+'\n',{flag:'wx',mode:0o600});
  console.info('Prepared '+ids.length+' encrypted chunk references');
}
async function fetchChunks(planFile,directory){
  const ids=JSON.parse(await readFile(planFile,'utf8'));
  if(!Array.isArray(ids)||ids.length>12000||new Set(ids).size!==ids.length||
    !ids.every(id=>typeof id==='string'&&driveId.test(id)))throw Error('Invalid encrypted chunk references');
  const drive=await driveConnection();
  await mkdir(directory,{mode:0o700});
  for(const id of ids)await writeFile(join(directory,id+'.gpg'),await drive.download(id,objectGroup),{flag:'wx',mode:0o600});
  console.info('Downloaded '+ids.length+' encrypted website chunks');
}
async function restoreOffline(manifestFile,chunks,destination){
  const home=recoveryHome(),manifest=unpackManifest(home,await readFile(manifestFile));
  await restoreFiles(home,manifest,id=>readFile(join(chunks,id+'.gpg')),destination);
}

const [command,...args]=process.argv.slice(2);
try {
  if(command==='backup')await save(...args);
  else if(command==='restore')await restore(...args);
  else if(command==='download-manifest')await encryptedManifest(...args);
  else if(command==='plan')await makePlan(...args);
  else if(command==='fetch-chunks')await fetchChunks(...args);
  else if(command==='restore-offline')await restoreOffline(...args);
  else throw Error('Choose backup, restore, download-manifest, plan, fetch-chunks, or restore-offline');
} catch(error) {
  const safeDetail=typeof error.message==='string'&&/^[A-Z][a-zA-Z0-9 .:'-]{6,150}$/.test(error.message);
  console.error('Website backup operation failed:',error.code||(safeDetail?error.message:error.name));
  process.exitCode=1;
}
