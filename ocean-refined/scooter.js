import * as THREE from './vendor/three.module.min.js';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';

// Compact diver propulsion vehicle. Three static material batches and one
// rotating propeller; no downloaded textures, shadows or per-frame geometry.
export function createDiveScooter(camera, diver) {
  const root = new THREE.Group(); root.name = 'Red handheld dive scooter'; camera.add(root); root.visible = false;
  const bins = [[], [], []];
  function part(geometry, bucket, position, scale, rotation = [0, 0, 0]) {
    const transform = new THREE.Object3D(); transform.position.set(...position); transform.scale.set(...scale); transform.rotation.set(...rotation); transform.updateMatrix();
    const baked = geometry.index ? geometry.toNonIndexed() : geometry;
    baked.applyMatrix4(transform.matrix); bins[bucket].push(baked); if(baked!==geometry)geometry.dispose();
  }
  const red = new THREE.MeshStandardMaterial({color:0xe25b39, roughness:.31, metalness:.18});
  const rubber = new THREE.MeshStandardMaterial({color:0x14212c, roughness:.5, metalness:.19});
  const alloy = new THREE.MeshStandardMaterial({color:0xc5e5ec, roughness:.28, metalness:.58});
  // One uninterrupted hydrodynamic shell. Deep intake and soft grip
  // details form a crisp silhouette without adding draw calls.
  const profile=[[0,-.167],[.096,-.167],[.132,-.143],[.149,-.084],
    [.152,.006],[.144,.122],[.128,.229],[.094,.302],[.055,.346],[0,.357]];
  part(new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),24),0,[0,0,-.03],[1,.91,1],[-Math.PI/2,0,0]);
  part(new THREE.TorusGeometry(.159,.021,8,22),1,[0,0,.204],[1,1,1]);
  part(new THREE.TorusGeometry(.169,.008,6,22),2,[0,0,.217],[1,1,1]);
  part(new THREE.TorusGeometry(.133,.012,6,20),1,[0,0,-.263],[1,.91,1]);
  part(new THREE.TorusGeometry(.143,.006,5,20),2,[0,0,-.184],[1,.93,1]);
  part(new THREE.CylinderGeometry(.037,.041,.089,12),1,[0,0,.181],[1,1,1],[Math.PI/2,0,0]);
  const mount=new THREE.DodecahedronGeometry(.1,0);
  for (const side of [-1,1]) {
    part(mount.clone(),0,[side*.137,.036,.035],[.82,.53,1.2]);
    part(new THREE.BoxGeometry(.075,.033,.084),2,[side*.178,.055,.096],[1,1,1],[0,side*.13,0]);
    part(new THREE.CylinderGeometry(.025,.025,.15,11),1,[side*.219,.055,.083],[1,1,1],[Math.PI/2,side*.045,0]);
    for(let i=0;i<3;i++)part(new THREE.TorusGeometry(.025,.003,4,9),2,[side*.219,.055,.057+i*.027],[1,1,1]);
    part(new THREE.BoxGeometry(.016,.15,.022),1,[side*.102,.013,.189],[1,1,1],[0,0,side*Math.PI/4]);
    part(new THREE.CylinderGeometry(.021,.021,.006,10),2,[side*.22,.055,.16],[1,1,1],[Math.PI/2,0,0]);
  }
  mount.dispose();
  part(new THREE.BoxGeometry(.065,.017,.098),1,[0,.136,-.109],[1,1,1],[-.11,0,0]);
  part(new THREE.BoxGeometry(.041,.005,.034),2,[0,.147,-.122],[1,1,1],[-.11,0,0]);
  for(let i=-1;i<=1;i++)part(new THREE.BoxGeometry(.008,.004,.008),2,[i*.017,.151,-.08],[1,1,1]);
  [red,rubber,alloy].forEach((material,i)=>{
    const geometry=mergeGeometries(bins[i]); const mesh=new THREE.Mesh(geometry,material); root.add(mesh); bins[i].forEach(g=>g.dispose());
  });
  const blades=[];
  for(let i=0;i<3;i++){
    const blade=new THREE.BoxGeometry(.11,.027,.011);
    const g=blade.toNonIndexed();blade.dispose();g.rotateX(.36);
    g.translate(.071,0,0);g.rotateZ(i*Math.PI*2/3); blades.push(g);
  }
  const propeller=new THREE.Mesh(mergeGeometries(blades),rubber); blades.forEach(g=>g.dispose()); propeller.position.z=.21; root.add(propeller);
  let progress=0, attachedFirst=true, clock=0;
  const diagnostics={visible:false,progress:0,firstPerson:true,meshCount:4,triangles:0,finiteTransforms:true};
  root.traverse(o=>{if(o.isMesh)diagnostics.triangles+=o.geometry.attributes.position.count/3;});
  function update(dt,{active=0,allowed=false,firstPerson=true,reducedMotion=false,wristOpen=false}={}) {
    dt=Math.min(Math.max(dt,0),.1);clock+=dt;
    const target=allowed?THREE.MathUtils.clamp(active,0,1):0;
    progress=reducedMotion?target:THREE.MathUtils.lerp(progress,target,1-Math.exp(-dt*(target>progress?8:12)));
    if(firstPerson!==attachedFirst){(firstPerson?camera:diver).add(root);attachedFirst=firstPerson;}
    root.visible=allowed&&progress>.015;
    if(firstPerson){
      const halfHeight=Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*.88;
      root.scale.setScalar(Math.min(.9,halfHeight*camera.aspect/.34));
      root.position.set(0,-halfHeight*(.74+.8*(1-progress)+(wristOpen?.35:0)),-.88);
      root.rotation.set(-.08,0,0);
      if(!reducedMotion)root.position.y+=Math.sin(clock*2)*.003*progress;
    } else {
      // The swimmer's arms bend forward to local +Z, while swimming forward
      // follows local +Y after the body's trim rotation. Put the grips between
      // those hands rather than underneath the hips.
      root.scale.setScalar(.95);root.position.set(0,-.32,.52);root.rotation.set(Math.PI/2,0,0);
    }
    if(!reducedMotion&&root.visible)propeller.rotation.z=(propeller.rotation.z+dt*progress*14)%(Math.PI*2);
    diagnostics.visible=root.visible;diagnostics.progress=progress;diagnostics.firstPerson=firstPerson;
    diagnostics.finiteTransforms=Number.isFinite(root.position.x+root.position.y+root.position.z+root.scale.x+root.rotation.x);
  }
  function destroy(){root.removeFromParent();root.traverse(o=>{if(o.isMesh)o.geometry.dispose();});red.dispose();rubber.dispose();alloy.dispose();}
  return {root,update,diagnostics,destroy};
}
