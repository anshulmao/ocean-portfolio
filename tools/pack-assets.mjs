import fs from 'node:fs/promises';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import sharp from 'sharp';
import {GLTFLoader} from '../ocean-refined/vendor/GLTFLoader.js';
import {VISITORS} from '../ocean-refined/user-creature-routes.js';

// Writes the packs the published page reads (ocean-refined/pack.js says what a pack is, ocean-refined/model-pack.js what is
// kept of a creature). A model a pack cannot hold exactly as described there stops the build.

/** A pack of whole files ({name: bytes}) and, when given, more of a header whose data is already in `data`. */
export function writePack(files,header={},data=[]){
  const parts=[...data];let end=parts.reduce((sum,part)=>sum+part.length,0);const names={};
  for(const [name,bytes] of Object.entries(files)){names[name]=[end,bytes.length];parts.push(bytes);end+=bytes.length;}
  const text=Buffer.from(JSON.stringify({files:names,...header})),size=Buffer.alloc(4);size.writeUInt32LE(text.length);
  return Buffer.concat([size,text,...parts]);
}

/** A GLB as the page's own loader reads it, its picture left as the file's bytes (texture.image.bytes). */
let reading=0,decode;
export async function readModel(glb){
  globalThis.self??=globalThis;
  // The loader takes its pictures from a global. Models are read several at a time: the first puts ours in its place, and
  // only the last to finish puts the old one back, or the others would be left without.
  if(!reading++){decode=globalThis.createImageBitmap;globalThis.createImageBitmap=async blob=>({bytes:Buffer.from(await blob.arrayBuffer()),type:blob.type});}
  try{return await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.length),'');}finally{if(!--reading)globalThis.createImageBitmap=decode;}
}

// Differences between neighbours, the low bytes of them all and then the high bytes: what gzip packs best.
function steps(columns){
  const size=columns.reduce((sum,column)=>sum+column.length,0),bytes=Buffer.alloc(size*2);let at=0;
  for(const column of columns){let last=0;for(const value of column){const step=value-last&65535;bytes[at]=step&255;bytes[at+++size]=step>>8;last=value;}}
  return bytes;
}
const need=(id,holds,what)=>{if(!holds)throw Error(`${id}: ${what}`);};

/** One creature: what the header says of it and the bytes it points into. */
export async function packCreature(id,glb){
  const {scene,animations}=await readModel(glb),nodes=[];scene.traverse(node=>nodes.push(node));
  const meshes=nodes.filter(node=>node.isMesh),mesh=meshes[0];need(id,meshes.length===1&&mesh.isSkinnedMesh&&!Array.isArray(mesh.material),'one skinned mesh with one material expected');
  const {position,normal,uv,skinIndex,skinWeight,...others}=mesh.geometry.attributes,total=position.count;
  need(id,normal&&!Object.keys(others).length&&!mesh.geometry.index&&!Object.keys(mesh.geometry.morphAttributes).length,'corners of separate triangles expected, without other attributes');
  // The page shades flat, from the drawn triangle: a corner's own normal is not used, and without it corners can be shared.
  const seen=new Map(),kept=[],index=[];
  for(let i=0;i<total;i++){
    const key=[position,uv,skinIndex,skinWeight].map(({array,itemSize})=>array.subarray(i*itemSize,i*itemSize+itemSize).join()).join();
    let at=seen.get(key);if(at===undefined){seen.set(key,at=kept.length);kept.push(i);}index.push(at);
  }
  need(id,kept.length<65536,'too many corners');
  const low=[0,1,2].map(c=>Infinity),high=[0,1,2].map(c=>-Infinity);for(let i=0;i<total;i++)for(let c=0;c<3;c++){const v=position.array[i*3+c];low[c]=Math.min(low[c],v);high[c]=Math.max(high[c],v);}
  const column=(attribute,c,offset=0,scale=1)=>kept.map(i=>{const v=(attribute.array[i*attribute.itemSize+c]-offset)/scale;need(id,v>=-1e-6&&v<=1+1e-6,'value outside its range');return Math.round(Math.min(1,Math.max(0,v))*65535);});
  const columns=[...[0,1,2].map(c=>column(position,c,low[c],high[c]-low[c]||1)),column(uv,0),column(uv,1),...[0,1,2,3].map(c=>column(skinWeight,c)),index];
  const joints=Buffer.from([0,1,2,3].flatMap(c=>kept.map(i=>{const joint=skinIndex.array[i*4+c];need(id,joint<256,'too many joints');return joint;})));

  const floats=mesh.skeleton.boneInverses.flatMap(matrix=>matrix.elements);need(id,mesh.bindMatrix.equals(mesh.bindMatrix.clone().identity()),'the mesh is not bound where it stands');
  const clips=animations.map(({name,tracks})=>{
    const times=tracks[0].times,keys=times.length,seconds=times[keys-1];
    need(id,keys>1&&times.every((time,i)=>Math.abs(time-i/(keys-1)*seconds)<=1e-6*seconds),`${name}: keys are not evenly spaced from 0`);
    return {name,keys,seconds,tracks:tracks.map(track=>{
      const dot=track.name.lastIndexOf('.'),at=nodes.findIndex(node=>node.name===track.name.slice(0,dot)),property=track.name.slice(dot+1),turns=property==='quaternion',size=turns?4:3;
      need(id,at>=0&&track.times.length===keys&&track.times.every((time,i)=>time===times[i])&&track.values.length===keys*size&&['quaternion','position','scale'].includes(property)&&track.getInterpolation()===2301,`${name}: ${track.name} is not a plain track of the clip`);
      if(turns)for(let c=0;c<4;c++)columns.push(Array.from({length:keys},(_,i)=>Math.round(track.values[i*4+c]*32767)));else floats.push(...track.values);
      return [at,property];
    })};
  });

  const {map,name,roughness,metalness}=mesh.material,{data,info}=await sharp(map.image.bytes).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const skin=await sharp(data,{raw:info}).webp({lossless:true,effort:6}).toBuffer();
  need(id,data.equals(await sharp(skin).removeAlpha().raw().toBuffer()),'the picture changed');
  need(id,map.wrapS===map.wrapT,'one wrap for both directions expected');
  const kind=node=>node.isSkinnedMesh?'mesh':node.isBone?'bone':node.isGroup?'group':'node';
  return {skin,steps:steps(columns),joints,floats:Buffer.from(Float32Array.from(floats).buffer),
    says:{corners:kept.length,triangles:total/3,low,high,wrap:map.wrapS,texture:map.name,material:{name,roughness,metalness},bones:mesh.skeleton.bones.map(bone=>nodes.indexOf(bone)),
      nodes:nodes.map(node=>[kind(node),nodes.indexOf(node.parent),node.name,node.position.toArray(),node.quaternion.toArray(),node.scale.toArray(),node.userData]),clips}};
}

/** The two model packs, from the folders of the exported creatures and of the corals: {reef, visitors}. */
export async function packModels({creatureSet,coralSet}){
  const creatures=await fs.readFile(path.join(creatureSet,'manifest.json')),corals=await fs.readFile(path.join(coralSet,'manifest.json')),{creatures:species,faceted}=JSON.parse(creatures);
  if(!faceted)throw Error('The creature set is not the studio\'s faceted export');
  // The giant moray is drawn with a sculpt of its own (moray-resident.js), so its file is never asked for.
  const wanted=species.filter(({id})=>id!=='giant-moray'),packed=await Promise.all(wanted.map(async({id,file})=>[id,await packCreature(id,await fs.readFile(path.join(creatureSet,file)))]));
  const pack=(ids,files)=>{
    const models={},data=[],skins=new Map();let end=0;const add=bytes=>{const at=[end,bytes.length];data.push(bytes);end+=bytes.length;return at;};
    for(const [id,{says,skin,...parts}] of packed.filter(([id])=>ids(id))){
      const key=skin.toString('base64');if(!skins.has(key))skins.set(key,add(skin));
      models[id]={...says,skin:skins.get(key),...Object.fromEntries(Object.entries(parts).map(([name,bytes])=>[name,add(bytes)]))};
    }
    return writePack(files,{models},data);
  };
  const files={'creature-set/manifest.json':creatures,'coral-set/manifest.json':corals};
  for(const {file} of JSON.parse(corals).corals)files['coral-set/'+file]=await fs.readFile(path.join(coralSet,file));
  return {reef:pack(id=>!VISITORS.has(id),files),visitors:pack(id=>VISITORS.has(id),{})};
}

export async function writeZipped(file,bytes){await fs.writeFile(file,bytes);await fs.writeFile(file+'.gz',gzipSync(bytes,{level:9}));}
