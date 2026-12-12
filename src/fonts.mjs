import {fontAlias} from '../editor/components.js';
import {brotliDecompress} from 'node:zlib';
import {promisify} from 'node:util';
import {z} from 'zod';

const unpack=promisify(brotliDecompress);
const maxDecoded=12*1024*1024;
const maxFile=2*1024*1024;
const tableNames='cmap head hhea hmtx maxp name OS/2 post cvt_ fpgm glyf loca prep CFF_ VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG_ sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'.split(' ');
export const fontPath=z.string().regex(/^\/uploads\/[a-f0-9]{64}\.woff2$/);

export {fontAlias};
export function fontFace(path,base=''){
  return '@font-face{font-family:'+fontAlias(path)+';src:url("'+base+path+'") format("woff2");font-style:normal;font-weight:100 900;font-display:swap}';
}

export async function validateFont(bytes){
  const invalid=()=>{throw Error('Choose a valid single-font WOFF2 file under 2 MB.');};
  if(bytes.length<48||bytes.length>maxFile||bytes.toString('ascii',0,4)!=='wOF2'||
    ![0x10000,0x4f54544f].includes(bytes.readUInt32BE(4))||bytes.readUInt32BE(8)!==bytes.length||
    bytes.readUInt16BE(14)!==0||bytes.readUInt32BE(16)>maxDecoded)invalid();
  const count=bytes.readUInt16BE(12),size=bytes.readUInt32BE(20);
  if(!count||count>96||!size||size>=bytes.length-48)invalid();
  let offset=48,total=0;
  const seen=new Set();
  function base128(){
    let value=0;
    for(let i=0;i<5;i++){
      const next=bytes[offset++];
      if(next===undefined||i===0&&next===0x80||value>0x1ffffff)invalid();
      value=value*128+(next&127);
      if(next<128)return value;
    }
    invalid();
  }
  for(let i=0;i<count;i++){
    const flags=bytes[offset++];
    if(flags===undefined)invalid();
    const index=flags&63,version=flags>>6;
    const name=index===63?bytes.toString('ascii',offset,offset+=4):tableNames[index]?.replace('_',' ');
    if(!name||seen.has(name))invalid();
    seen.add(name);
    const glyph=name==='glyf'||name==='loca';
    if(glyph&&version!==0&&version!==3||!glyph&&version&&!(name==='hmtx'&&version===1))invalid();
    const length=base128();
    const transformed=glyph?version===0:version!==0;
    const packed=transformed?base128():length;
    if(transformed&&name==='loca'&&packed!==0)invalid();
    total+=packed;
    if(total>maxDecoded||length>maxDecoded)invalid();
  }
  if(offset+size>bytes.length||!['head','cmap','maxp','name'].every(table=>seen.has(table)))invalid();
  const decoded=await unpack(bytes.subarray(offset,offset+size),{maxOutputLength:maxDecoded}).catch(invalid);
  if(decoded.length!==total)invalid();
}
