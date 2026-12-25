import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';
import { FORMATION_FOOTPRINTS } from './hero-formations.js';
import { terrainHeightAt as reefTerrain, seabedHeightAt } from './reef.js';
import { lifeSites } from './living-world.js';
import { modelPack } from './model-pack.js';

const DIRECTORY=new URL('./assets/models/user-sets/sets/coral-set/',import.meta.url);
const ZONES={shallow:[5,18],mid:[18,34],deep:[34,65]};
// The landmarks' lanes, and the coral nursery's sand flat (reef.js NURSERY_SITE), where the nurse shark swims.
const LANDMARK_LANES=[[-12,-15,7],[18,-39,9],[-18,-82,7],[0,0,5],[20,-66,7],[-3.4,4.6,12]];
const UP=new THREE.Vector3(0,1,0);
function randomSeed(seed=0x431ac8){return()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return(seed>>>0)/4294967296;};}
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));

// All colonies share one geometry/material batch per species. Placement is
// baked once; runtime cost is thirteen bounded instanced draws, not one draw
// per colony. Existing coral and landscape geometry are left alone.
export function createUserCorals({terrainHeightAt,collisions,economy=false}={}){
  const root=new THREE.Group();root.name='User coral pack · grounded reef gardens';
  const diagnostics={status:'idle',ready:false,loaded:0,loadedSpecies:0,failed:0,species:0,colonies:0,count:0,batches:0,triangles:0,proxies:0,rejected:0,maxBaseGap:0,minContact:Infinity,maxSlope:0,zones:{shallow:0,mid:0,deep:0},speciesCounts:{},errors:[],patches:[],loading:{durationMs:0,terrainSamples:0,collisionTests:0,baseVerticesBefore:0,baseVerticesAfter:0}};
  const placements=[],loader=new GLTFLoader(),rng=randomSeed(),normal=new THREE.Vector3(),yawQ=new THREE.Quaternion(),tiltQ=new THREE.Quaternion(),rotation=new THREE.Quaternion(),matrix=new THREE.Matrix4(),point=new THREE.Vector3(),position=new THREE.Vector3(),scaleV=new THREE.Vector3(),probe=new THREE.Vector3();
  // Colonies stand on the sand as it is drawn (reef.js seabedHeightAt), which leaves terrainHeightAt by up to 1.5 m
  // across a crease: grounded on the height function, colonies by the wreck hung 0.6 m over the drawn sand.
  const seabed=terrainHeightAt===reefTerrain?(x,z)=>seabedHeightAt(x,z,economy):terrainHeightAt;
  const floor=(x,z)=>{diagnostics.loading.terrainSamples++;return seabed?.(x,z)??-12;};
  function isLane(x,z,r=0){for(let i=0;i<LANDMARK_LANES.length;i++){const lane=LANDMARK_LANES[i],dx=x-lane[0],dz=z-lane[1],reach=lane[2]+r;if(dx*dx+dz*dz<reach*reach)return true;}return false;}
  // The hero formations stand on their own ground: a colony there grows into the rock and its anthias cloud.
  function onFormation(x,z,r=0){for(const f of FORMATION_FOOTPRINTS){const reach=f.radius+1.5+r;if((x-f.x)**2+(z-f.z)**2<reach*reach)return true;}return false;}
  // Nor on what lives on the sand: the rays' patches, the flounders, the garden eels, the vents, an anemone or a den.
  const keepOff=lifeSites.filter(s=>['hidden','colony','resident'].includes(s.kind)||/^vent/.test(s.id)).map(s=>[s.position[0],s.position[2],s.radius]);
  function onLife(x,z,r=0){for(const [sx,sz,radius]of keepOff){const reach=radius+.3+r;if((x-sx)**2+(z-sz)**2<reach*reach)return true;}return false;}

  // Slope at x,z across r either side (a colony's is taken across its footprint, not only under its middle).
  function gradient(x,z,r=.35){const dx=(floor(x+r,z)-floor(x-r,z))/(2*r),dz=(floor(x,z+r)-floor(x,z-r))/(2*r);normal.set(-dx,1,-dz).normalize();return Math.hypot(dx,dz);}
  function centers(){
    const candidates={shallow:[],mid:[],deep:[]};
    for(let z=-96;z<=22;z+=5)for(let x=-51;x<=51;x+=5){const depth=-floor(x,z);if(isLane(x,z,3)||onFormation(x,z,4)||gradient(x,z)>.35)continue;for(const [zone,[min,max]]of Object.entries(ZONES))if(depth>=min&&depth<max)candidates[zone].push({x,z,depth});}
    const selected={},taken=[];
    for(const zone of Object.keys(ZONES)){
      // Two gardens of different bands laid over each other made one dense knot with bare reef round it: a garden
      // keeps two radii (14 m) from every garden already chosen, whatever its band.
      const available=candidates[zone].filter(q=>taken.every(t=>(q.x-t.x)**2+(q.z-t.z)**2>=14*14)),chosen=[];
      for(let i=0;i<4&&available.length;i++){
        // Farthest-point selection spreads each depth band across the map.
        let item=available[Math.floor(rng()*available.length)];
        if(chosen.length){
          const distance=q=>{let closest=Infinity;for(let c=0;c<chosen.length;c++){const dx=q.x-chosen[c].x,dz=q.z-chosen[c].z;closest=Math.min(closest,dx*dx+dz*dz);}return closest;};
          let best=distance(item);for(let p=0;p<available.length;p++){const score=distance(available[p]);if(score>best){item=available[p];best=score;}}
        }
        chosen.push(item);taken.push(item);available.splice(available.indexOf(item),1);
      }
      selected[zone]=chosen;diagnostics.patches.push(...chosen.map(p=>({...p,zone,radius:7})));
    }
    return selected;
  }
  function speciesGeometry(scene){
    scene.updateMatrixWorld(true);const grouped=new Map();
    scene.traverseVisible(mesh=>{
      if(!mesh.isMesh||mesh.isSkinnedMesh)return;
      if(Array.isArray(mesh.material))throw new Error('Coral material arrays require explicit primitive separation');
      const material=mesh.material;let bin=grouped.get(material);if(!bin){bin=[];grouped.set(material,bin);}
      const geometry=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone();geometry.applyMatrix4(mesh.matrixWorld);bin.push(geometry);
    });
    const all=new THREE.Box3().setFromObject(scene),offset=new THREE.Vector3(-(all.min.x+all.max.x)/2,-all.min.y,-(all.min.z+all.max.z)/2);
    const parts=[];let totalTriangles=0;
    for(const [source,pieces]of grouped){const geometry=mergeGeometries(pieces);pieces.forEach(g=>g.dispose());geometry.translate(offset.x,offset.y,offset.z);geometry.computeBoundingBox();geometry.computeBoundingSphere();const material=source.clone();material.roughness=Math.max(.65,material.roughness??.8);material.metalness=0;const triangles=geometry.attributes.position.count/3;totalTriangles+=triangles;parts.push({geometry,material});}
    const bounds=new THREE.Box3();for(const part of parts)bounds.union(part.geometry.boundingBox);
    const base=[],seen=new Set();
    // Shared triangle corners have exactly the same transformed coordinates.
    // Sampling each unique base point once preserves min/max support exactly.
    for(const {geometry}of parts){const p=geometry.attributes.position;for(let i=0;i<p.count;i++)if(p.getY(i)<=.012){diagnostics.loading.baseVerticesBefore++;const x=p.getX(i),y=p.getY(i),z=p.getZ(i),key=x+','+y+','+z;if(!seen.has(key)){seen.add(key);base.push(new THREE.Vector3(x,y,z));}}}
    if(!base.length)base.push(new THREE.Vector3());
    // A few hundred of its points, to fit each colony's collision proxy to what is drawn once it is turned and tilted.
    const hull=[];for(const {geometry}of parts){const p=geometry.attributes.position,stride=Math.max(1,Math.floor(p.count/400));for(let i=0;i<p.count;i+=stride)hull.push(new THREE.Vector3(p.getX(i),p.getY(i),p.getZ(i)));}
    diagnostics.loading.baseVerticesAfter+=base.length;
    const disposeGeo=new Set(),disposeMat=new Set();scene.traverse(o=>{if(o.isMesh){disposeGeo.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])disposeMat.add(m);}});disposeGeo.forEach(g=>g.dispose());disposeMat.forEach(m=>m.dispose());
    return{parts,bounds,base,hull,totalTriangles};
  }
  let promise=null;
  async function build(){
    const started=performance.now();diagnostics.status='loading';const pack=await modelPack('reef');let manifest=pack?.json('coral-set/manifest.json');
    if(!pack){const response=await fetch(new URL('manifest.json',DIRECTORY));if(!response.ok)throw Error('Coral manifest unavailable');manifest=await response.json();}
    const patches=centers();
    const originalBoxes=collisions?.boxes?.map(entry=>entry.box)??[];
    // Load-only broad phase, frozen to the same original collision snapshot.
    // A point inside any original box must share an X/Z cell with that box;
    // the final exact containsPoint test also checks height.
    const boxCells=new Map(),cellSize=8;
    for(const box of originalBoxes){for(let x=Math.floor(box.min.x/cellSize);x<=Math.floor(box.max.x/cellSize);x++)for(let z=Math.floor(box.min.z/cellSize);z<=Math.floor(box.max.z/cellSize);z++){const key=x+','+z;let cell=boxCells.get(key);if(!cell){cell=[];boxCells.set(key,cell);}cell.push(box);}}
    function occupied(point){const nearby=boxCells.get(Math.floor(point.x/cellSize)+','+Math.floor(point.z/cellSize));if(!nearby)return false;for(let i=0;i<nearby.length;i++){diagnostics.loading.collisionTests++;if(nearby[i].containsPoint(point))return true;}return false;}
    for(const species of manifest.corals){
      try{
        const gltf=pack?await loader.parseAsync(pack.file('coral-set/'+species.file),''):await loader.loadAsync(new URL(species.file,DIRECTORY).href);const prepared=speciesGeometry(gltf.scene),matrices=[],target=economy?7:16;
        const anchors=patches[species.zone]??[],[minDepth,maxDepth]=ZONES[species.zone]??ZONES.mid;
        for(let i=0;i<target;i++){
          let placed=false;
          // A garden that has filled up spreads: tries further out round each of its anchors in turn, in the same depth
          // band, rather than giving the colony up (with the keep-outs, the mid gardens came up a sixth short).
          for(let attempt=0;attempt<320&&!placed&&anchors.length;attempt++){
            const anchor=anchors[(i+Math.floor(attempt/40))%anchors.length],angle=rng()*Math.PI*2,radius=Math.sqrt(rng())*(7+6*Math.min(1,attempt/160));
            const x=anchor.x+Math.cos(angle)*radius,z=anchor.z+Math.sin(angle)*radius,height=floor(x,z),depth=-height;
            // The files are already at the site's scale (widthMetres): colonies vary around it rather than growing past it.
            const scale=.7+rng()*.45;
            const slope=Math.max(gradient(x,z,Math.max(.35,species.widthMetres*scale*.25)),gradient(x,z));
            if(depth<minDepth||depth>=maxDepth||isLane(x,z,species.widthMetres*scale*.35)||onFormation(x,z,species.widthMetres*scale*.35)||onLife(x,z,species.widthMetres*scale*.4)||slope>.35){diagnostics.rejected++;continue;}
            probe.set(x,height+.3,z);if(occupied(probe)){diagnostics.rejected++;continue;}
            let overlaps=false;for(let p=0;p<placements.length;p++){const placed=placements[p],dx=placed.x-x,dz=placed.z-z,reach=(placed.width+species.widthMetres*scale)*.33;if(dx*dx+dz*dz<reach*reach){overlaps=true;break;}}
            if(overlaps){diagnostics.rejected++;continue;}
            tiltQ.setFromUnitVectors(UP,normal);yawQ.setFromAxisAngle(UP,rng()*Math.PI*2);rotation.copy(tiltQ).multiply(yawQ);position.set(x,0,z);scaleV.setScalar(scale);matrix.compose(position,rotation,scaleV);
            let support=-Infinity,lowest=Infinity;
            for(const vertex of prepared.base){point.copy(vertex).applyMatrix4(matrix);const offset=floor(point.x,point.z)-point.y;support=Math.max(support,offset);lowest=Math.min(lowest,offset);}
            const gap=support-lowest;
            if(!Number.isFinite(support)||gap>.10){diagnostics.rejected++;continue;}
            position.y=support-.025;matrix.compose(position,rotation,scaleV);
            // A narrow base can fit a flat triangle while the turned crown
            // reaches across a steep crease. Check the whole colony as placed.
            const box=new THREE.Box3();for(const vertex of prepared.hull)box.expandByPoint(point.copy(vertex).applyMatrix4(matrix));const size=box.getSize(new THREE.Vector3());
            const centre=box.getCenter(probe),radiusM=Math.max(.3,(size.x+size.z)/4);
            let low=Infinity,high=-Infinity;
            for(let edge=0;edge<8;edge++){
              const angle=edge*Math.PI/4,h=floor(centre.x+Math.cos(angle)*radiusM,centre.z+Math.sin(angle)*radiusM);
              low=Math.min(low,h);high=Math.max(high,h);
            }
            if(high-low>.8*radiusM){diagnostics.rejected++;continue;}
            matrices.push(matrix.clone());
            if(collisions?.addBox&&size.y>.4&&Math.max(size.x,size.z)>.45){const center=box.getCenter(new THREE.Vector3()),half=size.multiplyScalar(.32);collisions.addBox(new THREE.Box3(center.clone().sub(half),center.clone().add(half)),{mesh:species.name,kind:'user-coral',species:species.id});diagnostics.proxies++;}
            placements.push({species:species.id,zone:species.zone,x,y:position.y,z,width:species.widthMetres*scale,depth,slope,contact:-.025,maxGap:gap-.025,matrix:matrix.toArray()});diagnostics.maxBaseGap=Math.max(diagnostics.maxBaseGap,gap-.025);diagnostics.minContact=Math.min(diagnostics.minContact,-.025);diagnostics.maxSlope=Math.max(diagnostics.maxSlope,slope);placed=true;
          }
        }
        // The hillsides: the gardens keep to gentle ground (no steeper than 1 in 3), which left every bank, pad rim and
        // terrace face bare sand. A few colonies of each species grow on the slopes in their depth band, leaning out
        // from the bank most of the way to its normal (as coral on a reef wall does) and set into it, so no edge of the
        // base stands off the downhill side.
        const slopeTarget=economy?5:14;
        for(let i=0,attempt=0;i<slopeTarget&&attempt<1400;attempt++){
          const x=-56+rng()*112,z=-100+rng()*128,height=floor(x,z),depth=-height,scale=.65+rng()*.4,reachW=species.widthMetres*scale;
          // A metre inside its band: leaning out from the bank, the colony's middle sits downhill of its foot.
          if(depth<minDepth+1||depth>=maxDepth-1||isLane(x,z,reachW*.35)||onFormation(x,z,reachW*.35)||onLife(x,z,reachW*.4)){diagnostics.rejected++;continue;}
          const near=gradient(x,z),slope=gradient(x,z,Math.max(.5,reachW*.25));
          if(slope<.38||slope>1.3||near>1.6){diagnostics.rejected++;continue;}
          probe.set(x,height+.3,z);if(occupied(probe)){diagnostics.rejected++;continue;}
          let overlaps=false;for(let p=0;p<placements.length;p++){const placed=placements[p],dx=placed.x-x,dz=placed.z-z,reach=(placed.width+reachW)*.36;if(dx*dx+dz*dz<reach*reach){overlaps=true;break;}}
          if(overlaps){diagnostics.rejected++;continue;}
          tiltQ.setFromUnitVectors(UP,normal);tiltQ.slerp(rotation.identity(),.3);yawQ.setFromAxisAngle(UP,rng()*Math.PI*2);rotation.copy(tiltQ).multiply(yawQ);position.set(x,0,z);scaleV.setScalar(scale);matrix.compose(position,rotation,scaleV);
          let support=-Infinity,lowest=Infinity;
          for(const vertex of prepared.base){point.copy(vertex).applyMatrix4(matrix);const offset=floor(point.x,point.z)-point.y;support=Math.max(support,offset);lowest=Math.min(lowest,offset);}
          const gap=support-lowest,sink=Math.min(gap*.55,.35);
          if(!Number.isFinite(support)||gap-sink>.16){diagnostics.rejected++;continue;}
          position.y=support-.025-sink;matrix.compose(position,rotation,scaleV);matrices.push(matrix.clone());
          const box=new THREE.Box3();for(const vertex of prepared.hull)box.expandByPoint(point.copy(vertex).applyMatrix4(matrix));const size=box.getSize(new THREE.Vector3());
          if(collisions?.addBox&&size.y>.4&&Math.max(size.x,size.z)>.45){const center=box.getCenter(new THREE.Vector3()),half=size.multiplyScalar(.32);collisions.addBox(new THREE.Box3(center.clone().sub(half),center.clone().add(half)),{mesh:species.name,kind:'user-coral',species:species.id});diagnostics.proxies++;}
          placements.push({species:species.id,zone:species.zone,x,y:position.y,z,width:reachW,depth,slope,onSlope:true,contact:-.025-sink,maxGap:gap-sink-.025,matrix:matrix.toArray()});diagnostics.maxBaseGap=Math.max(diagnostics.maxBaseGap,gap-sink-.025);diagnostics.slopeColonies=(diagnostics.slopeColonies||0)+1;i++;
        }
        for(const {geometry,material}of prepared.parts){const batch=new THREE.InstancedMesh(geometry,material,matrices.length);batch.name=species.name+' colonies';batch.userData.species=species.id;batch.userData.zone=species.zone;batch.castShadow=false;batch.receiveShadow=false;matrices.forEach((m,i)=>batch.setMatrixAt(i,m));batch.instanceMatrix.setUsage(THREE.StaticDrawUsage);batch.instanceMatrix.needsUpdate=true;batch.computeBoundingBox();batch.computeBoundingSphere();root.add(batch);diagnostics.batches++;}
        diagnostics.loaded++;diagnostics.loadedSpecies++;diagnostics.species++;diagnostics.colonies+=matrices.length;diagnostics.count=diagnostics.colonies;diagnostics.triangles+=prepared.totalTriangles*matrices.length;diagnostics.zones[species.zone]+=matrices.length;diagnostics.speciesCounts[species.id]=matrices.length;
      }catch(error){diagnostics.failed++;diagnostics.errors.push(species.id+': '+error.message);}
      await pause();
    }
    diagnostics.status=diagnostics.failed?'partial':'ready';diagnostics.ready=true;diagnostics.loading.durationMs=Math.round((performance.now()-started)*100)/100;root.userData.placements=placements;return diagnostics;
  }
  function load(){return promise??=build().catch(error=>{diagnostics.status='error';diagnostics.errors.push(error.message);throw error;});}
  return{root,load,diagnostics,placements};
}
