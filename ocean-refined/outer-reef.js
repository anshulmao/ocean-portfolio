import * as T from './vendor/three.module.min.js';
import { seededRandom } from './assets.js';
import { look, stylize } from './ocean-look.js';
import { REGIONS, CAVE_HALF, caveSection } from './reef-regions.js';

const at=(x,y,z)=>new T.Vector3(x,y,z);
const TAU=Math.PI*2;

// A continuous limestone vault, open at both ends, with a real hole through
// the crown. The outside, inside and lip of each opening share boundary points.
function cathedral(root,boxes,low,{plates,carpets,seaFan,whips,glow,staghorn}) {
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
        // The outside belongs to a broader ridge. Its crest shifts
        // independently of the corridor, tapering down at the entrances.
        const shoulder=Math.sin(a);
        const crest=Math.sin(.34*z+a*2)+.56*Math.cos(.63*z-3*a);
        const taper=T.MathUtils.smoothstep(Math.abs(z),15,23);
        const rx=section.width+(outside?4.3+scallop*1.5+crest*.88:scallop*.7);
        const ry=section.roof+1.3+(outside?4.8+scallop*1.39+crest*1.24-1.45*taper:scallop*.94);
        const x=section.x+Math.cos(a)*rx+(outside?.84*shoulder*Math.sin(.46*z):0);
        const y=section.floor-1.3+shoulder*ry;
        const lip=(outside?1:.52)*Math.sin(7*a+.3+z*.54)*taper;
        const color=new T.Color(outside?'#52696c':'#2d4b5d');
        const vein=Math.sin(3*a+.36*z)+.73*Math.cos(z*.68-2*a);
        color.lerp(new T.Color('#c1ae8f'),.64*T.MathUtils.smoothstep(strata+vein*.47,-.7,.83));
        if(outside)color.lerp(new T.Color('#547868'),.59*T.MathUtils.smoothstep(vein,.1,1.25));
        if(!outside)color.multiplyScalar(.37+.46*Math.exp(-z*z*.02));
        grid[i].push(vertices.length/3);
        vertices.push(x,y,-53+z+lip);colors.push(color.r,color.g,color.b);
      }
    }
    return grid;
  }
  const inner=layer(false),outer=layer(true);
  const quad=(a,b,c,d)=>indices.push(a,b,c,a,c,d);
  // Round off the corners and scallop the edges of the light well.
  const hole=(i,j)=>{
    const u=((i+.5)/columns-.5)*8,v=((j+.5)/rows-.5)*8;
    return u*u+v*v<1.08+.105*Math.sin(v*6+u*3);
  };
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
  const crust=seededRandom(84915);
  for(let n=0;n<(low?118:226);n++){
    const i=Math.floor((.18+crust()*.64)*columns),j=1+Math.floor((rows-2)*crust());
    if(hole(i,j)||hole(i-1,j-1)||hole(i-1,j)||hole(i,j-1))continue;
    const v=outer[i][j]*3,p=at(vertices[v],vertices[v+1]-.13,vertices[v+2]);
    const size=.36+crust()**2*1.34, angle=i*Math.PI/columns;
    const hue=crust(),stone=hue<.42?'#41675f':hue<.79?'#89675d':'#7e8674';
    if(n%3===0)carpets.add(p,[size*.89,.32+size*.37,size*.9],[.17,0,angle-Math.PI*.5],stone);
    if(n%7===0)seaFan(p,size*.92,hue<.5?'#ac5765':'#b6855a',crust()*Math.PI);
    else if(n%5===0)staghorn(p,size*.58,'#dc9572');
    else if(n%4===0){
      for(let a=0;a<3;a++)plates.add(at(p.x,p.y+.33*a,p.z),[size*(1-.18*a),.17,size*.84],[.12,a,.12],a===2?'#eeab76':'#b76356');
    }else if(n%3===0)whips.add(p,[.75,1.26,.75],[.3,angle,.14],'#d39c59');
    else if(n%2===0)glow.add(at(p.x,p.y+.29,p.z),[.084,.16,.085],null,'#78dbd4');
  }
  // Break up the ceiling with tapered clusters of flowstone. Keep the
  // centre line and the daylight shaft open all the way through.
  const stone=seededRandom(5324);
  for(let i=0;i<(low?40:86);i++){
    // Grow from an actual ring of the vault. An ideal ellipse leaves
    // the flat bases of the formations hanging clear of the ridges.
    const row=2+Math.floor(stone()*(rows-3));
    const side=i%2?1:-1;
    const col=Math.round(columns*(.5+side*(.145+.12*stone())));
    if(hole(col,row)||hole(col-1,row-1))continue;
    const base=inner[col][row]*3;
    const x=vertices[base],y=vertices[base+1],z=vertices[base+2];
    const h=.52+stone()**1.4*2.45,r=.29+stone()*.53;
    const sides=low?5:8,lean=.31*(stone()-.5);
    const stain=stone();
    for(let level=0;level<=5;level++){
      const first=vertices.length/3,t=level/5;
      for(let j=0;j<sides;j++){
        const a=j*TAU/sides,w=r*(.042+(1-t)**1.48)*(.8+.38*stone());
        // Slope the root across both axes of the vault, sinking the
        // broadest part into stone and keeping the tips free.
        const along=inner[col][row+1]*3,across=inner[col+1][row]*3;
        const u=Math.cos(a)*w,v=Math.sin(a)*w;
        const slope=(vertices[across+1]-y)/(vertices[across]-x||1);
        const rise=(vertices[along+1]-y-slope*(vertices[along]-x))/(vertices[along+2]-z||1);
        const lip=T.MathUtils.clamp(slope*u+rise*v,-.95,1.05);
        vertices.push(x+u+lean*t,y+.91*(1-t)**3+lip*(1-t)-h*t,z+v+.11*t*t);
        const value=.06+.09*t+.026*stone();
        colors.push(value*(.72+.48*stain),value*1.01,value*(1.12-.44*stain));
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
    // The broad patches are four metres across, several of the vault's faces: one value a vertex carries them.
    shader.vertexShader='uniform sampler2D uLookGrain;varying vec4 caveP;\n'+shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 lobeWeights=normal*normal,macro=position*.0021;
      caveP=vec4(position,dot(lobeWeights/(lobeWeights.x+lobeWeights.y+lobeWeights.z),vec3(textureLod(uLookGrain,macro.yz,0.).r,
        textureLod(uLookGrain,macro.xz,0.).r,textureLod(uLookGrain,macro.xy,0.).r)));`);
    shader.fragmentShader='uniform sampler2D uLookGrain;varying vec4 caveP;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      // Project on three planes so vertical walls and the crest both
      // retain detail. Broken calcite seams run through lichen patches.
      vec3 weights=abs(normalize(cross(dFdx(caveP.xyz),dFdy(caveP.xyz))));
      weights*=weights;
      float lobe=caveP.w;
      vec3 q=caveP.xyz*.009+lobe*.017;
      float seam=dot(weights,vec3(texture2D(uLookGrain,q.yz).r,
        texture2D(uLookGrain,q.xz).r,texture2D(uLookGrain,q.xy).r));
      vec2 uv=weights.y>max(weights.x,weights.z)?caveP.xz:(weights.x>weights.z?caveP.yz:caveP.xy);
      float chips=texture2D(uLookGrain,uv*.054+seam*.014).r;
      float poresRock=texture2D(uLookGrain,uv*.238).r;
      float crack=1.-smoothstep(.002,.045+fwidth(seam),abs(seam-.39+chips*.08));
      float limestone=smoothstep(.36,.8,lobe*.75+seam*.25+chips*.12);
      vec3 crust=mix(vec3(.52,.73,.65),vec3(1.23,1.07,.93),limestone);
      diffuseColor.rgb*=crust*(.57+.32*seam+.33*chips+.26*poresRock-.27*crack);
      diffuseColor.rgb+=vec3(.092,.072,.046)*smoothstep(.78,.93,chips)*limestone;
    `);
  };
  limestone.customProgramCacheKey=()=>'cave-reef-v3';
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
    if(Math.abs(d)>5)boxes.push([x,y+h+1.67,d-53,w*.47,2.44,.51]);
  }
  // Integrate a soft pool of scattered light along the eye ray. The box
  // only bounds the work. Looking down the well never exposes a tube rim.
  const shaft=new T.Mesh(new T.BoxGeometry(8,17.6,8),new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.BackSide,uniforms:look,
    vertexShader:`
      varying vec3 endPoint;
      void main(){
        endPoint=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 endPoint;
      uniform float uLookTime,uLookLight;
      void main(){
        vec3 eye=cameraPosition-vec3(84.,-35.,-53.);
        vec3 delta=eye-endPoint;
        vec3 dir=delta/max(.001,length(delta));
        vec3 toSide=(vec3(4.,8.8,4.)-sign(dir)*endPoint)/max(abs(dir),vec3(.0001));
        float stepLen=min(length(delta),min(toSide.x,min(toSide.y,toSide.z)))/12.;
        float sum=0.;
        for(int i=0;i<12;i++){
          vec3 p=endPoint+dir*(float(i)+.5)*stepLen;
          float t=p.y/17.6+.5;
          vec2 uv=(p.xz+vec2(.31,-.19)*(1.-t))/(3.5-1.75*t);
          float light=1.-smoothstep(.025,1.,dot(uv,uv));
          float caustic=.84+.16*sin(uv.x*12.+uLookTime*.6)*cos(uv.y*10.-uLookTime*.33);
          sum+=light*caustic*smoothstep(.0,.43,t)*(1.-smoothstep(.68,.96,t));
        }
        gl_FragColor=vec4(.34,.83,1.,min(.24,sum*stepLen*.042)*clamp(uLookLight,0.,1.));
      }`
  }));
  shaft.name='Cathedral cave · skylight';shaft.position.set(84,-35,-53);shaft.renderOrder=1;root.add(shaft);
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
      const w=stem?.036:width*(.04+Math.pow(Math.sin(t*Math.PI),.64))*(1+.16*Math.sin(t*26));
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
    const y=floor(x,z)-.18,h=Math.min(5+random()*12,Math.max(1,-y-2.9)),phase=random()*TAU;
    strip(x,z,y,h,phase,0,phase,.05,1,true);
    strip(x,z,y,h,phase,0,phase+1.57,.05,1,true);
    for(let k=0;k<(low?13:19);k++){
      strip(x,z,y,h,phase,.04+k*(low?.069:.048),k*2.4+phase,.105+random()*.145,1.2+random()*1.5,false);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('blade',new T.Float32BufferAttribute(attributes,4));
  g.setIndex(indices);g.computeBoundingSphere();
  // Shade the bent blade at its actual position. The same material path as
  // fish and rock gives it the dive lamp, caustics and the view-dependent
  // water colour, including the blue drop-off and the night sky.
  const material=new T.MeshStandardMaterial({side:T.DoubleSide,flatShading:true,roughness:.88});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec4 blade; varying vec4 vBlade;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vBlade=blade;
      float current=uLookTime*.79+position.y*.27+blade.y;
      transformed.x+=blade.x*(.8*sin(current)+.14*cos(uLookTime*1.9+blade.w*4.));
      transformed.z+=blade.x*.44*cos(current*.51);
    `);
    shader.fragmentShader='varying vec4 vBlade;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      float edge=abs(vBlade.z);
      float tone=.31+.17*cos(vBlade.y)+.28*vBlade.x+.18*vBlade.w;
      vec3 bladeColor=mix(vec3(.012,.057,.042),vec3(.19,.305,.098),tone);
      bladeColor*=.7+.22*edge+.09*sin(vBlade.w*40.+edge*7.)+.1*sin(vBlade.x*24.+uLookTime);
      diffuseColor.rgb*=bladeColor+vec3(.038,.055,.021)*(1.-smoothstep(0.,.12,edge));
      #include <color_fragment>
    `);
  };
  material.customProgramCacheKey=()=>'giant-kelp';
  stylize(material,{toon:.12,rim:.06,caustics:.7});
  const kelp=new T.Mesh(g,material);
  kelp.name='Giant kelp · swaying canopy';root.add(kelp);
}

// Continuous fluted sulphide walls, mineral lips and dark inner throats.
// All smokers share one indexed mesh. The buried skirt anchors steep sites.
function chimneys(root,stacks,low){
  const positions=[],colors=[],indices=[],random=seededRandom(8172),n=low?9:15;
  const profile=[[-.4,1.6],[0,1.36],[.23,.93],[.45,.82],[.61,.58],[.76,.63],
    [.88,.43],[.97,.46],[1,.38],[1,.23],[.89,.16],[.84,0]];
  for(const [x,y,z,h,lean] of stacks){
    const radius=.46+random()*.47,phase=random()*TAU;
    for(let k=0;k<n;k++){
      const a=TAU*k/n,flute=.8+.4*random(),lip=(random()-.5)*.22;
      const start=positions.length/3;
      for(let j=0;j<profile.length;j++){
        const [t,w]=profile[j],u=Math.min(1,Math.max(0,t));
        const r=radius*w*flute*(.89+.22*random());
        const bend=u*(1-u)*Math.sin(phase+u*5);
        positions.push(x+lean*u+bend+r*Math.cos(a),y+t*h+lip*u,z+r*Math.sin(a)+bend*.61);
        const crust=j>=10?'#1b1920':j>=8?'#e4af65':j>=6?'#a37751':k%3?'#4b4645':'#615042';
        const c=new T.Color(crust).multiplyScalar(.62+.62*random());
        colors.push(c.r,c.g,c.b);
        if(!j)continue;
        const b=start+j,d=b+(k===n-1?1-n:1)*profile.length;
        indices.push(b-1,b,d,d,d-1,b-1);
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.95,side:T.DoubleSide});
  stylize(material,{toon:.06,rim:.1,caustics:.44});
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Mineral chimneys';root.add(mesh);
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

export function* outerReefSteps({root,economy,floor,rocks,plates,carpets,rubble,grass,glow,whips,staghorn,seaFan,brains,inRock}) {
  const random=seededRandom(49381),boxes=[],vents=[],stacks=[],baskets=[];
  const grit=seededRandom(310);
  const counts={regions:REGIONS.length,outerBeds:0};
  cathedral(root,boxes,economy,{plates,carpets,seaFan,whips,glow,staghorn});yield;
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
    const lean=.58*Math.sin(a);
    stacks.push([x,y,z,h,lean]);
    vents.push([x+lean,y+h,z]);
    glow.add(at(x+lean,y+h-.04,z),[.17,.06,.17],null,'#f5ac68');yield;
  }
  // A second fault, exposed as scattered sulphide spires down the canyon wall.
  const fissure=seededRandom(6802);
  for(let i=0;i<13;i++){
    const z=-91+i*2.7+fissure()*2,x=-162-9*Math.sin(z*.052)+fissure()*3;
    const y=floor(x,z),h=1.1+fissure()**2*4.7,lean=fissure()-.5;
    stacks.push([x,y,z,h,lean]);
    if(h>2.1){
      vents.push([x+lean,y+h,z]);
      glow.add(at(x+lean,y+h,z),[.23,.09,.23],null,'#ffbf77');
    }
    if(i%4===0)yield;
  }
  chimneys(root,stacks,economy);
  mineralPlumes(root,vents,economy,random);yield;
  // Consecutive seeded beds cover the new shelves right up to the edge.
  // Low vegetation can cross the entry lanes, larger solids leave room.
  for(const sign of [-1,1])for(let i=0;i<(economy?193:315);i++){
    const x=sign*(61+random()*48),z=35-random()*141;
    if(i%6===0)yield;
    if(sign===1 && Math.abs(z+53)<30 && Math.abs(x-caveSection(z).x)<caveSection(z).width+5)continue;
    const region=REGIONS.slice(0,6).reduce((best,r)=>r.x*sign>0&&Math.abs(z-r.z)<Math.abs(z-best.z)?r:best,REGIONS[sign>0?3:0]);
    const y=floor(x,z),size=.47+random()*1.18;
    const open=Math.abs(z-region.z)<2.6 && Math.abs(x-region.x)<13;
    const dark=region.name==='Ember vents';
    counts.outerBeds++;
    for(let n=0;n<5;n++){
      const px=x+random()*3-1.5,pz=z+random()*3-1.5;
      if(!inRock(px,pz))rubble.add(at(px,floor(px,pz),pz),[.12,.1,.16],[0,n,0],dark?'#282835':'#b9ae92');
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
      rocks.add(at(x,y+.29*size,z),[size,size*(.71+.22*Math.cos(i)),size*1.2],[.19*Math.sin(i),i,.12],dark?['#534448','#30303d','#594946'][Math.floor(i/3)%3]:['#879082','#78818b','#887d74','#767974','#62918a'][i%5]);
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
  // Fractured basalt at the feet of the canyon walls. Let relief choose the
  // exposed faces; their fallen blocks trail downhill into finer rubble.
  const scree=seededRandom(13651);
  for(let i=0;i<(economy?90:170);i++){
    if(i%12===0)yield;
    const z=-125+scree()*136,x=-145-12*Math.sin(z*.052)+(scree()-.5)*51;
    const dx=floor(x-1,z)-floor(x+1,z),dz=floor(x,z-1)-floor(x,z+1);
    const grade=Math.hypot(dx,dz);
    if(grade<1.3||Math.abs(z+51)<4)continue;
    const angle=Math.atan2(dx,dz),size=.55+scree()*1.5;
    for(let j=0;j<5;j++){
      const run=j*(.48+scree()),spread=(scree()-.5)*(1+j);
      const px=x+(run*dx-spread*dz)/grade,pz=z+(run*dz+spread*dx)/grade;
      const r=size*(.65+scree()*.63)/(1+j*.73);
      rocks.add(at(px,floor(px,pz),pz),[r*1.6,r,r*.85],[.15,angle,.22*scree()],j%2?'#736b62':'#74635d');
      if(!j&&scree()<.4)seaFan(at(px,floor(px,pz)+r*.63,pz),r*.75,'#e18763',angle);
    }
  }
  // Broken colonies lead away from the old reef. Leave the middle of
  // each approach clear for divers and keep the shallows free of towers.
  const beds=seededRandom(83721);
  counts.channelBeds=0;
  for(let i=0;i<(economy?430:750);i++){
    if(i%8===0)yield;
    const zone=i%4;
    let x,z;
    if(zone===0){x=-184+280*beds();z=23+54*beds();}
    if(zone===1){z=-168+195*beds();x=-145-12*Math.sin(z*.052)+(i%8<4?-1:1)*(9+29*beds()**2);}
    if(zone===2){x=-172+273*beds();z=-109-58*beds();}
    if(zone===3){x=-114+216*beds();z=-166-61*beds();}
    const y=floor(x,z),s=.54+beds()**2*1.45;
    if(y> -3.1||REGIONS.some(r=>Math.abs(z-r.z)<3.2&&Math.abs(x-r.x)<12))continue;
    counts.channelBeds++;
    const tint=zone===2?'#596280':zone===1?'#985b51':'#a59878';
    if(i%3===0||zone===1)rocks.add(at(x,y+.05,z),[s*1.5,s*.86,s],[.23,i,.15],tint);
    for(let j=0;j<(economy?3:6);j++){
      const px=x+6*beds()-3,pz=z+6*beds()-3,py=floor(px,pz);
      if(py> -2.3)continue;
      const a=at(px,py-.08,pz),r=.3+s*beds()*.6;
      if(!zone){
        for(let k=0;k<3;k++)grass.add(at(px+.19*k,floor(px+.19*k,pz)-.06,pz),[1,.6+.47*beds(),1],[0,i+k,.32*beds()],j%2?'#6ead63':'#a3be46');
        if(!j&&!inRock(px,pz,s*.82))brains.add(a,[s*.82,s*.56,s*.78],[0,i,0],'#dea557');
      }else if(zone===1){
        whips.add(a,[1,1.2+1.5*beds(),1],[0,i,.4*beds()],j%2?'#ff6842':'#edab53');
        if(!j&&i%3===0)seaFan(a,s*1.34,'#ec5463',i);
      }else if(zone===2){
        if(j<2){
          baskets.push([px,py-.06,pz,r*2.4,i+j,'#66d7ef']);
          glow.add(at(px,py+r*2.1,pz),[r*.26,.15,r*.26],null,'#85e3ff');
        }else carpets.add(a,[r,.23,r],[0,i,0],'#584676');
      }else{
        plates.add(at(px,py+.18,pz),[r*1.41,.19,r],[.12,i,.12],['#fb7b68','#e69765','#eabd8c'][j%3]);
        if(!j&&i%3===0)staghorn(a,r*1.26,'#ff927a');
      }
    }
  }
  glassGarden(root,baskets,economy);
  return {counts,collide(world){
    for(const [x,y,z,dx,dy,dz] of boxes)world.addBox(new T.Box3(at(x-dx,y-dy,z-dz),at(x+dx,y+dy,z+dz)),{mesh:'Cathedral limestone cave',kind:'arch'});
  }};
}
