import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { statSync } from 'node:fs';
import { mkdir, readFile, unlink, link, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import {validateFont} from './fonts.mjs';

const exec=promisify(execFile);
const uploadName=/^[a-f0-9]{64}\.(?:webp|mp4|woff2)$/;
const derivative=/^([a-f0-9]{64})\.(360|720|1440)\.webp$/;
const images=new Map([['image/png','png'],['image/jpeg','jpeg'],['image/webp','webp'],['image/avif','heif']]);
const limit=22*1024*1024;
const fail=(message,status=400)=>Object.assign(Error(message),{status});
export const uploadLimit=limit;

export function ownerFile(file) {
  if(typeof file!=='string')return null;
  if(uploadName.test(file))return file;
  const match=file.match(derivative);
  return match?match[1]+'.webp':null;
}

export function referencedUploads(value) {
  const names=new Set();
  function collect(item) {
    if(typeof item==='string'&&item.startsWith('/uploads/')) {
      const owner=ownerFile(item.slice(9));
      if(owner)names.add(owner);
    } else if(item&&typeof item==='object'){
      for(const child of Object.values(item))collect(child);
    }
  }
  collect(value);
  return names;
}

function displayName(name) {
  return String(name??'').trim().replace(/[\x00-\x1f\x7f/\\]/g,'').slice(0,120)||'Uploaded media';
}
async function put(directory,name,bytes){
  const temp=join(directory,'.'+randomUUID()+'.tmp');
  await writeFile(temp,bytes,{mode:0o600,flag:'wx'});
  try { await link(temp,join(directory,name)); return true; }
  catch(error){if(error.code!=='EEXIST')throw error; return false;}
  finally{await unlink(temp);}
}

export function mediaLibrary(directory,store,manifest,generated){
  let busy=false;
  const bundled=Object.entries(manifest).map(([file,meta])=>({
    file,name:file,kind:file.endsWith('.mp4')?'video':'image',width:generated[file]?.width??null,height:generated[file]?.height??null,
    bytes:meta.bytes??statSync(new URL('../public/media/'+encodeURIComponent(file),import.meta.url),{throwIfNoEntry:false})?.size??null,
    alt:'',bundled:true,path:'/media/'+file,thumbnail:'/media/'+(generated[file]?.sizes?.[0]?.[0]??file)
  }));
  function record(file){
    const owner=directory&&ownerFile(file);
    return owner?store.mediaItem(owner):null;
  }
  return {
    directory,
    enabled:Boolean(directory),
    record,
    files(){return [...bundled,...store.mediaList().map(item=>({...item,path:'/uploads/'+item.file,thumbnail:'/uploads/'+(item.sizes?.[0]?.[0]??item.file)}))];},
    variants(){return Object.fromEntries(store.mediaList().filter(item=>item.kind==='image').map(item=>[item.file,{width:item.width,height:item.height,sizes:item.sizes}]));},
    isImage(path){
      if(path?.startsWith('/media/'))return Object.hasOwn(manifest,path.slice(7))&&!path.endsWith('.mp4');
      if(path?.startsWith('/uploads/')){const item=record(path.slice(9));return item?.kind==='image'&&!item.archived;}
      return false;
    },
    isVideo(path) {
      if(path?.startsWith('/media/'))return Object.hasOwn(manifest,path.slice(7))&&path.endsWith('.mp4');
      const item=path?.startsWith('/uploads/')&&record(path.slice(9));
      return item?.kind==='video'&&!item.archived;
    },
    isFont(path){
      const item=path?.startsWith('/uploads/')&&record(path.slice(9));
      return item?.kind==='font'&&!item.archived;
    },
    async upload(bytes,kind,name) {
      if(!directory)throw fail('Uploads are unavailable in this environment.',503);
      if(!Buffer.isBuffer(bytes)||bytes.length===0||bytes.length>limit)throw fail('Choose a supported file under 22 MB.',413);
      if(!images.has(kind)&&!['video/mp4','font/woff2'].includes(kind))throw fail('Use JPEG, PNG, WebP, AVIF, MP4, or WOFF2.',415);
      if(busy)throw fail('Another upload is processing. Retry in a moment.',429);
      busy=true;
      let temporary;
      const created=[];
      try {
        await mkdir(directory,{recursive:true,mode:0o700});
        const hash=createHash('sha256').update(bytes).digest('hex');
        const video=kind==='video/mp4';
        const font=kind==='font/woff2';
        const file=hash+(font?'.woff2':video?'.mp4':'.webp');
        const existing=store.mediaItem(file);
        if(existing&&!existing.archived)return existing;
        let output=bytes, width, height, sizes=[];
        if(font){
          await validateFont(bytes).catch(error=>{throw fail(error.message,415);});
          width=height=0;
        }else if(video){
          if(bytes.length<32||bytes.toString('ascii',4,8)!=='ftyp')throw fail('The video is not a valid MP4.',415);
          temporary=join(directory,'.'+randomUUID()+'.mp4');
          await writeFile(temporary,bytes,{mode:0o600,flag:'wx'});
          try{
            const probe=await exec('ffprobe',['-v','error','-protocol_whitelist','file','-f','mov','-enable_drefs','0','-use_absolute_path','0','-select_streams','v:0','-show_entries',
              'stream=codec_name,width,height:format=format_name,duration','-of','json',temporary],{timeout:10000,maxBuffer:128*1024,windowsHide:true});
            const videoInfo=JSON.parse(probe.stdout).streams?.[0];
            if(!videoInfo||videoInfo.codec_name!=='h264'||!videoInfo.width||!videoInfo.height||
              videoInfo.width>3840||videoInfo.height>2160)throw fail('Use an H.264 MP4 video up to 3840 × 2160.',415);
            ({width,height}=videoInfo);
          }catch(error){throw error.status?error:fail(error.code==='ENOENT'?'Video verification is unavailable.':'The video could not be verified.',error.code==='ENOENT'?503:415);}
        }else{
          try {
            const pipeline=sharp(bytes,{limitInputPixels:32_000_000,failOn:'error'});
            const metadata=await pipeline.metadata();
            if(metadata.format!==images.get(kind))throw fail('The image bytes do not match the file type.',415);
            const resized=await pipeline.autoOrient().resize({width:2560,height:2560,fit:'inside',withoutEnlargement:true})
              .webp({quality:86}).toBuffer({resolveWithObject:true});
            output=resized.data;
            ({width,height}=resized.info);
            for(const size of [360,720,1440].filter(size=>size<width*.93)){
              const variant=hash+'.'+size+'.webp';
              if(await put(directory,variant,await sharp(output).resize({width:size}).webp({quality:81}).toBuffer()))created.push(variant);
              sizes.push([variant,size]);
            }
          } catch(error){throw error.status?error:fail('The image could not be decoded safely.',415);}
        }
        if(await put(directory,file,output))created.push(file);
        return store.saveMedia({file,name:displayName(name),kind:font?'font':video?'video':'image',width,height,sizes,bytes:(await stat(join(directory,file))).size,alt:''});
      }catch(error){
        for(const name of created)await unlink(join(directory,name)).catch(()=>{});
        throw error;
      }finally{
        try{if(temporary)await unlink(temporary).catch(()=>{});}finally{busy=false;}
      }
    },
    async crop(source,box){
      if(!directory)throw fail('Cropped uploads are unavailable in this environment.',503);
      if(!this.isImage(source))throw fail('Select an available image.',404);
      if(source.endsWith('.svg')||source.endsWith('.gif'))throw fail('Cropping is available for still bitmap images.',415);
      const name=source.split('/').at(-1);
      const file=source.startsWith('/uploads/')?join(directory,name):new URL('../public/media/'+encodeURIComponent(name),import.meta.url);
      try{
        const input=await readFile(file);
        const {data,info}=await sharp(input,{limitInputPixels:32_000_000}).autoOrient().raw().toBuffer({resolveWithObject:true});
        const left=Math.floor(info.width*box.x/100),top=Math.floor(info.height*box.y/100);
        const width=Math.max(1,Math.floor(info.width*(box.x+box.w)/100)-left);
        const height=Math.max(1,Math.floor(info.height*(box.y+box.h)/100)-top);
        const bytes=await sharp(data,{raw:info}).extract({left,top,width,height}).webp({quality:91}).toBuffer();
        return await this.upload(bytes,'image/webp','Crop of '+(record(name)?.name??name));
      }catch(error){throw error.status?error:fail('The image could not be cropped.',415);}
    },
    update(file, properties) {
      if(!uploadName.test(file)||!record(file))throw fail('Uploaded asset not found.',404);
      if(properties.archived&&store.usesMedia(file))throw fail('This asset is used by a draft or a retained publication.',409);
      return store.updateMedia(file,{...properties,name:displayName(properties.name)});
    }
  };
}
