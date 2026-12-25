import * as T from './vendor/three.module.min.js';
import {groundAt,shoreZ} from './tropical-shore.js';
import {createShoreKit} from './diver.js';
import {trail,recovered} from './island-journal.js';
import {BARE,GLASS,SHADE,ball,noise,smooth,solidSet,tube} from './island-stone.js';
import {staticMesh} from './island-look.js';

// The seven finds. Each is made in its own small frame: y up from the ground it lies on, -z towards the sea.
const mix=(a,b,k)=>a.map((q,i)=>q+(b[i]-q)*k),dim=(c,k)=>c.map(q=>q*k);
// A smooth sheet through at(u,v), facing where u crossed with v points; paint gives its colour and finish.
function sheet(set,rows,cols,at,paint){
  const first=set.count,e=.003;
  for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
    const u=i/rows,v=j/cols,a=at(Math.min(1,u+e),v),b=at(Math.max(0,u-e),v),c=at(u,v+e),d=at(u,v-e),s=a.map((q,k)=>q-b[k]),t=c.map((q,k)=>q-d[k]);
    const n=[s[1]*t[2]-s[2]*t[1],s[2]*t[0]-s[0]*t[2],s[0]*t[1]-s[1]*t[0]],l=Math.hypot(...n)||1,[color,finish]=paint(u,v);
    set.vertex(...at(u,v),n[0]/l,n[1]/l,n[2]/l,color,finish);
    if(i&&j){const q=first+i*(cols+1)+j;set.quad(q-cols-2,q-1,q,q-cols-1);}
  }
}
// A turned shape round the y axis; the profile runs up the outside: [radius, height] pairs.
function turned(set,profile,sides,paint,edge=()=>1){
  const last=profile.length-1;
  sheet(set,last,sides,(u,v)=>{const s=Math.min(last-1e-6,u*last),i=Math.floor(s),k=s-i,r=(profile[i][0]*(1-k)+profile[i+1][0]*k)*edge(v),a=v*6.2832;return [r*Math.cos(a),profile[i][1]*(1-k)+profile[i+1][1]*k,r*Math.sin(a)];},paint);
}
function bar(set,[x,y,z],[sx,sy,sz],yaw,color,finish){
  const c=Math.cos(yaw),s=Math.sin(yaw);
  for(const [n,a,b] of [[[0,1,0],[0,0,1],[1,0,0]],[[1,0,0],[0,1,0],[0,0,1]],[[-1,0,0],[0,0,1],[0,1,0]],[[0,0,1],[1,0,0],[0,1,0]],[[0,0,-1],[0,1,0],[1,0,0]]])
    set.quad(...[[-1,-1],[1,-1],[1,1],[-1,1]].map(([p,q])=>{const k=[0,1,2].map(i=>(n[i]+a[i]*p+b[i]*q)*[sx,sy,sz][i]*.5);return set.vertex(x+k[0]*c+k[2]*s,y+k[1],z-k[0]*s+k[2]*c,n[0]*c+n[2]*s,n[1],-n[0]*s+n[2]*c,color,finish);}));
}
// Turns everything added since `from`.
function turn(set,from,matrix){
  const p=new T.Vector3(),rotation=new T.Matrix3().getNormalMatrix(matrix);
  for(let i=from*3;i<set.position.length;i+=3){
    p.fromArray(set.position,i).applyMatrix4(matrix).toArray(set.position,i);
    p.fromArray(set.normal,i).applyMatrix3(rotation).toArray(set.normal,i);
  }
}
const lay=(x,y,z,rx=0,ry=0,rz=0)=>new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rz,'YXZ')).setPosition(x,y,z);
const bronze=[.46,.29,.115],patina=[.15,.33,.26];
// Old bronze: worn bright where hands and wind reach it, green in the hollows.
const aged=(x,y,z,low=0)=>{const k=smooth(-.1,.55,noise(x*19,y*19,z*19,5)+.6*noise(x*61,y*61,z*61,9)+low);return [mix(bronze,patina,k*.85),{metal:.75-.6*k,gloss:.62-.35*k,shade:1-.25*k}];};
// Soft shade where a thing meets the ground.
function footprint(clear,rx,rz,strength){
  const first=clear.count,sides=16,rings=[[0,1],[.5,.86],[.78,.36],[1,0]];
  rings.forEach(([r,k],i)=>{for(let j=0;j<=sides;j++){const a=j/sides*6.2832;clear.vertex(Math.cos(a)*r*rx,.012,Math.sin(a)*r*rz,0,1,0,[0,0,0],{layer:SHADE,shade:strength*k});if(i&&j){const q=first+i*(sides+1)+j;clear.quad(q-sides-2,q-sides-1,q,q-1);}}});
}

// Half in the sand on its hinge, leaning back, ribs to the light.
function scallop(set,clear){
  const R=.145,from=set.count,at=thick=>(u,v)=>{
    const a=(v-.5)*2.5,rib=.5-.5*Math.cos(v*13*6.2832),rim=R*(1-.12*Math.abs(a/1.25)**3)*(.955+.045*rib),r=rim*(.03+.97*u);
    return [r*Math.sin(a),r*Math.cos(a),-R*(u*(1-u)*(1.5-.62*u)+.036*Math.sqrt(u)*rib)*Math.cos(a*.9)**.7+thick];
  };
  const tone=(u,v)=>{const rib=.5-.5*Math.cos(v*13*6.2832),band=.5+.5*Math.sin(u*23+2*noise(u*3,v*4,1,3));return dim(mix(mix([.80,.36,.20],[.90,.66,.46],smooth(.1,.95,u)),[.93,.80,.66],.35*rib+.3*band*u),.74+.3*rib);};
  sheet(set,11,52,at(0),(u,v)=>[tone(u,v),{gloss:.22,shade:.5+.5*u}]);
  sheet(set,7,26,(u,v)=>at(.004)(u,1-v),u=>[mix([.86,.66,.55],[.92,.84,.76],u),{gloss:.4,shade:.45+.4*u}]);
  turn(set,from,lay(0,-.04,0,.62,.35,.16));
  footprint(clear,.19,.15,.6);
}
// Worn whelk on its side: whorls, ribs and a rosy mouth.
function whelk(set,clear){
  const L=.25,from=set.count,turns=4.4,at=(u,v)=>{
    const a=u*turns*6.2832,g=Math.exp((u-1)*3.05),t=v*6.2832,knob=.17*Math.max(0,Math.cos(a*1.6))**3*Math.exp(-((((v+.62)%1-.5)/.12)**2)),cord=.022*Math.sin(t*7),r=L*.27*g*(1+knob+cord*smooth(.3,.7,u)),out=L*.15*g+r*Math.cos(t);
    return [L*(.5-.62*g)+r*1.35*Math.sin(t)-L*.36*smooth(.8,1,u)*smooth(0,1,-Math.sin(t)),out*Math.cos(a),out*Math.sin(a)];
  };
  sheet(set,72,14,at,(u,v)=>{const band=smooth(-.1,.5,Math.sin(v*18.85+u*2)+.8*noise(u*26,v*5,2,8)),worn=smooth(.05,.6,noise(u*60,v*9,4,12));return [mix(mix([.74,.52,.33],[.36,.17,.09],band),[.80,.68,.54],worn*.5),{gloss:.2,shade:.4+.6*smooth(-.7,.45,Math.cos(v*6.2832))}];});
  const rim=Array.from({length:11},(_,j)=>at(1,j/10)),hub=rim.slice(1).reduce((s,p)=>s.map((q,i)=>q+p[i]/10),[0,0,0]),inner=[.82,.47,.36],c=set.vertex(hub[0],hub[1]-L*.05,hub[2]-L*.1,0,0,1,dim(inner,.55),{gloss:.5,shade:.45});
  rim.forEach((p,j)=>{const k=set.vertex(...p,0,0,1,inner,{gloss:.5,shade:.85});if(j)set.index.push(c,k-1,k);});
  turn(set,from,lay(0,.042,0,.9,.7,-.1));
  footprint(clear,.23,.16,.6);
}
// A ship's bell on an arm of the hut's corner post, its lanyard hanging to hand height.
function bell(set){
  const from=set.count,wall=[[.142,0],[.146,.012],[.131,.03],[.108,.062],[.094,.105],[.087,.15],[.083,.182],[.066,.207],[.032,.221],[0,.224]];
  const paint=low=>(u,v)=>{const a=v*6.2832;return aged(Math.cos(a)*.1,u*.24,Math.sin(a)*.1,low-.2+(Math.abs(u-.42)<.03?.7:0));};
  turned(set,wall,28,paint(0));
  turned(set,[[.02,.19],[.07,.17],[.082,.1],[.098,.055],[.136,.002]].reverse(),20,(u,v)=>[dim(paint(.4)(u,v)[0],.45),{shade:.4}]);
  tube(set,Array.from({length:9},(_,i)=>{const a=i/8*3.1416;return [Math.cos(a)*.034,.215+Math.sin(a)*.05,0];}),Array(9).fill(.009),6,bronze,{layer:BARE,gloss:.6,cap:false});
  tube(set,[[0,.18,0],[.004,.02,0],[.006,-.03,0]],[.007,.01,.022],7,dim(bronze,.6),{layer:BARE,gloss:.4});
  tube(set,[[.006,-.05,0],[.01,-.17,.004],[.004,-.29,0]],[.008,.008,.009],6,[.62,.53,.38],{grain:9});
  tube(set,[[.004,-.285,0],[.004,-.31,0],[.003,-.335,0]],[.012,.021,.012],7,[.55,.46,.33],{grain:9});
  turn(set,from,lay(0,1.72,0));
}
function star(set,points,r0,r1,h,color,finish){
  const hub=set.vertex(0,h,0,0,1,0,color,finish);let last=-1;
  for(let i=0;i<=points*2;i++){const a=i/points*Math.PI,r=i%2?r1:r0,k=set.vertex(r*Math.cos(a),h*.35,r*Math.sin(a),Math.cos(a)*.4,.9,Math.sin(a)*.4,dim(color,i%2?.6:1),finish);if(i)set.index.push(hub,k,last);last=k;}
}
// A garden sundial: plate, hour lines and the slanted blade that throws the shadow. It stands on the stone, not the ground.
function sundial(set,clear,high){
  const from=set.count,R=.2;
  turned(set,[[R,0],[R,.014],[R*.95,.021],[R*.9,.015],[R*.88,.015],[R*.62,.015],[R*.59,.018],[R*.56,.015],[0,.016]],36,(u,v)=>{const a=v*6.2832,r=R*(1-u);return aged(Math.cos(a)*r,0,Math.sin(a)*r,-.25);});
  for(let i=0;i<13;i++){const a=(i/12-.5)*3.5;bar(set,[Math.sin(a)*R*.75,.016,Math.cos(a)*R*.75],[.0055,.004,R*(i%3?.2:.27)],a,[.07,.065,.05],{shade:.8});}
  star(set,8,.052,.02,.02,bronze,{metal:.6,gloss:.6});
  const edge=[[-.012,.015],[.088,.015],[.084,.05],[.07,.10],[.062,.128]],w=.0045;
  for(const side of [1,-1]){const k=edge.map(([z,y])=>{const [c,f]=aged(0,y,z,-.1);return set.vertex(side*w,y,-z,side,0,0,c,f);});for(let i=2;i<edge.length;i++)side>0?set.index.push(k[0],k[i],k[i-1]):set.index.push(k[0],k[i-1],k[i]);}
  for(let i=0;i<edge.length;i++){const [z,y]=edge[i],[Z,Y]=edge[(i+1)%edge.length],n=[0,Z-z,Y-y];set.quad(...[[1,z,y],[1,Z,Y],[-1,Z,Y],[-1,z,y]].map(([s,q,p])=>set.vertex(s*w,p,-q,...n,bronze,{metal:.6,gloss:.6})));}
  turn(set,from,lay(0,high,0,0,.3,0));
  const at=clear.count;footprint(clear,.27,.27,.5);turn(clear,at,lay(0,high-.008,0));
}
// A nocturnal: the toothed disc sailors read the night's hours from, leaning on a stone.
function starDial(set,clear){
  const from=set.count,R=.21,tooth=v=>1+.035*Math.sign(Math.sin(v*24*6.2832));
  turned(set,[[R,-.012],[R,.004],[R*.9,.012],[R*.86,.007],[R*.55,.007],[R*.52,.012],[R*.48,.007],[0,.008]],96,(u,v)=>{const a=v*6.2832,r=R*(1-u);return aged(Math.cos(a)*r,1,Math.sin(a)*r,-.2);},tooth);
  for(let i=0;i<12;i++){const a=i/12*6.2832;bar(set,[Math.cos(a)*R*.7,.009,Math.sin(a)*R*.7],[R*.2,.004,.006],-a,[.07,.065,.05],{shade:.8});}
  star(set,5,.082,.034,.024,[.62,.43,.19],{metal:.8,gloss:.75});
  bar(set,[.12,.02,-.09],[.3,.007,.022],.64,...aged(1,2,3,-.3));
  bar(set,[0,-.004,R+.05],[.034,.014,.13],0,...aged(4,2,3,-.2));
  turn(set,from,lay(0,.215,.1,-1.02,.12,0));
  footprint(clear,.25,.2,.6);
}
// Hand-blown bottle, corked, with a rolled note inside, washed up against a log.
function bottle(set,clear){
  const from=set.count,glass=clear.count,where=lay(-.13,.05,0,.06,.24,-1.36);
  tube(set,[[.004,.03,.006],[.002,.1,.002],[-.004,.185,0]],[.0165,.0155,.0165],9,[.86,.77,.58],{layer:BARE,wobble:.05,shade:()=>.95});
  tube(set,[[.001,.1,.002],[.001,.112,.002]],[.0185,.0185],9,[.56,.13,.09],{layer:BARE,cap:false});
  tube(set,[[0,.272,0],[0,.318,0]],[.0128,.0145],8,[.50,.35,.21],{layer:BARE});
  turn(set,from,where);
  turned(clear,[[0,.012],[.03,.002],[.041,.008],[.043,.03],[.043,.16],[.040,.182],[.028,.208],[.0165,.228],[.015,.276],[.0195,.279],[.0195,.291],[.015,.294]],22,u=>[mix([.05,.21,.15],[.10,.34,.24],u),{layer:GLASS,gloss:1,shade:1}]);
  turn(clear,glass,where);
  footprint(clear,.21,.085,.66);
}
// A handful of frosted pieces the last wave left among the pebbles.
function seaGlass(set,clear){
  const tones=[[.08,.32,.18],[.13,.42,.40],[.07,.14,.36],[.56,.68,.62],[.40,.21,.07],[.12,.38,.28]],{points,index}=ball(3);
  [[.01,.0,.05],[.075,.045,.026],[-.085,.012,.039],[.045,-.07,.021],[-.04,-.066,.03],[.17,-.03,.024],[-.2,.075,.016],[.015,.1,.024],[-.045,.055,.013],[.1,-.115,.013],[-.13,-.1,.021]].forEach(([x,z,r],i)=>{
    const first=set.count,c=Math.cos(i*2.1),s=Math.sin(i*2.1),color=tones[i%6],corners=3+i%2,tilt=.25*Math.sin(i*5);
    for(const [a,b,e] of points){
      // Broken corners, worn round: a few-sided outline with a flat back and front.
      const way=Math.atan2(e,a),d=r*(1+.085*Math.cos(way*corners+i)+.16*noise(a*1.6,b,e*1.6,i+31)),px=a*d*1.3,pz=e*d,flat=Math.sign(b)*Math.min(.62,Math.abs(b))*r*.62;
      set.vertex(x+px*c+pz*s,flat+px*tilt+r*.22,z-px*s+pz*c,a*c+e*s,b*2.4,-a*s+e*c,color.map(q=>q*(.8+.5*Math.max(0,b))),{gloss:.4,shade:.75+.25*b,glow:.012});
    }
    for(const k of index)set.index.push(first+k);
  });
  footprint(clear,.27,.2,.3);
}
const makers={'Sun shell':scallop,'Harbour bell':bell,'Sun dial':sundial,'Message in a bottle':bottle,'Tide shell':whelk,'Star dial':starDial,'Sea glass':seaGlass};

export function createIslandProps(root,shores,materials){
  const gear=createShoreKit(materials);gear.visible=false;root.add(gear);
  const {look}=shores[0].userData,up=new T.Vector3(0,1,0),lean=new T.Quaternion();
  const items=trail.map(item=>{
    const shore=shores[item.isle],{plan}=shore.geometry.userData,ground=(x,z)=>groundAt(shore.geometry,x,z),z=item.z??shoreZ(item.x,item.v,item.isle),deck=item.z!==undefined;
    const point=shore.localToWorld(new T.Vector3(item.x,deck?1.58:ground(item.x,z),z)),set=solidSet(),clear=solidSet();
    // The slab a dial was set on carries it; everything else lies on the slope.
    const slab=plan.stones.find(stone=>stone.top&&Math.hypot(stone.x-item.x,stone.z-z)<.2);
    makers[item.name](set,clear,slab?.top);
    const obj=staticMesh(set.done(),look.solid,item.name);
    if(clear.count){const glass=staticMesh(clear.done(),look.clear,item.name+' shade');obj.add(glass);}
    obj.quaternion.setFromAxisAngle(up,shore.rotation.y);
    if(!deck&&!slab){
      const e=.3,slope=new T.Vector3((ground(item.x-e,z)-ground(item.x+e,z))/(2*e),1,(ground(item.x,z-e)-ground(item.x,z+e))/(2*e)).normalize().applyQuaternion(obj.quaternion);
      obj.quaternion.premultiply(lean.setFromUnitVectors(up,slope));
    }
    obj.position.copy(point);obj.updateMatrix();
    obj.visible=!recovered.has(item.name);root.add(obj);
    return {item,point,obj};
  });
  const rest=items.map(({obj})=>obj.quaternion.clone()),swing=new T.Quaternion(),{uGlint}=look.shared,box=new T.Vector3();
  return {gear,items,animate(time,position){
    // Now and then the nearest find catches the light; nothing else about it moves, but for the bell in the wind.
    let near=null,range=16;
    items.forEach((entry,i)=>{
      if(!entry.obj.visible)return;
      const d=entry.point.distanceTo(position);
      // From forty metres a find is a speck: it stays out of the drawing without passing for one already collected.
      entry.obj.layers.mask=d<40?1:0;for(const part of entry.obj.children)part.layers.mask=entry.obj.layers.mask;
      if(d<range){range=d;near=entry;}
      if(d<20&&entry.item.name==='Harbour bell'&&!look.calm){entry.obj.quaternion.copy(rest[i]).multiply(swing.setFromAxisAngle(box.set(1,0,0),.012*Math.sin(time*1.7)));entry.obj.updateMatrix();}
    });
    uGlint.value.w=0;
    if(!near)return;
    const cycle=time*.19-near.item.x*.37,beat=cycle-Math.floor(cycle),{boundingSphere:shape}=near.obj.geometry;
    if(beat<.2){
      const k=beat/.2;box.copy(shape.center);box.x+=shape.radius*(k-.5)*.9;box.y+=shape.radius*.25;
      near.obj.localToWorld(box);uGlint.value.set(box.x,box.y,box.z,Math.sin(k*3.1416)**2);
    }
  }};
}
