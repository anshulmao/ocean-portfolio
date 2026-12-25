// The islands' leaf, bark, sand and stone textures, painted from code: nothing is downloaded, and one seed always
// gives the same pixels.

// Layers of the leaf array (sRGB colour, alpha is the cut-out) and of the surface array (r,g normal, b tone, a height).
export const LEAF={frond:0,scrub:1,broad:2,bits:3,vine:4,bark:5,litter:6};
export const LEAF_LAYERS=7;
export const SURFACE={sand:0,ripple:1,rock:2,wood:3};
export const SURFACE_LAYERS=4;

function random(seed){
  let a=seed>>>0;
  return ()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
}
const clamp=(x,a=0,b=1)=>x<a?a:x>b?b:x,mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};

// Leaf outlines as half-width against length: p moves the widest part towards the tip, q squares the shoulders.
const outline=(p,q)=>Float32Array.from({length:66},(_,i)=>Math.pow(Math.sin(Math.PI*Math.pow(clamp(i/64),p)),q));
const LANCE=outline(.62,.82),SPOON=outline(2.1,.62),ROUND=outline(1.12,.5),BLADE=outline(.42,.9),STRAP=outline(.34,.42);

function sheet(size,[r,g,b]){
  const data=new Float32Array(size*size*4);
  for(let i=0;i<data.length;i+=4){data[i]=r;data[i+1]=g;data[i+2]=b;}
  return {size,data,wrap:false};
}
// One leaf: a curved midrib, two halves that catch the light differently, side veins, and a soft shadow on what is under it.
function leaf(page,x,y,angle,length,width,shape,[r,g,b],{bend=0,fold=.16,rib=.3,veins=0,shadow=.3,tip=0,edge=.12,back=0}={}){
  const {size,data,wrap}=page,k=size;x*=k;y*=k;length*=k;width*=k;
  const cs=Math.cos(angle),sn=Math.sin(angle),reach=width*1.35+2,off=shadow?width*.34:0;
  let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
  for(let i=0;i<=4;i++){
    const t=i/4,s=length*t,q=bend*length*t*t,px=x+cs*s-sn*q,py=y+sn*s+cs*q;
    x0=Math.min(x0,px);x1=Math.max(x1,px);y0=Math.min(y0,py);y1=Math.max(y1,py);
  }
  x0=Math.floor(x0-reach-off);x1=Math.ceil(x1+reach+off);y0=Math.floor(y0-reach-off);y1=Math.ceil(y1+reach+off);
  if(!wrap){x0=Math.max(0,x0);y0=Math.max(0,y0);x1=Math.min(size-1,x1);y1=Math.min(size-1,y1);}
  for(let py=y0;py<=y1;py++)for(let px=x0;px<=x1;px++){
    const at=((wrap?(py%size+size)%size:py)*size+(wrap?(px%size+size)%size:px))*4;
    if(shadow){
      const dx=px+.5-x-off*.5,dy=py+.5-y-off,s=dx*cs+dy*sn,t=s/length;
      if(t>0&&t<1){
        const w=width*shape[t*64|0],e=w-Math.abs(-dx*sn+dy*cs-bend*length*t*t),soft=clamp(e/(width*.7)+.45)*shadow;
        if(soft>0){const f=1-soft;data[at]*=f;data[at+1]*=f;data[at+2]*=f;}
      }
    }
    const dx=px+.5-x,dy=py+.5-y,s=dx*cs+dy*sn,t=s/length;
    if(t<=0||t>=1)continue;
    const n=t*64,i=n|0,w=width*(shape[i]+(shape[i+1]-shape[i])*(n-i)),q=-dx*sn+dy*cs-bend*length*t*t,e=w-Math.abs(q);
    const cover=clamp(e+.5);if(cover<=0)continue;
    const across=w>0?q/w:0;
    let light=1+fold*(across>0?1:-1)*(.55+.45*Math.abs(across))-edge*across*across+.16*(t-.45);
    if(veins)light+=.075*Math.sin((t*veins-Math.abs(across)*1.6)*6.283)*Math.min(1,width/5);
    const mid=rib*Math.exp(-Math.pow(q/Math.max(.7,width*.1),2))*(1-.6*t),old=clamp((t-1+tip)/Math.max(tip,.001));
    let cr=r*light,cg=g*light,cb=b*light;
    if(old>0){cr=mix(cr,172*light,old*.85);cg=mix(cg,132*light,old*.85);cb=mix(cb,74*light,old*.85);}
    cr=mix(cr,214,mid);cg=mix(cg,218,mid);cb=mix(cb,150,mid);
    if(back){cr=mix(cr,cr*.8+42,back);cg=mix(cg,cg*.8+42,back);cb=mix(cb,cb*.8+38,back);}
    data[at]=mix(data[at],cr,cover);data[at+1]=mix(data[at+1],cg,cover);data[at+2]=mix(data[at+2],cb,cover);
    data[at+3]=Math.max(data[at+3],cover*255);
  }
}
const vary=(rand,[r,g,b],amount)=>{const l=1+(rand()-.5)*amount,h=(rand()-.5)*amount*70;return [r*l+h,g*l+h*.25,b*l-h*.2];};

// Four half-fronds: midrib along one edge, leaflets swept towards the tip. Fresh, wind-split, old and dead.
function fronds(size){
  const page=sheet(size,[84,108,44]),rand=random(5113);
  const looks=[[[92,124,42],.0,.97],[[104,130,46],.07,.93],[[118,126,52],.12,.9],[[138,108,68],.24,.82]];
  looks.forEach(([color,gaps,reach],strip)=>{
    const rachis=strip===0?0:strip===3?1:.5,out=strip===0||strip===2?1:-1,n=58;
    let droop=0;
    for(let i=0;i<n;i++){
      const at=i/n,u=.085+.9*at;
      if(rand()<gaps*.6)continue;
      // The wind splits a blade into bunches: neighbours lean together, then a gap opens.
      droop=droop*.62+(rand()-.5)*.1;
      const sweep=.175*(1-.42*at)+droop*(.35+gaps),rise=.25*reach*(.84+.16*rand())*(rand()<gaps?.62:1);
      const angle=Math.atan2(out*rise,sweep),length=Math.hypot(rise,sweep);
      leaf(page,u,rachis+out*.003,angle,length,.0052+.0012*rand(),LANCE,vary(rand,color,.3+gaps),
        {bend:out*(-.05+(rand()-.5)*.1),fold:.2,rib:.32,shadow:.16,tip:strip===0?.06:.16+.4*gaps,edge:.05});
    }
    leaf(page,-.02,rachis+out*.002,0,1.03,.0085,STRAP,strip===3?[150,118,76]:[168,164,84],{fold:.1,rib:.35,shadow:.22,edge:.3});
  });
  return page;
}
// Beach naupaka: rosettes of fleshy spoon-shaped leaves at the ends of the branches.
function scrub(size){
  const page=sheet(size,[78,112,44]),rand=random(7741);
  const crowns=[];
  for(let i=0;i<13;i++){const a=i*2.399,r=i?.115+.235*Math.sqrt(i/13):.02;crowns.push([.5+r*Math.cos(a),.5+r*Math.sin(a),.115+.035*rand()]);}
  crowns.reverse();
  for(const [x,y,r] of crowns){
    const count=13,turn=rand()*6.28,cut=Math.hypot(x-.5,y-.5);
    for(let k=0;k<5;k++)leaf(page,x-Math.cos(k*1.26)*r*.3,y-Math.sin(k*1.26)*r*.3,k*1.26,r*.6,r*.17,ROUND,[58,84,34],{fold:.05,rib:0,shadow:0});
    for(let k=0;k<count;k++){
      const ring=1-k/count,a=turn+k*2.399,l=r*(.55+.72*ring);
      const lit=.6+.52*(1-ring)+.1*rand(),color=vary(rand,[112*lit,150*lit,54*lit],.2);
      if(rand()<.035){color[0]=186*lit;color[1]=170*lit;color[2]=70*lit;}
      leaf(page,x+Math.cos(a)*r*.05,y+Math.sin(a)*r*.05,a,l,l*.235,SPOON,color,{bend:(rand()-.5)*.24,fold:.11,rib:.42,veins:5,shadow:.36,tip:rand()<.07?.2:0,edge:.1+.1*cut});
    }
    if(rand()<.42)for(let k=0;k<3;k++){
      const a=rand()*6.28,bx=x+Math.cos(a)*r*.3,by=y+Math.sin(a)*r*.3;
      leaf(page,bx-.007,by,0,.015,.0072,ROUND,[232,232,214],{fold:.05,rib:0,shadow:.4,edge:.35});
    }
  }
  return page;
}
// Sea grape and other round-leaved scrub: plates up to a hand across, pale veins, a few turning red or yellow.
function broad(size){
  const page=sheet(size,[72,98,42]),rand=random(9127);
  for(let i=0;i<74;i++){
    const f=i/74,a=i*2.399+rand()*.5,r=.37*Math.sqrt(1-f*.985)*(.82+.18*rand()),x=.5+r*Math.cos(a),y=.5+r*Math.sin(a);
    const lit=.52+.58*f+.12*rand(),l=.125+.05*rand();
    let color=vary(rand,[98*lit,126*lit,60*lit],.24);
    if(rand()<.012)color=[140*lit,92*lit,58*lit];else if(rand()<.02)color=[142*lit,140*lit,66*lit];
    const turn=a+(rand()-.5)*1.7;
    leaf(page,x-Math.cos(turn)*l*.45,y-Math.sin(turn)*l*.45,turn,l,l*.46,ROUND,color,{bend:(rand()-.5)*.16,fold:.13,rib:.5,veins:4.5,shadow:.4,edge:.13});
  }
  return page;
}
// Quarter sheets: a grass tuft, a strap of screw-pine and a seedling blade, loose dead leaves, and sprigs of fern.
export const BITS={grass:[0,0,.5,.5],strap:[.5,0,1,.25],blade:[.5,.25,1,.5],leaves:[0,.5,.5,1],fern:[.5,.5,1,1]};
function bits(size){
  const page=sheet(size,[104,114,56]),rand=random(3307);
  for(let i=0;i<46;i++){
    const f=i/46,x=.25+(rand()-.5)*.09,lean=(rand()-.5)*1.5*(1-.4*f),l=(.24+.2*rand())*(1-.12*Math.abs(lean));
    const dry=rand()<.28,color=vary(rand,dry?[176,150,86]:[112,136,58],.34).map(c=>c*(.62+.46*f));
    leaf(page,x,.492,-Math.PI/2+lean*.62,Math.min(l,.47),.0052+.003*rand(),BLADE,color,{bend:lean*.34,fold:.14,rib:.2,shadow:.18,tip:dry?.5:.2,edge:.05});
  }
  leaf(page,.502,.125,0,.494,.098,STRAP,[92,120,58],{fold:.2,rib:.42,shadow:0,edge:.32,tip:.12});
  for(let i=-4;i<=4;i++)leaf(page,.51,.125+i*.014,i*.008,.46,.0022,STRAP,[104,134,66],{fold:.04,rib:0,shadow:.12,edge:0});
  leaf(page,.502,.375,0,.494,.1,LANCE,[110,142,54],{fold:.16,rib:.45,veins:0,shadow:0,edge:.1,tip:.05});
  for(let i=-5;i<=5;i++)leaf(page,.512,.375,i*.034,.42-Math.abs(i)*.02,.0024,STRAP,[126,156,66],{fold:.04,rib:0,shadow:.1,edge:0});
  for(let i=0;i<4;i++){
    const x=.125+(i%2)*.25,y=.625+(i>>1)*.25,a=rand()*6.28,l=.17+.03*rand();
    const color=[[152,104,62],[176,136,82],[126,84,54],[164,122,58]][i];
    leaf(page,x-Math.cos(a)*l*.5,y-Math.sin(a)*l*.5,a,l,l*(i%2?.36:.25),i%2?ROUND:SPOON,color,{bend:.16*(rand()-.5),fold:.2,rib:.24,veins:5,shadow:0,edge:.3,tip:.1});
  }
  for(let j=0;j<5;j++){
    const x0=.75,y0=.985,a=-Math.PI/2+(j-2)*.36,l=.4-.05*Math.abs(j-2),bend=(j-2)*.1;
    leaf(page,x0,y0,a,l,.004,STRAP,[92,84,48],{bend,fold:0,rib:0,shadow:0});
    for(let i=2;i<22;i++)for(const side of [-1,1]){
      const t=i/22,s=l*t,q=bend*l*t*t,x=x0+Math.cos(a)*s-Math.sin(a)*q,y=y0+Math.sin(a)*s+Math.cos(a)*q;
      const reach=.066*Math.pow(1-t,.75)+.006;
      leaf(page,x,y,a+2*bend*t+side*1.16,reach,reach*.17+.0016,LANCE,vary(rand,[88,124,48],.26),{bend:-side*.1,fold:.12,rib:.2,shadow:.16,tip:.1});
    }
  }
  return page;
}
// Beach morning glory from above: long runners, two-lobed leaves on alternate sides, a few open flowers.
function vine(size){
  const page=sheet(size,[82,112,46]),rand=random(6121);
  const stems=[];
  for(let i=0;i<9;i++){
    let x=.5+(rand()-.5)*.3,y=.5+(rand()-.5)*.3,a=i*.7+rand()*.9,turn=(rand()-.5)*.16;const points=[];
    for(let k=0;k<17&&x>.07&&x<.93&&y>.07&&y<.93;k++){points.push([x,y,a]);a+=turn+(rand()-.5)*.5;x+=Math.cos(a)*.032;y+=Math.sin(a)*.032;}
    stems.push(points);
  }
  for(const points of stems)for(let k=1;k<points.length;k++){
    const [x,y]=points[k-1],[u,v]=points[k];
    leaf(page,x,y,Math.atan2(v-y,u-x),Math.hypot(u-x,v-y)*1.25,.0034,STRAP,[142,92,72],{fold:.1,rib:.2,shadow:.34});
  }
  for(const points of stems)points.forEach(([x,y,a],k)=>{
    for(const side of [k%2?1:-1,rand()<.3?(k%2?-1:1):0]){
      if(!side||rand()<.1)continue;
      const turn=a+side*(.6+1.1*rand()),l=.038+.034*rand(),px=x+Math.cos(turn)*.016,py=y+Math.sin(turn)*.016;
      const lit=.78+.4*rand(),color=vary(rand,[104*lit,140*lit,52*lit],.2);
      for(const lobe of [-1,1])leaf(page,px,py,turn+lobe*.3,l,l*.36,ROUND,color,{bend:-lobe*.12,fold:.1*lobe,rib:.3,shadow:.3,edge:.08});
    }
  });
  for(let i=0;i<5;i++){
    const points=stems[(i*2+1)%9],[x,y]=points[Math.min(points.length-1,4+i*3)],turn=rand();
    for(let k=0;k<5;k++)leaf(page,x,y,turn+k*1.2566,.036,.0165,SPOON,[214,136,190],{fold:.06,rib:.1,shadow:.24,edge:-.12});
    leaf(page,x-.008,y,0,.016,.008,ROUND,[146,58,122],{fold:0,rib:0,shadow:0});
  }
  return page;
}
// Noise that repeats at the edge of the tile: random lattices smoothly enlarged, coarse to fine.
function field(size,seed,octaves){
  const out=new Float32Array(size*size);
  for(const [cells,weight,stretch=1] of octaves){
    const rand=random(seed+cells*131+stretch*17),rows=cells,cols=Math.max(1,Math.round(cells*stretch));
    const grid=Float32Array.from({length:rows*cols},()=>rand()*2-1),ix=new Int32Array(size),jx=new Int32Array(size),wx=new Float32Array(size);
    for(let x=0;x<size;x++){const s=x*cols/size,i=s|0,f=s-i;ix[x]=i;jx[x]=(i+1)%cols;wx[x]=f*f*(3-2*f);}
    for(let y=0;y<size;y++){
      const s=y*rows/size,i=s|0,f=s-i,w=f*f*(3-2*f),a=i*cols,b=(i+1)%rows*cols;
      for(let x=0,o=y*size;x<size;x++,o++){
        const p=grid[a+ix[x]],q=grid[a+jx[x]],r=grid[b+ix[x]],t=grid[b+jx[x]],u=wx[x],top=p+(q-p)*u;
        out[o]+=weight*(top+(r+(t-r)*u-top)*w);
      }
    }
  }
  return out;
}
// Coconut bark: one ring of leaf scar after another, split by upright cracks and dusted with lichen.
function bark(size){
  const page=sheet(size,[140,124,104]),{data}=page,rough=field(size,411,[[4,.5],[16,.5],[64,.5],[128,.5]]),crack=field(size,97,[[12,.6,8],[24,.6,6],[48,.4,3]]),warp=field(size,733,[[4,1],[12,.35]]);
  for(let y=0,o=0;y<size;y++)for(let x=0;x<size;x++,o++){
    const scar=y/size*11+warp[o]*.3,ring=scar-Math.floor(scar),band=Math.floor(scar);
    const lip=Math.exp(-Math.pow((ring-.12)/.055,2)),groove=Math.exp(-Math.pow((ring-.025)/.03,2)),split=smooth(.38,.95,crack[o])*(1-.5*lip);
    const shade=.86+.15*rough[o]+.16*lip-.4*groove-.26*split+.05*Math.sin(band*5.1)-.12*smooth(.5,1,ring);
    const lichen=smooth(.42,.85,rough[(o+size*(size>>2)+31)%(size*size)]);
    const i=o*4;
    data[i]=mix(158,176,lichen)*shade;data[i+1]=mix(142,170,lichen)*shade;data[i+2]=mix(122,152,lichen)*shade;data[i+3]=255;
  }
  return page;
}
// The forest floor: fallen leaves and twigs over dark crumbs, more of it where alpha is high.
function litter(size){
  const page=sheet(size,[92,72,52]),rand=random(8081),{data}=page,soil=field(size,1201,[[8,.5],[32,.5],[96,.6]]);page.wrap=true;
  for(let o=0;o<size*size;o++){const f=1+.26*soil[o];data[o*4]*=f;data[o*4+1]*=f;data[o*4+2]*=f;data[o*4+3]=70+50*soil[o];}
  for(let i=0;i<54;i++){const a=rand()*6.28;leaf(page,rand(),rand(),a,.05+.12*rand(),.002+.002*rand(),STRAP,vary(rand,[104,84,66],.4),{bend:(rand()-.5)*.3,fold:.2,rib:.1,shadow:.4});}
  const tones=[[126,96,68],[146,118,84],[104,78,56],[134,108,68],[116,98,74],[98,100,60]];
  for(let i=0;i<390;i++){
    const l=.022+.034*rand(),a=rand()*6.28,wide=rand()<.5;
    leaf(page,rand(),rand(),a,l,l*(wide?.34:.19),wide?ROUND:LANCE,vary(rand,tones[i%6],.34),{bend:(rand()-.5)*.36,fold:.2,rib:.2,veins:4,shadow:.42,edge:.2,tip:.1});
  }
  return page;
}
const PAINT=[fronds,scrub,broad,bits,vine,bark,litter];
// A leaf set drawn small (the whole island from the water) or large (on foot) from the same strokes. What only shows
// at arm's length is left blank in the small set.
export function paintLeaves(size,far=false){
  const out=new Uint8Array(size*size*4*LEAF_LAYERS);
  PAINT.forEach((draw,layer)=>{
    if(far&&(layer===LEAF.vine||layer===LEAF.litter))return;
    const {data}=draw(size),at=layer*size*size*4;
    for(let i=0;i<data.length;i++)out[at+i]=clamp(data[i]+.5,0,255);
  });
  return out;
}

// Height to normal, keeping the tile seamless; b carries tone, a the height itself.
function relief(size,height,tone,strength,out,layer){
  const at=layer*size*size*4,k=strength*size/512;
  for(let y=0,o=0;y<size;y++){
    const up=((y+size-1)%size)*size,down=((y+1)%size)*size;
    for(let x=0;x<size;x++,o++){
      const dx=(height[y*size+(x+1)%size]-height[y*size+(x+size-1)%size])*k,dy=(height[down+x]-height[up+x])*k,l=1/Math.sqrt(1+dx*dx+dy*dy),i=at+o*4;
      out[i]=127.5-dx*l*127;out[i+1]=127.5-dy*l*127;out[i+2]=clamp(tone[o],0,1)*255;out[i+3]=clamp(height[o]*.5+.5,0,1)*255;
    }
  }
}
export function paintSurfaces(size){
  const out=new Uint8Array(size*size*4*SURFACE_LAYERS),n=size*size,rand=random(2203);
  // Dry sand: soft hollows left by feet and rain, then grain. The tone holds broken shell and dark grains.
  {
    const height=field(size,17,[[5,.22],[9,.34],[17,.3],[37,.1]]),grain=field(size,23,[[128,.5],[256,.5]]),broad=field(size,29,[[3,.5],[7,.35],[23,.25]]),tone=new Float32Array(n);
    for(let o=0;o<n;o++){
      const h=height[o];height[o]=(h>0?h*.6:h*1.15)+grain[o]*.026;
      tone[o]=.5+.1*broad[o]+.13*grain[o]+.1*h;
    }
    const specks=Math.round(n*.0011);
    for(let i=0;i<specks;i++){
      const x=rand()*size|0,y=rand()*size|0,r=(.5+rand()*rand()*2.6)*size/512,light=rand()<.62?.34+.2*rand():-.3-.16*rand(),bump=rand()<.5?.12:.05,R=Math.ceil(r);
      for(let b=-R;b<=R;b++)for(let a=-R;a<=R;a++){
        const d=Math.hypot(a,b*(1+rand()*.4));if(d>r+.5)continue;
        const o=((y+b+size)%size)*size+(x+a+size)%size,c=clamp(r+.5-d);tone[o]+=(light-(b>0?.14:0))*c;height[o]+=bump*c;
      }
    }
    relief(size,height,tone,7,out,SURFACE.sand);
  }
  // Wind ripples: long crests that wander, fork and fade, steeper on the lee side.
  {
    const wander=field(size,61,[[2,.55],[5,.28],[11,.08]]),patch=field(size,67,[[3,.7],[7,.4]]),fine=field(size,71,[[64,.5],[128,.5]]),height=new Float32Array(n),tone=new Float32Array(n);
    for(let y=0,o=0;y<size;y++)for(let x=0;x<size;x++,o++){
      const wave=p=>{const t=p-Math.floor(p);return t<.66?t/.66:(1-t)/.34;};
      const a=wave(17*y/size+wander[o]*1.5),b=wave(14*y/size+wander[o]*1.5+.4),f=smooth(-.24,.24,patch[o]),h=mix(a,b,f)*.9+.1;
      const soft=h*h*(3-2*h);height[o]=(soft-.5)*(.75+.25*patch[o])+fine[o]*.02;tone[o]=.42+.22*soft+.06*fine[o];
    }
    relief(size,height,tone,5.2,out,SURFACE.ripple);
  }
  // Granite: interlocked crystals, weather pits, hairline joints.
  {
    const height=field(size,83,[[4,.3],[11,.3],[29,.22],[61,.18]]),pits=new Float32Array(n),fine=field(size,101,[[128,.6],[256,.5]]),bend=field(size,107,[[3,.7],[9,.25],[31,.08]]),stain=field(size,109,[[3,.6],[8,.45],[21,.25]]),tone=new Float32Array(n);
    for(let i=0;i<420;i++){
      const x=rand()*size,y=rand()*size,r=(1.3+7*Math.pow(rand(),4))*size/512,long=1+rand(),a=rand()*3.1416,cs=Math.cos(a),sn=Math.sin(a),R=Math.ceil(r*long);
      for(let v=-R;v<=R;v++)for(let u=-R;u<=R;u++){
        const d=Math.hypot((u*cs+v*sn)/long,v*cs-u*sn)/r,o=(y+v+size|0)%size*size+(x+u+size|0)%size;
        if(d<1)pits[o]=Math.max(pits[o],1-d*d);
      }
    }
    for(let o=0;o<n;o++){
      // Two sets of old fractures, nearly straight, each opening and closing along its length.
      const x=o%size/size,y=(o/size|0)/size,a=x+2*y+.09*bend[o],b=2*x-y+.13*bend[o]+.31,gape=(q,m)=>smooth(-.1,.3,m)*(1-smooth(.003,.011,Math.abs(q-Math.floor(q)-.5)));
      const pit=pits[o]*(.6+.4*stain[o]),line=Math.max(gape(a,stain[o]),gape(b,-stain[o]-.12)),h=height[o];
      height[o]=h*.62-pit*.34-line*.3+fine[o]*.05;
      const crystal=fine[o]>.5?.11:fine[o]<-.52?-.17:0;
      tone[o]=.52+.15*stain[o]+.1*h-.22*pit-.24*line+crystal+.05*fine[o];
    }
    relief(size,height,tone,6,out,SURFACE.rock);
  }
  // Weathered timber: long fibres, checks and a few knots, grain along the tile's width.
  {
    const long=field(size,127,[[24,.5,.12],[64,.5,.1],[128,.45,.12]]),check=field(size,131,[[40,1,.08]]),spot=field(size,137,[[5,.7],[17,.3]]),height=new Float32Array(n),tone=new Float32Array(n);
    for(let o=0;o<n;o++){const split=smooth(.56,.9,check[o]);height[o]=long[o]*.5-split*.5;tone[o]=.52+.22*long[o]-.36*split+.1*spot[o];}
    relief(size,height,tone,4.4,out,SURFACE.wood);
  }
  return out;
}
