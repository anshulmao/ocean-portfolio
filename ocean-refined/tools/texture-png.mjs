// Lossless PNG for Node's stand-in canvas. The old export used unfiltered
// RGBA rows: on a rig's large flat fields that still gave Deflate many
// unrelated literal colours. Pick reversible PNG predictors row by row,
// and omit the alpha channel only when every source pixel is opaque.
import {deflateSync} from 'node:zlib';

const CRC_TABLE=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc(bytes){let c=0xffffffff;for(const b of bytes)c=CRC_TABLE[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0;}
function chunk(type,data){
  const out=Buffer.allocUnsafe(12+data.length);out.writeUInt32BE(data.length,0);out.write(type,4,4,'ascii');data.copy(out,8);
  out.writeUInt32BE(crc(out.subarray(4,8+data.length)),8+data.length);return out;
}
function paeth(a,b,c){
  const p=a+b-c,l=Math.abs(p-a),u=Math.abs(p-b),d=Math.abs(p-c);
  return l<=u&&l<=d?a:u<=d?b:c;
}
function readRow(data,y,width,bpp,row){
  const start=y*width*4;
  if(bpp===4){row.set(data.subarray(start,start+row.length));return;}
  for(let x=0,k=start,j=0;x<width;x++,k+=4){row[j++]=data[k];row[j++]=data[k+1];row[j++]=data[k+2];}
}
export function texturePNG(width,height,rgba){
  let opaque=true;for(let i=3;i<rgba.length;i+=4)if(rgba[i]!==255){opaque=false;break;}
  const channels=opaque?3:4,stride=width*channels;
  let row=new Uint8Array(stride),previous=new Uint8Array(stride);
  const filters=Array.from({length:5},()=>new Uint8Array(stride)),scores=new Float64Array(5);
  const filtered=Buffer.allocUnsafe((stride+1)*height),raw=Buffer.allocUnsafe(filtered.length);
  for(let y=0;y<height;y++){
    readRow(rgba,y,width,channels,row);scores.fill(0);
    for(let i=0;i<stride;i++){
      const value=row[i],a=i>=channels?row[i-channels]:0,b=previous[i],c=i>=channels?previous[i-channels]:0;
      filters[0][i]=value;filters[1][i]=value-a;filters[2][i]=value-b;filters[3][i]=value-((a+b)>>1);filters[4][i]=value-paeth(a,b,c);
      for(let f=0;f<5;f++){const v=filters[f][i];scores[f]+=Math.min(v,256-v);}
    }
    let best=0;for(let f=1;f<5;f++)if(scores[f]<scores[best])best=f;
    const offset=y*(stride+1);filtered[offset]=best;filtered.set(filters[best],offset+1);raw[offset]=0;raw.set(row,offset+1);
    [previous,row]=[row,previous];
  }
  const packed=deflateSync(filtered,{level:9}),plain=deflateSync(raw,{level:9});
  const header=Buffer.alloc(13);header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header.set([8,opaque?2:6,0,0,0],8);
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',packed.length<plain.length?packed:plain),chunk('IEND',Buffer.alloc(0))]);
}
