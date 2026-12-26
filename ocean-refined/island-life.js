import * as T from './vendor/three.module.min.js';
import {mergeGeometries} from './vendor/BufferGeometryUtils.js';
import {campDistance,shoreZ} from './reef-regions.js';
import {groundAt} from './tropical-shore.js';

function buildShape(kind){
  const pieces=[];
  function piece(g,color){
    const p=g.index?g.toNonIndexed():g;
    if(p!==g)g.dispose();
    p.deleteAttribute('uv');
    const data=new Float32Array(p.attributes.position.count*3),c=new T.Color(color);
    for(let i=0;i<data.length;i+=3)c.toArray(data,i);
    p.setAttribute('color',new T.BufferAttribute(data,3));pieces.push(p);
  }
  const oval=(x,y,z,a,b,c,color,fine=true)=>piece(new T.SphereGeometry(1,fine?8:5,fine?5:3).scale(a,b,c).translate(x,y,z),color);
  function rod(a,b,ra,rb,color,sides=5){
    const start=new T.Vector3(...a),end=new T.Vector3(...b),d=end.clone().sub(start);
    const tube=new T.CylinderGeometry(ra,rb,d.length(),sides,1,sides<5);
    tube.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize()));
    tube.translate(...start.lerp(end,.5).toArray());piece(tube,color);
  }
  if(kind==='crab'){
    oval(0,.114,0,.13,.073,.095,'#c9a878');
    oval(0,.14,.02,.115,.05,.078,'#dcc398');
    for(const side of [-1,1]){
      for(let i=0;i<4;i++){
        const z=.054-i*.040;
        const joint=[side*(.16+.008*i),.088,z-.024];
        rod([side*.081,.094,z],joint,.012,.018,'#c79f6c');
        rod(joint,[side*(.199+i*.006),.008,z-.041],.006,.014,'#d9bd90');
      }
      rod([side*.085,.108,.045],[side*.14,.13,.128],.026,.022,'#c79f6c');
      oval(side*.158,.139,.148,.042,.025,.035,'#ead7b2');
      rod([side*.158,.142,.154],[side*.169,.143,.2],.008,.017,'#f1e3c6');
      rod([side*.19,.145,.155],[side*.194,.146,.19],.007,.013,'#e6cfa6');
      rod([side*.06,.155,.061],[side*.063,.197,.084],.009,.012,'#c79f6c');
      oval(side*.063,.199,.086,.012,.012,.014,'#251918',false);
    }
  }else{
    oval(0,.072,0,.07,.05,.156,'#716242');
    oval(0,.092,.145,.052,.044,.064,'#536a4a');
    oval(0,.073,.193,.038,.025,.039,'#839569');
    let tail=[0,.066,-.1];
    for(let i=1;i<=5;i++){
      const next=[Math.sin(i*.51)*i*.026,.06+.012*Math.sin(i),-.1-i*.059];
      rod(tail,next,.027*(1-i/6),.027*(1-(i-1)/6),i%2?'#775643':'#9a8055');tail=next;
    }
    for(const side of [-1,1]){
      oval(side*.047,.11,.161,.009,.009,.01,'#252620',false);
      for(const z of [-.08,.079]){
        const bend=[side*.094,.054,z-.018];
        rod([side*.033,.076,z],bend,.012,.02,'#716242');
        rod(bend,[side*.126,.025,z+.018],.009,.014,'#8b895d');
        for(let j=0;j<3;j++)rod([side*.122,.025,z+.016],[side*(.146+j*.008),.012,z+.019+j*.013],.0025,.0045,'#a48a58',3);
      }
      for(let j=0;j<5;j++)oval(side*.047,.109-.001*j,.079-j*.027,.008,.004,.009,'#c2a971',false);
    }
  }
  const geometry=mergeGeometries(pieces);
  pieces.forEach(g=>g.dispose());return geometry;
}

export function createIslandLife(parent,shores,economy){
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.83});
  const pose=new T.Object3D(),groups=[];
  const entries=[
    ['crab',[-154,-124,-111,-104,-85,-67,-62],.144],
    ['skink',[-152,-140,-121,-104,-89,-81,-68],.372]
  ];
  for(const [kind,trail,band] of entries){
    const actors=[];
    for(const [index,shore] of shores.entries()){
      for(let k=0;k<trail.length;k++){
        if(economy&&k%2)continue;
        const x=trail[k]+(index?2.4:-1.2),v=band+.024*Math.sin(k*1.9),z=shoreZ(x,v,index);
        if(campDistance(x,z,index)<5.1||groundAt(shore.geometry,x,z)<.4)continue;
        actors.push({shore,index,x,v,seed:k*2.3+index*1.4,scale:(kind==='crab'?.5:.6)+.2*(.5+.5*Math.sin(k*3.1))});
      }
    }
    const batch=new T.InstancedMesh(buildShape(kind),material,actors.length);
    batch.name=kind==='crab'?'Ghost crabs':'Island skinks';
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    // Both island clusters are represented, two draws; only the animals near the visitor are drawn.
    batch.frustumCulled=false;batch.count=0;parent.add(batch);groups.push({kind,actors,batch});
  }
  const place=new T.Vector3();
  function update(time,calm,eye,sees){
    for(const {kind,actors,batch} of groups){
      let shown=0;
      for(const {shore,index,x,v,seed,scale} of eye?actors:[]){
        const t=calm?0:time*.67,phase=t+seed,crab=kind==='crab',step=crab?Math.sin(phase):Math.sin(phase*.83)*.72,px=x+step*1.65;
        place.set(px,.5,shoreZ(px,v,index));shore.localToWorld(place);
        const near=Math.hypot(place.x-eye.x,place.z-eye.z);if(near>24||!sees(place.x,1.5,place.z,2.5))continue;
        // Crabs keep to the wet sand and slip down to the water as someone walks up.
        const z=shoreZ(px,v+.009*Math.sin(phase*1.39)-(crab?.05*(1-T.MathUtils.smoothstep(near,1.6,5)):0),index),y=groundAt(shore.geometry,px,z);
        // Body rests on the rendered ground; crabs move side-on.
        pose.position.set(px,y>-.25?y+.006:-3,z);shore.localToWorld(pose.position);
        pose.rotation.set(0,shore.rotation.y+(crab?.42+.22*Math.sin(phase):Math.sign(Math.cos(phase*.83))*1.44),0);
        pose.scale.setScalar(scale);pose.updateMatrix();batch.setMatrixAt(shown++,pose.matrix);
      }
      batch.count=shown;batch.visible=shown>0;
      if(shown)batch.instanceMatrix.needsUpdate=true;
    }
  }
  return {update,counts:groups.map(g=>g.actors.length)};
}
