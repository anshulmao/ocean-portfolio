import * as T from './vendor/three.module.min.js';
import { seededRandom } from './assets.js';
import { look, stylize } from './ocean-look.js';
import { REGIONS, CAVE_HALF, caveSection } from './reef-regions.js';

const at=(x,y,z)=>new T.Vector3(x,y,z);
const TAU=Math.PI*2;

// A continuous limestone vault, open at both ends, with a real hole through
// the crown. The outside, inside and lip of each opening share boundary points.
function cathedral(root,boxes,low) {
  const vertices=[],colors=[],indices=[], columns=low?24:48, rows=low?32:64;
  function layer(outside) {
    const grid=[];
    for(let i=0;i<=columns;i++){
      const a=i*Math.PI/columns;
      grid[i]=[];
      for(let j=0;j<=rows;j++){
        const z=(j/rows*2-1)*CAVE_HALF;
        const section=caveSection(z-53);
        const strata=.36*Math.cos(z*1.3+3*a)+.26*Math.cos(11*a-z*.67)+.18*Math.sin(19*a+z*2.1);
        const scallop=.25*Math.cos(z*.49+a*2)+strata;
        const rx=section.width+(outside?3.86+scallop*1.31:scallop*.64);
        const ry=section.roof+1.3+(outside?4.9+scallop*1.5:scallop*.92);
        const x=section.x+Math.cos(a)*rx;
        const y=section.floor-1.3+Math.sin(a)*ry;
        const lip=(j===0?-1:j===rows?1:0)*.46*Math.sin(8*a+.3);
        const color=new T.Color(outside?'#688b8e':'#2c505e');
        color.lerp(new T.Color('#b1b8a2'),.5*T.MathUtils.smoothstep(strata,-.6,.65));
        if(!outside)color.multiplyScalar(.37+.46*Math.exp(-z*z*.02));
        grid[i].push(vertices.length/3);
        vertices.push(x,y,-53+z+lip);colors.push(color.r,color.g,color.b);
      }
    }
    return grid;
  }
  const inner=layer(false),outer=layer(true);
  const quad=(a,b,c,d)=>indices.push(a,b,c,a,c,d);
  const hole=(i,j)=>i>=columns*3/8&&i<columns*5/8&&j>=rows*3/8&&j<rows*5/8;
  const lip=(i,j,k,l)=>quad(inner[i][j],inner[k][l],outer[k][l],outer[i][j]);
  for(let i=0;i<columns;i++){
    lip(i,0,i+1,0);lip(i+1,rows,i,rows);
    for(let j=0;j<rows;j++){
      if(hole(i,j)){
        if(!hole(i-1,j))lip(i,j,i,j+1);
        if(!hole(i+1,j))lip(i+1,j+1,i+1,j);
        if(!hole(i,j-1))lip(i+1,j,i,j);
        if(!hole(i,j+1))lip(i,j+1,i+1,j+1);
        continue;
      }
      quad(inner[i][j],inner[i][j+1],inner[i+1][j+1],inner[i+1][j]);
      quad(outer[i][j],outer[i+1][j],outer[i+1][j+1],outer[i][j+1]);
    }
  }
  // Break up the ceiling with tapered clusters of flowstone. Keep the
  // centre line and the daylight shaft open all the way through.
  const stone=seededRandom(5324);
  for(let i=0;i<(low?40:86);i++){
    const z=-75+stone()*44;
    const c=caveSection(z),sign=i%2?1:-1;
    const offset=.44+stone()*.29;
    const x=c.x+sign*offset*c.width;
    const y=c.floor-1.3+(c.roof+1.3)*Math.sqrt(1-offset*offset)+.88;
    const h=1.1+stone()*2.35,r=.35+stone()*.55;
    const sides=low?5:8;
    for(let level=0;level<=4;level++){
      const first=vertices.length/3,t=level/4;
      for(let j=0;j<sides;j++){
        const a=j*TAU/sides,w=r*(.03+(1-t)**1.6)*(.85+.35*stone());
        vertices.push(x+w*Math.cos(a)+.15*t,y-h*t,z+w*Math.sin(a));
        const v=.04+t*.09+stone()*.03;
        colors.push(v*.66,v*1.34,v*1.42);
        const next=first+(j+1)%sides;
        if(level)quad(first+j-sides,next-sides,next,first+j);
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices);g.computeVertexNormals();g.computeBoundingSphere();
  const limestone=new T.MeshStandardMaterial({vertexColors:true,roughness:.92,side:T.DoubleSide});
  limestone.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 caveP;\n'+shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncaveP=position;');
    shader.fragmentShader='varying vec3 caveP;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 cliff=vec2(caveP.z+caveP.x*.63,caveP.y+caveP.x*.26);
      float rock=texture2D(uLookGrain,cliff*.022).r;
      float speckle=texture2D(uLookGrain,cliff*.19).r;
      float strata=sin(6.*cliff.y+2.*rock+.48*sin(cliff.x*2.)+speckle*.48);
      diffuseColor.rgb*=.44+.43*rock+.49*speckle+.22*strata;
      diffuseColor.rgb*=mix(vec3(.72,.89,.98),vec3(1.45,1.24,1.),smoothstep(.5,.93,rock));
    `);
  };
  limestone.customProgramCacheKey=()=>'cave-strata-v1';
  stylize(limestone,{toon:.08,rim:.06,caustics:.45});
  const mesh=new T.Mesh(g,limestone);
  mesh.name='Cathedral cave · limestone vault';root.add(mesh);
  // Slice the curved tunnel at metre intervals. Leave a gap through the
  // roof at the skylight and use progressively narrower ledges overhead.
  for(let d=-CAVE_HALF+.5;d<CAVE_HALF;d++){
    const {x,width:w,floor:y,roof:h}=caveSection(d-53);
    for(const sign of [-1,1]){
      for(const [lo,hi,bottom,top] of [[.95,1.45,-.28,.49],[.78,1.32,.48,.73],[.56,1.19,.72,.91],[.38,1,.89,1.2]]){
        const ext=hi*w+Math.max(0,3.7-.45*w);
        boxes.push([x+sign*(lo*w+ext)*.5,y+(top+bottom)*h*.5,d-53,(ext-lo*w)*.5,(top-bottom)*h*.5,.51]);
      }
    }
    if(Math.abs(d)>CAVE_HALF/4) boxes.push([x,y+h+1.67,d-53,w*.47,2.44,.51]);
  }
  // A bundle of shafts underneath the skylight. The edge falls off at
  // grazing incidence and each filament is modulated by the wave above it.
  const shaft=new T.Mesh(new T.CylinderGeometry(1.9,4.2,18,42,1,true),new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.BackSide,uniforms:look,
    vertexShader:`
      varying vec2 tex; varying float edge;
      void main(){
        tex=uv;
        vec4 p=modelMatrix*vec4(position,1.);
        edge=abs(dot(normalize(cameraPosition-p.xyz),normal));
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`
      uniform float uLookTime,uLookLight;
      varying vec2 tex;varying float edge;
      void main(){
        float filament=.54+.32*sin(81.68*tex.x+uLookTime*.65)+.14*cos(188.5*tex.x-uLookTime*.84);
        gl_FragColor=vec4(.21,.85,1.,edge*(.18+.65*tex.y)*(.19+.42*uLookLight)*(.33+filament*.67));
      }`
  }));
  shaft.name='Cathedral cave · skylight';shaft.position.set(84,-31,-53);shaft.renderOrder=1;root.add(shaft);
}

// Build waving ribbons around a stipe. Each plant has its own height,
// handedness and blade spacing, but the entire forest draws in one batch.
function kelpForest(root,low,floor,random){
  const pos=[],indices=[],attributes=[];
  function strip(x,z,y,h,phase,level,angle,width,reach,stem){
    const first=pos.length/3,steps=stem?14:low?4:7;
    for(let j=0;j<=steps;j++){
      const t=j/steps,u=stem?t:level+reach*t/h;
      const curl=.12*Math.sin(t*5+phase)*t;
      const a=angle+curl, r=stem?0:Math.sin(t*2.15)*reach*.64;
      const w=stem?.047:width*(.04+Math.pow(Math.sin(t*Math.PI),.64))*(1+.16*Math.sin(t*26));
      for(const side of [-1,1]){
        pos.push(x+u*u*Math.sin(phase+u*4)*.63+Math.cos(a)*r+side*w*Math.sin(a),
          y+h*u+(stem?0:curl),z+Math.sin(phase+u*5)*u*.44+Math.sin(a)*r-side*w*Math.cos(a));
        attributes.push(u,phase,side,t);
      }
      const k=first+j*2;
      if(j)indices.push(k-2,k-1,k,k,k-1,k+1);
    }
  }
  const count=low?65:120;
  for(let i=0;i<count;i++){
    const x=-105+random()*41,z=-62+random()*43;
    if(Math.abs(z+39)<2.4 && x>-90)continue;
    const y=floor(x,z)-.18,h=5+random()*12,phase=random()*TAU;
    strip(x,z,y,h,phase,0,phase,.05,1,true);
    strip(x,z,y,h,phase,0,phase+1.57,.05,1,true);
    for(let k=0;k<(low?13:19);k++){
      strip(x,z,y,h,phase,.04+k*(low?.069:.048),k*2.4+phase,.16+random()*.21,1.2+random()*1.5,false);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('blade',new T.Float32BufferAttribute(attributes,4));
  g.setIndex(indices);g.computeBoundingSphere();
  const kelp=new T.Mesh(g,new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:look,
    vertexShader:`
      attribute vec4 blade;
      uniform float uLookTime,uLookClarity;
      varying vec4 tex;varying float haze;
      void main(){
        vec3 p=position;
        float current=uLookTime*.79+position.y*.27+blade.y;
        p.x+=blade.x*(.8*sin(current)+.14*cos(uLookTime*1.9+blade.w*4.));
        p.z+=blade.x*.44*cos(current*.51);
        tex=blade;haze=exp(-distance(cameraPosition,p)*.042/max(.25,uLookClarity));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform float uLookLight,uLookTime;varying vec4 tex;varying float haze;
      void main(){
        float a=abs(tex.z);
        float mixTone=.34+.17*cos(tex.y)+.26*tex.x+.21*tex.w;
        vec3 c=mix(vec3(.04,.17,.105),vec3(.57,.66,.19),mixTone);
        c*=.65+.29*a+.14*sin(tex.w*40.+a*7.)+.17*sin(tex.x*24.+uLookTime);
        c+=vec3(.13,.16,.07)*(1.-smoothstep(0.,.15,a));
        c*=.38+.62*uLookLight;
        gl_FragColor=vec4(mix(vec3(.016,.154,.19),c,haze),1.);
      }`
  }));
  kelp.name='Giant kelp · swaying canopy';root.add(kelp);
}

function mineralPlumes(root,vents,low,random) {
  const positions=[],flow=[];
  for(const [x,y,z] of vents)for(let j=0;j<(low?34:72);j++){
    positions.push(x,y,z);flow.push(random(),random()*TAU,random());
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('flow',new T.Float32BufferAttribute(flow,3));
  g.computeBoundingSphere();g.boundingSphere.radius+=11;
  const mist=new T.Points(g,new T.ShaderMaterial({
    uniforms:look,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec3 flow;uniform float uLookTime;
      varying vec4 tint;
      void main(){
        float t=fract(flow.x+uLookTime*(.14+.076*flow.z));
        float r=(.09+t*1.65)*flow.z;
        vec3 p=position+vec3(r*cos(flow.y+4.*t)+t*t*2.,9.*t,r*sin(flow.y+2.*t));
        float d=distance(p,cameraPosition);
        tint=vec4(mix(vec3(.91,.67,.43),vec3(.45,.84,.95),smoothstep(0.,.28,t)),.36*(1.-t)*(1.-smoothstep(15.,42.,d)));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        gl_PointSize=clamp((95.+t*610.)/max(1.,d),1.,96.);
      }`,
    fragmentShader:`
      varying vec4 tint;
      void main(){
        vec2 p=gl_PointCoord-.5;
        gl_FragColor=vec4(tint.rgb,tint.a*exp(-18.*dot(p,p)));
      }`
  }));
  mist.name='Vents · mineral plumes';root.add(mist);
}

// Curved silica baskets, each with an open rim and a woven skeleton.
// The diagonal ribs fade to the base colour when smaller than a pixel.
function glassGarden(root,plants,low){
  if(!plants.length)return;
  const profile=[[.12,0],[.17,.17],[.28,.49],[.32,.78],[.29,.95],[.37,1],[.32,1.01],[.25,.95],[.23,.73],[.08,.17]];
  const g=new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),low?10:16);
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),a=g.attributes.uv.getX(i)*TAU;
    p.setX(i,p.getX(i)+.26*y*y);
    p.setY(i,y+Math.sin(5*a)*.026*y*y);
  }
  g.computeVertexNormals();
  const material=new T.MeshStandardMaterial({roughness:.56,side:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 weave;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nweave=vec2(uv.x,position.y);');
    shader.fragmentShader='varying vec2 weave;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 grid=vec2(weave.x*14.+weave.y*18.,weave.x*14.-weave.y*18.);
      vec2 d=abs(fract(grid)-.5);
      float ribs=1.-smoothstep(.025,.13,min(d.x,d.y));
      float contrast=1.-smoothstep(.24,.94,length(fwidth(grid)));
      float shell=mix(.63,.25+.86*ribs,contrast);
      diffuseColor.rgb*=mix(shell,1.22,smoothstep(.95,1.,weave.y))*(.46+.66*weave.y);
    `);
  };
  material.customProgramCacheKey=()=>'glass-sponge-v1';
  stylize(material,{toon:.08,rim:.32,caustics:.8});
  const mesh=new T.InstancedMesh(g,material,plants.length),pose=new T.Object3D();
  plants.forEach(([x,y,z,h,a,color],i)=>{
    pose.position.set(x,y,z);pose.rotation.set(.06,a,.07);pose.scale.set(.6+h*.23,h,.6+h*.23);
    pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);mesh.setColorAt(i,new T.Color(color));
  });
  mesh.name='Glass sponge garden · silica baskets';root.add(mesh);
}

export function* outerReefSteps({root,economy,floor,rocks,plates,carpets,rubble,grass,glow,whips,staghorn,seaFan,brains}) {
  const random=seededRandom(49381),boxes=[],vents=[],baskets=[];
  const grit=seededRandom(310);
  const counts={regions:REGIONS.length,outerBeds:0};
  cathedral(root,boxes,economy);yield;
  kelpForest(root,economy,floor,random);yield;
  for(const side of [-1,1])for(let i=0;i<30;i++){
    const z=-75.6+i*1.54+random()*.82,section=caveSection(z);
    const x=section.x+side*(section.width-.46-random()*.45),y=floor(x,z);
    // At an inside bend the z extent of a rock can reach across the
    // centre of the next section. Keep those pieces short and low.
    const sweep=Math.abs(caveSection(z+1).x-caveSection(z-1).x)*.5;
    const r=Math.min(.98,section.width*.195,.34+random()**2*1.36);
    if(i%4===0 && section.width>5.75 && sweep<.64){
      const shelfY=y+1.68+random()*1.7;
      rocks.add(at(x+side*.75,shelfY,z),[1.43,.62,1.12],[.13,.22,.16*side],'#36606c');
      for(let k=0;k<4;k++){
        const scale=.29+.52*random();
        plates.add(at(x-side*.67,shelfY+.17*k,z+Math.sin(2*k)*.53),[scale,.1,scale],[.06,k,.09],k%2?'#bb686b':'#c28976');
      }
    }
    rocks.add(at(x,y+r*.37,z),[r,r*1.16,r*.87],[.06,random()*.45,.1],'#395768');
    if(random()<.44)seaFan(at(x-side*.89,y-.14,z),.38+random()*1.34,i%2?'#6e93ce':'#44e1d1',side*.93+random()*.72);
    for(let j=0;j<9;j++){
      const px=x-side*random()**2*section.width*.78,pz=z+1-random()*2;
      const yy=floor(px,pz);
      const size=.048+grit()**2*.235;
      rubble.add(at(px,yy,pz),[size,size*(.25+grit()*.55),size*.79],[grit(),j,.2],j%3?'#385760':'#675e57');
      if(j%3===1)glow.add(at(px,yy+.052,pz),[.046,.08+random()*.12,.05],null,j%2?'#79b5ff':'#67f8da');
    }
    if(i%4===0)yield;
  }
  for(let i=0;i<12;i++){
    const a=i*2.4,r=4.7+random()*10;
    const x=-83+r*Math.cos(a);
    let z=-82+r*Math.sin(a);
    if(Math.abs(z+82)<3.8 && x>=-86)z+=z<-82?-4.5:4.5;
    const y=floor(x,z);
    const h=2.6+random()*5.6;
    for(let j=0;j<7;j++){
      const t=j/6,w=(1.12-.74*t)*(.84+.32*random());
      rocks.add(at(x,y+h*t,z),[w,h*.162,w],[.06,random()*3,0],j%2?'#39323b':'#514543');
    }
    vents.push([x,y+h*1.1,z]);
    glow.add(at(x,y+h*1.106,z),[.32,.13,.32],null,'#f5ac68');yield;
  }
  mineralPlumes(root,vents,economy,random);yield;
  // Consecutive seeded beds cover the new shelves right up to the edge.
  // Low vegetation can cross the entry lanes, larger solids leave room.
  for(const sign of [-1,1])for(let i=0;i<(economy?193:315);i++){
    const x=sign*(61+random()*48),z=35-random()*141;
    if(i%6===0)yield;
    if(sign===1 && Math.abs(z+53)<30 && Math.abs(x-caveSection(z).x)<caveSection(z).width+5)continue;
    const region=REGIONS.reduce((best,r)=>r.x*sign>0&&Math.abs(z-r.z)<Math.abs(z-best.z)?r:best,REGIONS[sign>0?3:0]);
    const y=floor(x,z),size=.47+random()*1.18;
    const open=Math.abs(z-region.z)<2.6 && Math.abs(x-region.x)<13;
    const dark=region.name==='Ember vents';
    counts.outerBeds++;
    for(let n=0;n<5;n++){
      const px=x+random()*3-1.5,pz=z+random()*3-1.5;
      rubble.add(at(px,floor(px,pz),pz),[.12,.1,.16],[0,n,0],dark?'#282835':'#b9ae92');
    }
    if(region.name==='Turtle meadow'){
      for(let j=0;j<(economy?19:39);j++){
        const px=x+random()*6-3,pz=z+random()*6-3;
        grass.add(at(px,floor(px,pz)-.06,pz),[1,.5+random()*1.2,1],[0,random()*TAU,random()*.39],j%3?'#72a949':'#a4c969');
      }
      if(i%6)continue;
    }
    if(open)continue;
    if(i%3===0){
      rocks.add(at(x,y+.29*size,z),[size,.86*size,size*1.2],[.09,i,0],dark?'#30303d':'#628581');
    }else if(region.name==='Staghorn terrace'){
      for(let k=0;k<(economy?2:4);k++){
        const px=x+Math.sin(k*2.4)*1.2,pz=z+Math.cos(k*2.4)*1.2;
        staghorn(at(px,floor(px,pz)-.12,pz),size*(.65+.33*random()),k%2?'#eb7155':'#ffaf6d');
      }
      if(i%2)continue;
      else for(let n=0;n<3;n++)plates.add(at(x,y+.17+n*.34,z),[size*(1.4-.26*n),.25,size],[.07,i,0],n===2?'#ffbf93':'#cd6275');
    }else if(region.name==='Glass sponge garden'){
      for(let j=0;j<3;j++){
        const px=x+.62*Math.cos(2.1*j),pz=z+.62*Math.sin(2.1*j),h=.91+random()*2.66;
        baskets.push([px,floor(px,pz)-.08,pz,h,j+i*.7,j===2?'#dfbdff':'#a7f2ed']);
      }
    }else if(dark){
      carpets.add(at(x,y-.04,z),[2*size,.14,1.5*size],[0,i,0],'#342f39');
      for(let k=0;k<3;k++)whips.add(at(x+.11*k,y-.1,z),[.8,.56+random()*.5,1],[0,k,.16*k],'#e78463');
    }else if(i%2)brains.add(at(x,y-.08,z),[size,size*.73,size],[0,i,0],'#bb9b64');
    else seaFan(at(x,y-.18,z),size,i%5?'#b4688e':'#dbac75',random()*Math.PI);
  }
  glassGarden(root,baskets,economy);
  return {counts,collide(world){
    for(const [x,y,z,dx,dy,dz] of boxes)world.addBox(new T.Box3(at(x-dx,y-dy,z-dz),at(x+dx,y+dy,z+dz)),{mesh:'Cathedral limestone cave',kind:'arch'});
  }};
}
