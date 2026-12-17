import * as THREE from './vendor/three.module.min.js';
import { tropicalShore } from './tropical-shore.js';
import { createIslandLife } from './island-life.js';
import { makeSailingState } from './lagoon-sailing.js';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';
import { waveHeight, sea, valueTexture } from './shaders.js';

// Original low-detail coastal geometry. All distances are world metres.
export function createDistantScenery({ economy = false, skyMap, preparedBank } = {}) {
  const root = new THREE.Group();
  root.name = 'Distant islands and passing ships';
  const rock = new THREE.MeshStandardMaterial({ vertexColors:true, roughness: 1 });
  const green = new THREE.MeshStandardMaterial({ color: '#354f43', roughness: 1 });
  const hull = new THREE.MeshStandardMaterial({ color: '#334b53', roughness: .85 });
  const cream = new THREE.MeshStandardMaterial({ color: '#e6e1cd', roughness: .9 });
  const metal = new THREE.MeshStandardMaterial({ color: '#586569', roughness: .8 });
  const cargo = new THREE.MeshStandardMaterial({ color: '#796b5e', roughness: 1 });
  const sail = new THREE.MeshStandardMaterial({ color: '#fff6e4', roughness: .84, side: THREE.DoubleSide });
  const trim = new THREE.MeshStandardMaterial({ color: '#ed522c', roughness: .8, side: THREE.DoubleSide });
  const shore = new THREE.MeshStandardMaterial({ vertexColors:true, roughness:1, side:THREE.DoubleSide });
  const breeze={value:0};

  // Blend distant silhouettes into the actual directional sky, before tone
  // mapping. A fixed cyan fog color made islands glow against dusk/night skies.
  if (skyMap) for (const material of [rock, green, hull, cream, metal, cargo, sail, trim, shore]) {
    material.fog = false;
    material.onBeforeCompile = shader => {
      shader.uniforms.uCoastSky = skyMap;
      if(material===shore){
        shader.uniforms.uBreeze=breeze;
        shader.uniforms.uSandDetail={value:valueTexture()};
        shader.vertexShader='attribute float flex,surfaceKind,canopyShade; varying vec2 vKind; varying vec3 vBank; uniform float uBreeze;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          vKind=vec2(surfaceKind,canopyShade);vBank=position;
          float gust=sin(position.x*.21+uBreeze*.82)+.36*sin(position.z*1.4+uBreeze*2.3);
          transformed.x+=flex*gust*.69;
          transformed.y+=flex*gust*.24;
        `);
      }
      shader.vertexShader = 'varying vec3 vCoastRay;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvCoastRay=(modelMatrix*vec4(transformed,1.0)).xyz-cameraPosition;');
      shader.fragmentShader = 'uniform sampler2D uCoastSky; varying vec3 vCoastRay;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 coastRay=normalize(vec3(vCoastRay.x,max(vCoastRay.y,0.0),vCoastRay.z));
        vec2 coastP=coastRay.xz/(abs(coastRay.x)+coastRay.y+abs(coastRay.z));
        vec3 coastSky=texture2D(uCoastSky,vec2(coastP.x+coastP.y,coastP.x-coastP.y)*.498047+.5).rgb;
        float coastRange=length(vCoastRay);
        float coastMist=exp(-max(0.,vCoastRay.y+cameraPosition.y)*.105);
        float coastHaze=1.0-exp(-max(coastRange-125.,0.)*(.00165+.00049*coastMist));
        outgoingLight=mix(outgoingLight,coastSky*coastSky*4.0,coastHaze);
        #include <opaque_fragment>`);
      if(material===shore){
        shader.fragmentShader='uniform sampler2D uSandDetail; varying vec2 vKind; varying vec3 vBank;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
          #include <color_fragment>
          // Work in bank coordinates so wind never slides the grain across a leaf.
          vec2 st=vBank.xz+vBank.y*vec2(.51,.39);
          float broad=texture2D(uSandDetail,st*.0063).r;
          float mottle=texture2D(uSandDetail,st*.032+broad*.037).r;
          float pores=texture2D(uSandDetail,st*.39+mottle*.013).r;
          float grain=texture2D(uSandDetail,st*3.2).r;
          float nearby=1.-smoothstep(22.,75.,length(vCoastRay));
          vec3 base=diffuseColor.rgb;
          float shoal=texture2D(uSandDetail,st*.082+vec2(mottle*.084,pores*.017)).r;
          if(vKind.x<.5){
            float wet=1.-smoothstep(.03,.94,vBank.y+.43*mottle-.22);
            float grit=texture2D(uSandDetail,st*6.93+vec2(.1,.3)).r;
            float gritBand=smoothstep(.36,.79,mottle*.55+broad*.45);
            float fleck=smoothstep(.76,.93,grain)*gritBand;
            // Low ripples at the tide line, pale shell deposits on dry sand.
            float wind=sin(23.*st.y+3.*st.x+3.*mottle+11.*broad+.27*pores);
            float tide=1.-smoothstep(.0,1.8,vBank.y);
            float shells=smoothstep(.82,.94,grit)*smoothstep(.56,.68,pores);
            base+=vec3(.54,.46,.37)*nearby*shells;
            base*=1.+nearby*tide*(.12*wind-.16*pow(.5+.5*wind,6.));
            base*=.89+.13*broad+.1*mottle+.21*(pores-.5)+.09*wind*gritBand;
            base*=mix(vec3(1.),vec3(.51,.54,.6),wet);
            base*=1.+nearby*(.36*(grain-.5)+.41*(grit-.5)-.53*fleck);
            base+=mix(vec3(.024,.034,.028),vec3(.095,.058,.023),wet)*smoothstep(.57,.81,shoal)*nearby;
            base+=vec3(.24,.2,.14)*smoothstep(.84,.97,grit)*nearby;
            float sunspots=smoothstep(.22,.72,mottle*.57+pores*.43);
            base*=mix(vec3(1.),vec3(.31,.43,.51),vKind.y*(.52+.48*sunspots));
          }else if(vKind.x<1.5){
            vec2 leafUv=vec2(vBank.x-vBank.z,vBank.y*1.31+.35*(vBank.x+vBank.z));
            float leaf=texture2D(uSandDetail,leafUv*.28+mottle*.076).r;
            float speckle=texture2D(uSandDetail,vec2(st.y,st.x)*.74+leaf*.021).r;
            base*=vec3(.65,.72,.54)+vec3(.56,.54,.31)*smoothstep(.28,.71,leaf*.63+pores*.37);
            base*=.45+mottle*.43+.53*speckle+.25*grain;
          }else if(vKind.x<2.5){
            float crack=abs(texture2D(uSandDetail,st*.04+pores*.005).r-.5);
            base*=.56+.44*broad+.36*pores+.21*(grain-.5)-.21*(1.-smoothstep(.0,.037,crack));
            base*=mix(vec3(.34,.51,.44),vec3(1.),smoothstep(.03,.71,vBank.y+.21*mottle));
          }else if(vKind.x<3.5){
            float ring=fract(vBank.y*4.2+.09*pores+.28*mottle);
            float fibre=texture2D(uSandDetail,(vBank.xz+vBank.y*.061)*1.48).r;
            base*=.65+.56*fibre+.22*mottle-.4*smoothstep(.71,.98,ring)+.33*(1.-smoothstep(.0,.16,ring))+.13*(grain-.5);
          }else{
            float vein=sin((st.x+st.y)*68.+mottle*4.);
            base*=.84+.4*pores+.14*vein*nearby;
            base+=vec3(.04,.076,.008)*(.25+broad)*(.2+nearby*.8);
          }
          diffuseColor.rgb=base;
        `);
      }
    };
    material.customProgramCacheKey = () => material===shore?'palm-breeze':'directional-coast-haze-v2';
  }

  function mesh(geometry, material, parent = root) {
    const result = new THREE.Mesh(geometry, material);
    parent.add(result);
    return result;
  }
  function combine(parts, material, parent = root) {
    const geometry = mergeGeometries(parts, false);
    parts.forEach(part => part.dispose());
    return mesh(geometry, material, parent);
  }
  function box(x, y, z, sx, sy, sz) {
    return new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
  }
  function cylinder(x, y, z, radius, height) {
    return new THREE.CylinderGeometry(radius, radius, height, 6).translate(x, y, z);
  }
  function triangles(points) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.computeVertexNormals();
    return geometry;
  }
  // Raised interior strips meet an irregular shoreline beneath the water.
  // Multiple peaks and a smooth beach apron read as terrain rather than cones.
  const islands = [
    // The opening view faces +Z. Keep the left skyline clear behind the introduction.
    { x: -162, z: 132, w: 154, d: 51, h: 34, phase: 1.4 },
    { x: -199, z: 268, w: 244, d: 96, h: 93, phase: 3.7 },
    { x: -324, z: 226, w: 184, d: 76, h: 62, phase: 2.1 },
    { x: -211.4, z: -326.2, w: 75, d: 33, h: 17, phase: .3 },
    { x: -376.6, z: -547.4, w: 96, d: 46, h: 25, phase: 2.1 },
    { x: 239.4, z: -378, w: 86, d: 38, h: 11, phase: 3.5 },
    { x: 393.4, z: -593.6, w: 105, d: 49, h: 23, phase: 4.7 },
  ];
  const terrainParts = [], treeParts = [];
  islands.forEach((island, islandIndex) => {
    const near=islandIndex<3;
    const columns = near?(economy?52:86):(economy?22:32), rows=near?21:9;
    const positions = [], indices = [], colors=[];
    const elevation = (u, v) => {
      const outline = Math.pow(Math.max(0, Math.sin(Math.PI * u)), .65);
      const cross = Math.pow(Math.max(0, Math.sin(Math.PI * v)), 1.25);
      const ridge = .42 + .33 * Math.exp(-Math.pow((u - .35) / .13, 2))
        + .42 * Math.exp(-Math.pow((u - .64) / .16, 2));
      const variation = 1 + .09 * Math.sin(u * 39 + v * 13 + island.phase)
        + .12 * Math.sin(u * 17 + island.phase * 3) + .045 * Math.cos(u * 91 - v * 12)
        + .027*Math.sin(u*184+v*21)*Math.sin(v*47+u*37);
      return island.h * outline * cross * ridge * variation - .65;
    };
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      for (let i = 0; i <= columns; i++) {
        const u = i / columns;
        const fold=Math.sin(u*52+v*7)+.45*Math.cos(u*165-v*12);
        const foliage=new THREE.Color('#224c43').lerp(new THREE.Color('#779350'),.45+.31*fold);
        foliage.lerp(new THREE.Color('#726754'),THREE.MathUtils.smoothstep(fold+.3*Math.sin(u*13),.58,1.43));
        colors.push(foliage.r,foliage.g,foliage.b);
        const taper = .4 + .6 * Math.pow(Math.sin(Math.PI * u), .6);
        positions.push(island.x + (u - .5) * island.w,
          elevation(u, v), island.z + (v - .5) * island.d * taper
          + Math.sin(u * 16 + island.phase) * 1.5);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
      const a = j * (columns + 1) + i, b = a + columns + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geometry.setIndex(indices); geometry.computeVertexNormals();
    terrainParts.push(geometry.toNonIndexed()); geometry.dispose();
    // A broken, restrained canopy line gives the closer ridges a living edge.
    if (islandIndex === 0 || islandIndex === 3 || islandIndex === 5) {
      const crowns = economy ? 41 : 68;
      for (let i = 0; i < crowns; i++) {
        const u = .05 + i / crowns * .9, v = .5 + .043 * Math.cos(i * 4.);
        const h = .65 + .30 * (1 + Math.sin(i * 2.7 + island.phase));
        const crown = new THREE.IcosahedronGeometry(1).scale(h*1.7,h,h);
        crown.translate(island.x + (u - .5) * island.w, elevation(u, v) + h * .36,
          island.z + (v - .5) * island.d * (.4 + .6 * Math.pow(Math.sin(Math.PI * u), .6))
          + Math.sin(u * 16 + island.phase) * 1.5);
        treeParts.push(crown);
      }
    }
  });
  combine(terrainParts, rock);
  combine(treeParts, green);
  const bank=preparedBank||tropicalShore(economy);
  const palm=mesh(bank,shore);palm.name='Coconut palms and coral sand';
  const cay=mesh(tropicalShore(economy,true),shore);
  cay.name='North cay';
  cay.scale.set(.64,.68,.64);
  cay.rotation.y=Math.PI+.23;
  cay.position.set(-18,0,-167);
  root.updateMatrixWorld(true);
  const shores=[palm,cay],life=createIslandLife(root,shores,economy);

  // An open-sided thatched landing, just outside the navigable reef.
  const timber=new THREE.MeshStandardMaterial({color:'#744632',roughness:1});
  const thatch=new THREE.MeshStandardMaterial({color:'#c59053',roughness:1,side:THREE.DoubleSide});
  for(const mat of [timber,thatch]){
    mat.onBeforeCompile=shader=>{
      shader.uniforms.uFibre={value:valueTexture()};
      shader.vertexShader='varying vec3 vTimber;\n'+shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTimber=position;');
      shader.fragmentShader='varying vec3 vTimber; uniform sampler2D uFibre;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 woodP=vTimber.xz+vec2(.041,.072)*vTimber.y;
        float warp=texture2D(uFibre,woodP*.11).r;
        float lines=texture2D(uFibre,woodP*vec2(.13,2.3)+warp*.022).r;
        float joint=abs(fract((abs(woodP.x+78.)<2.76?woodP.y:woodP.x)*3.)-.5);
        diffuseColor.rgb*=.6+lines*.48+.28*warp-.42*smoothstep(.45,.5,joint);
      `);
    };
    mat.customProgramCacheKey=()=>'jetty-grain';
  }
  const lamps=new THREE.MeshBasicMaterial({color:'#ffeacc',fog:false});
  const posts=[box(-70,1.42,42,17,.32,2.4),box(-78,1.42,50,5.5,.32,18)];
  const planks=[];
  for(let i=0;i<35;i++)planks.push(box(-78.21+i*.48,1.55,42,.455,.08,2.35));
  for(let i=3;i<34;i++)planks.push(box(-78,1.55,42+i*.49,5.46,.08,.465));
  combine(planks,timber).name='Weathered canarywood decking';
  const lights=[];
  for(let i=0;i<=6;i++)for(const edge of [-1,1]){
    const x=-62-i*2.6,z=42+edge;
    posts.push(cylinder(x,.82,z,.13,3.9));
    if(edge===-1&&i%2===0)lights.push(box(x,2.86,z,.22,.29,.22));
    if(i<6&&!(edge===-1&&i===0))posts.push(box(x-1.3,2.39,z,.35+2.6,.1,.11));
    if(!i)for(let k=0;k<4;k++)posts.push(box(x+.3,.42+k*.25,42.94,.4,.069,.1));
    posts.push(box(x,2.64,z,.23,.09,.23));
  }
  for(const x of [-80,-76])for(const z of [42,46]){
    posts.push(cylinder(x,2,z,.165,5.6));
  }
  const roof=[];
  for(const side of [-1,1]){
    const x=-78+side*3.63,z=44+side*3.4;
    roof.push(x,4.46,40.6,x,4.46,47.4,-78+side*.78,7.54,44,
      -81.63,4.46,z,-74.37,4.46,z,-77.22,7.54,44,
      -81.63,4.46,z,-77.22,7.54,44,-78.78,7.54,44);
    posts.push(box(-78,4.43,z,7.3,.28,.17),box(x,4.43,44,.17,.28,6.8));
    lights.push(box(-78+side*1.8,3.92,42,.36,.62,.36));
  }
  mesh(triangles(roof),thatch).name='Palm thatch';
  combine(posts,timber).name='Lagoon jetty';
  combine(lights,lamps).name='Jetty lanterns';

  // Hull cross sections keep the bow pointed and the waterline narrow.
  function shipHull(length, width, height) {
    const shape = new THREE.Shape();
    shape.moveTo(-length * .5, 0);
    shape.lineTo(-length * .36, -width * .5);
    shape.lineTo(length * .34, -width * .5);
    shape.lineTo(length * .5, 0);
    shape.lineTo(length * .34, width * .5);
    shape.lineTo(-length * .36, width * .5);
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, steps: 1 });
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, -.3, 0);
    return geometry;
  }
  const yacht = new THREE.Group(); yacht.name = 'Palm lagoon sailboat'; root.add(yacht);
  const boat=makeSailingState();
  mesh(shipHull(9, 2.3, .85), hull, yacht);
  combine([box(-.3, .6, 0, 4.5, .25, 1.65),box(.97,.7,0,1.78,.27,1.43),
    box(-2.93,.66,0,1.35,.12,1.25),box(2.64,.54,0,1.62,.19,.95),
    ...[-1,1].flatMap(s=>[box(-1.9,.71,s*.83,2.1,.19,.24),box(-.1,.68,s*.87,3.75,.09,.09)])], cream, yacht);
  const teak=[];
  for(let i=-5;i<=5;i++)teak.push(box(-2.48,.747,i*.068,1.96,.055,.059));
  teak.push(box(-2.39,.93,0,1.18,.08,.12).rotateY(.10),
    box(-3.7,.48,0,.09,.9,.48));
  combine(teak,timber,yacht).name='Teak cockpit and tiller';
  combine([cylinder(.4, 4.8, 0, .075, 9), box(-1.8, 1.4, 0, 4.4, .09, .09)], metal, yacht);
  // Curved panels bow into the wind. Keep the jib, boom and rigging
  // separated so a strip of sky stays visible between the two sails.
  const canvas=[],stripe=[];
  for(const jib of [false,true]){
    function panel(u,v){
      const foot=jib?1.52:1.54,span=(jib?3.53:-4.21)*(1-v);
      return [(jib ? .74 : .25)+span*u,foot+v*(jib?6.42:7.57)+.18*u*(1-v),
        -.11-(1-v)*(.14*u+.91*Math.sin(u*Math.PI))];
    }
    for(let j=0;j<10;j++)for(let i=0;i<7;i++){
      const u=i/7,v=j/10;
      const a=panel(u,v),b=panel(u+1/7,v),c=panel(u+1/7,v+.1),d=panel(u,v+.1);
      const target=(!j||(!jib&&(j===6||j===7)))?stripe:canvas;
      target.push(...a,...b,...c,...a,...c,...d);
    }
  }
  mesh(triangles(canvas),sail,yacht);
  stripe.push(.4,9.38,0,-.92,9.05,0,.4,8.8,0);
  mesh(triangles(stripe),trim,yacht);
  combine([box(-1.08,.98,-.66,.79,.34,.06),box(-.08,.98,-.66,.86,.34,.06),
    box(.1,.22,0,7.88,.16,2.28)],hull,yacht);
  combine([box(.04,.42,1.143,6.65,.08,.035),box(.04,.42,-1.143,6.65,.08,.035),
    box(-2.82,.8,.34,.58,.13,.16),box(-2.82,.8,-.34,.58,.13,.16)],trim,yacht);
  const freighter = new THREE.Group(); freighter.name = 'Far coastal freighter'; root.add(freighter);
  mesh(shipHull(24, 4.6, 1.65), hull, freighter);
  combine([box(-7.1, 2.5, 0, 4.2, 2.6, 3.7), box(-7.4, 4.1, 0, 3.3, .7, 4),
    box(-7.8, 5.4, 0, .14, 2, .14)], cream, freighter);
  combine([box(-5.1, 4.2, 0, .85, 1.8, .85), box(-7.3, 3.96, -2.02, 2.8, .35, .05)], metal, freighter);
  combine([box(0, 2, -.95, 4.8, 1.55, 1.6), box(0, 2, .95, 4.8, 1.55, 1.6),
    box(5.2, 2, -.95, 4.8, 1.55, 1.6), box(5.2, 2, .95, 4.8, 1.55, 1.6)], cargo, freighter);
  freighter.rotation.y = .08;

  const counts = {islands:islands.length+2,ships:2,meshes:0,triangles:0,shoreWildlife:life.counts};
  root.traverse(object => {
    if (!object.isMesh) return;
    counts.meshes++;
    counts.triangles += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3;
  });
  function update(elapsed, night, underwater, eye, calm = false) {
    root.visible = underwater < .4;
    if (!root.visible) return;
    // Very slow bounded crossings avoid jumps on long-running previews.
    lamps.color.setRGB(.65+3.3*night,.39+.28*night,.1-.04*night);
    // Both islands share a single buffer. Omit fine leaves until in range.
    const near=eye&&(eye.z>1||eye.z< -149);
    for(const geo of [bank,cay.geometry])geo.setDrawRange(0,near?Infinity:geo.userData.baseCount);
    breeze.value=elapsed;
    life.update(elapsed,calm,Boolean(eye&&near));
    yacht.position.set(boat.x,0,boat.z);
    yacht.rotation.y=boat.yaw-Math.PI/2;
    freighter.position.set(132 - Math.sin(elapsed * .0009) * 36, 0, -355);
    for (const boat of [yacht, freighter]) {
      boat.position.y = waveHeight(boat.position.x, boat.position.z, elapsed) * .16;
      // A heavier sea rolls and pitches the hulls; rain haze (scene fog) hides them with the islands.
      const heave = 1 + (sea.gain - 1) * 9 + sea.swell * 14;
      boat.rotation.z = calm ? 0 : Math.sin(elapsed * .31 + boat.position.x) * (boat===yacht ? .023 : .003) * heave;
      boat.rotation.x = calm ? 0 : Math.sin(elapsed * .19 + boat.position.z) * .0016 * (heave - 1);
    }
  }
  update(0, 0, 0);
  root.updateMatrixWorld(true);
  root.traverse(node=>{if(node!==yacht&&node!==freighter)node.matrixAutoUpdate=false;});
  return {root,update,counts,shores,boat};
}
