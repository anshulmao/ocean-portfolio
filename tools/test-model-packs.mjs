import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import {AnimationMixer,Vector3} from '../ocean-refined/vendor/three.module.min.js';
import {openPack} from '../ocean-refined/pack.js';
import {packedModel} from '../ocean-refined/model-pack.js';
import {ENCOUNTERS,VISITORS} from '../ocean-refined/user-creature-routes.js';
import {packCreature,readModel,writePack} from './pack-assets.mjs';

// What a pack gives the page against what the page's own loader makes of the model's GLB. The tree, the names, the
// material, the order of the triangles, the bind pose, the moves and every pixel of the skin are the same. Positions,
// texture coordinates, weights and turns are within a step of sixteen bits, and no corner of a swimming animal is further
// from where it was than a five-thousandth of the animal's length.
const read=async(pack,id)=>{const decode=globalThis.createImageBitmap;globalThis.createImageBitmap=async blob=>({bytes:Buffer.from(await blob.arrayBuffer())});try{return await packedModel(pack,id);}finally{globalThis.createImageBitmap=decode;}};
const pixels=bytes=>sharp(bytes).removeAlpha().raw().toBuffer({resolveWithObject:true});
export async function compareModel(id,glb,pack){
  const was=await readModel(glb),is=await read(pack,id),tree=scene=>{const list=[];scene.traverse(node=>list.push(node));return list;},before=tree(was.scene),after=tree(is.scene);
  const face=node=>[node.type,node.name,node.parent?.name??'',node.position.toArray(),node.quaternion.toArray(),node.scale.toArray(),node.userData,node.visible];
  assert.deepEqual(after.map(face),before.map(face),`${id}: the tree changed`);
  const [a,b]=[before,after].map(list=>list.find(node=>node.isSkinnedMesh)),near=(x,y,limit,what)=>{let worst=0;for(let i=0;i<x.length;i++)worst=Math.max(worst,Math.abs(x[i]-y[i]));assert.ok(worst<=limit&&x.length===y.length,`${id}: ${what} off by ${worst}, more than ${limit}`);};
  const corners=(mesh,name)=>{const at=mesh.geometry.getAttribute(name),index=mesh.geometry.index,out=[];for(let i=0;i<(index?.count??at.count);i++)for(let k=0;k<at.itemSize;k++)out.push(at.getComponent(index?index.getX(i):i,k));return out;};
  const [p,q]=[a,b].map(mesh=>corners(mesh,'position'));for(let c=0;c<3;c++){const x=p.filter((_,i)=>i%3===c),y=q.filter((_,i)=>i%3===c),lows=x.reduce((m,v)=>Math.min(m,v),Infinity),highs=x.reduce((m,v)=>Math.max(m,v),-Infinity);near(x,y,(highs-lows)/65535,'a corner');}
  near(corners(a,'uv'),corners(b,'uv'),1/65535,'a texture coordinate');near(corners(a,'skinIndex'),corners(b,'skinIndex'),0,'a joint');near(corners(a,'skinWeight'),corners(b,'skinWeight'),2/65535,'a weight');
  assert.deepEqual(b.skeleton.bones.map(bone=>bone.name),a.skeleton.bones.map(bone=>bone.name));near(a.skeleton.boneInverses.flatMap(m=>m.elements),b.skeleton.boneInverses.flatMap(m=>m.elements),0,'the bind pose');
  const bare=material=>{const copy=material.clone();copy.map=null;const {uuid,...rest}=copy.toJSON();return rest;},looks=map=>({...map,uuid:0,source:0,_listeners:0,userData:0});
  assert.deepEqual(bare(b.material),bare(a.material),`${id}: the material changed`);assert.deepEqual(looks(b.material.map),looks(a.material.map),`${id}: the texture is sampled differently`);
  const [skin,packed]=await Promise.all([a,b].map(mesh=>pixels(mesh.material.map.image.bytes)));assert.deepEqual(packed.info,skin.info);assert.ok(packed.data.equals(skin.data),`${id}: the skin changed`);

  assert.deepEqual(is.animations.map(clip=>[clip.name,clip.duration,clip.tracks.map(track=>[track.name,track.constructor.name,track.getInterpolation()])]),was.animations.map(clip=>[clip.name,clip.duration,clip.tracks.map(track=>[track.name,track.constructor.name,track.getInterpolation()])]),`${id}: the clips changed`);
  let drift=0;const size=new Vector3();a.geometry.computeBoundingBox();const length=a.geometry.boundingBox.getSize(size).length(),u=new Vector3(),v=new Vector3();
  const pose=({scene,animations},n,share)=>{const mixer=new AnimationMixer(scene);mixer.clipAction(animations[n]).play();mixer.setTime(animations[n].duration*share);scene.updateMatrixWorld(true);return mixer;};
  for(const [n,clip] of was.animations.entries()){
    for(const [t,track] of clip.tracks.entries()){const other=is.animations[n].tracks[t];near(track.times,other.times,1e-6*clip.duration,`${clip.name} times`);near(track.values,other.values,track.name.endsWith('.quaternion')?1/32767:0,`${clip.name} ${track.name}`);}
    for(const share of [.23,.71]){
      const mixers=[was,is].map(model=>pose(model,n,share)),index=b.geometry.index;
      for(let i=0;i<index.count;i+=31){a.getVertexPosition(i,u);b.getVertexPosition(index.getX(i),v);drift=Math.max(drift,u.distanceTo(v));}
      for(const mixer of mixers)mixer.stopAllAction();
    }
  }
  assert.ok(drift<=length/5000,`${id}: a corner drifts ${drift} m from where it was, of a length of ${length} m`);
  return drift;
}
/** Every creature of the published packs, against the GLBs they were made from. */
export async function comparePacks(packs,folder){
  const {creatures}=JSON.parse(await fs.readFile(path.join(folder,'manifest.json'))),ids=creatures.map(item=>item.id).filter(id=>id!=='giant-moray');let worst=0;
  assert.deepEqual(packs.flatMap(pack=>Object.keys(pack.header.models)).sort(),[...ids].sort(),'every species the page asks for is in one pack, once');
  for(const {id,file} of creatures)for(const pack of packs)if(pack.header.models[id])worst=Math.max(worst,await compareModel(id,await fs.readFile(path.join(folder,file)),pack));
  return {species:ids.length,worst};
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const set=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../ocean-refined/assets/models/user-sets/sets/creature-set'),glb=id=>fs.readFile(path.join(set,id+'.glb'));
  const alone=async(id,bytes)=>{const {says,...parts}=await packCreature(id,bytes),data=[],at={};let end=0;for(const [name,part] of Object.entries(parts)){at[name]=[end,part.length];data.push(part);end+=part.length;}const pack=writePack({'note.txt':Buffer.from('é')},{models:{[id]:{...says,...at}}},data);return openPack(pack.buffer.slice(pack.byteOffset,pack.byteOffset+pack.length));};
  test('a packed creature is the one its file describes',async()=>{for(const id of ['anthias','remora','day-octopus'])await compareModel(id,await glb(id),await alone(id,await glb(id)));});
  test('a pack gives back its files and says what it does not hold',async()=>{const pack=await alone('anthias',await glb('anthias'));assert.equal(new TextDecoder().decode(pack.file('note.txt')),'é');assert.throws(()=>pack.file('other.txt'),/not in the pack/);await assert.rejects(packedModel(pack,'remora'),/not in the pack/);});
  test('a clip whose keys are not evenly spaced is refused',async()=>{
    const bytes=Buffer.from(await glb('anthias')),size=bytes.readUInt32LE(12),json=JSON.parse(bytes.subarray(20,20+size)),view=json.bufferViews[json.accessors[json.animations[0].samplers[0].input].bufferView];
    bytes.writeFloatLE(.0123,28+size+(view.byteOffset||0)+4);await assert.rejects(packCreature('anthias',bytes),/not evenly spaced|not a plain track/);
  });
  test('the visitors are seen nowhere but in passing',async()=>{
    assert.equal(VISITORS.size,9);for(const id of ['manta-ray','spotted-eagle-ray'])assert.ok(!VISITORS.has(id),`${id} also patrols the far shelves`);
    // What lives here is loaded without them, so the code that places it may not name one, but for a pass that goes by its animal's name and the remoras on it.
    const passes=[...Object.values(ENCOUNTERS).flatMap(slot=>slot.kinds.map(kind=>kind.id)),'remora'];
    for(const file of ['user-creatures.js','living-world.js','school-fish.js']){const code=await fs.readFile(path.resolve(set,'../../../../..',file),'utf8');for(const id of VISITORS)if(!passes.includes(id))assert.ok(!code.includes(`'${id}'`),`${file} names ${id}, which is loaded with the visitors`);}
  });
}
