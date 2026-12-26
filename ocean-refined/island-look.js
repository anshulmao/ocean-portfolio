import * as THREE from './vendor/three.module.min.js';
import {sea,valueTexture} from './shaders.js';
import {palmTemplate,shrubTemplate} from './island-flora.js';
import {LEAF_LAYERS,SURFACE_LAYERS} from './island-paint.js';

// How the islands are drawn. Leaves are lit where they stand (per vertex) and only cut out per pixel; sand and stone are
// lit per pixel. All of them read the scene's own lights, so dusk, moonlight and rain need nothing extra, and all of them
// fade into the same baked sky with distance: a fixed haze colour makes an island glow against a dusk or night sky.
const lighting=`
#include <common>
#include <lights_pars_begin>
uniform vec4 uCastBox,uCastSun; uniform float uCastAmount,uCasting; uniform sampler2D uCast;
// Everything in the shadow map is flattened along the light onto sea level; the lift keeps crowns' shadows moving
// smoothly with the sun between two drawings of the map.
vec2 castPlace(vec3 p){return (p.xz-p.y*uCastSun.xy+8.*(uCastSun.xy-uCastSun.zw)-uCastBox.xy)*uCastBox.zw;}
vec4 castFrom(vec3 p){return vec4((p.xz-p.y*uCastSun.xy-uCastBox.xy)*uCastBox.zw*2.-1.,0.,1.);}
vec3 skyLight(vec3 n){
  vec3 sum=ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    sum+=getHemisphereLightIrradiance(hemisphereLights[0],n);
  #endif
  return sum*RECIPROCAL_PI;
}
`;
const haze=`
uniform sampler2D uCoastSky; varying vec4 vHaze;
vec4 coastHaze(vec3 world){
  vec3 ray=world-cameraPosition;
  float mist=exp(-max(0.,world.y)*.105),amount=1.-exp(-max(length(ray)-125.,0.)*(.00165+.00049*mist));
  vec3 d=normalize(vec3(ray.x,max(ray.y,0.),ray.z));vec2 p=d.xz/(abs(d.x)+d.y+abs(d.z));
  vec3 sky=texture2D(uCoastSky,vec2(p.x+p.y,p.x-p.y)*.498047+.5).rgb;
  return vec4(sky*sky*4.,amount);
}
`;
const leafVertex=`
${lighting}${haze}
uniform float uTime,uWind; varying vec3 vPlace,vLit,vThrough; varying vec2 vCut;
float hash(float n){return fract(sin(n*12.9898)*43758.5453);}
float gust(vec2 p){return .5+.34*sin(dot(p,vec2(.061,.043))-uTime*.62)+.22*sin(dot(p,vec2(-.09,.13))-uTime*1.21)+.1*sin(p.x*.31+uTime*2.1);}
// A leaf shows the light that falls on it from the front, and glows with what comes through it from behind.
void lightLeaf(vec3 world,vec3 normal,vec3 tint,float shade,float gloss,float shadowed){
  vec3 n=normalize((viewMatrix*vec4(normal,0.)).xyz),eye=normalize((viewMatrix*vec4(cameraPosition-world,0.)).xyz);
  vec3 sum=skyLight(n)*shade,through=vec3(0.);
  #if NUM_DIR_LIGHTS > 0
    vec3 l=directionalLights[0].direction,sun=directionalLights[0].color*RECIPROCAL_PI;
    if(shadowed>.5){vec2 at=castPlace(world);vec2 on=step(vec2(0.),at)*step(at,vec2(1.));sun*=1.-.86*uCastAmount*on.x*on.y*textureLod(uCast,at,0.).r;}
    float s=dot(n,l),v=dot(n,eye),front=smoothstep(-.35,.35,s*v),deep=mix(.35,1.,shade);
    sum+=sun*(abs(s)*.82+.12)*front*deep;
    through=sun*(abs(s)*.75+.25)*(1.-front)*(.55+1.1*pow(max(0.,-dot(eye,l)),4.))*deep*shade;
    vec3 h=normalize(l+eye);sum+=sun*gloss*pow(abs(dot(n,h)),18.)*shade;
    #if NUM_DIR_LIGHTS > 1
      sum+=directionalLights[1].color*RECIPROCAL_PI*max(0.,dot(n,directionalLights[1].direction))*shade;
    #endif
  #endif
  vLit=sum*tint;vThrough=through*tint;
  vHaze=coastHaze(world);
  gl_Position=uCasting>.5?castFrom(world):projectionMatrix*viewMatrix*vec4(world,1.);
}
`;
const leafFragment=`
precision highp sampler2DArray;
#include <common>
uniform sampler2DArray uLeaves; uniform float uCasting,uLeafSize;
varying vec3 vPlace,vLit,vThrough; varying vec2 vCut; varying vec4 vHaze;
void main(){
  vec4 leaf=texture(uLeaves,vec3(vPlace.xy,floor(vPlace.z+.5)));
  // Averaging a cut-out thins it: hold its cover as it shrinks into the distance.
  vec2 dx=dFdx(vPlace.xy)*uLeafSize,dy=dFdy(vPlace.xy)*uLeafSize;
  float small=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy))+1e-6));
  if(leaf.a*(1.+small*.3)<.42*vCut.x||vCut.y<fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))))discard;
  if(uCasting>.5){gl_FragColor=vec4(1.,1.,0.,1.);return;}
  vec3 color=leaf.rgb*vLit+leaf.rgb*vec3(1.35,1.25,.5)*vThrough;
  gl_FragColor=vec4(mix(color,vHaze.rgb,vHaze.a),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
// One coconut palm for every (root, form) pair: root = foot of the trunk and height, form = lean, seed, share of dead fronds.
const palmVertex=`
attribute vec4 part,root,form;
${leafVertex}
void main(){
  float high=root.w,seed=form.z,size=mix(.8,1.06,smoothstep(7.,18.,high)),breeze=uWind*gust(root.xz),turned=.25+.6*fract(seed*7.13);
  vec2 lean=form.xy;vec3 world,normal,tint;float shade=1.,gloss=.0,layer=5.;vec2 uv;
  // The whole trunk gives a little, most of it at the top.
  vec2 push=vec2(.78,.62)*breeze*high*.0075;
  vec3 top=root.xyz+vec3(lean.x+push.x,high,lean.y+push.y);
  if(part.x<.5){
    float t=position.y,a=position.x*6.28318,up=t*high,k=(1.+turned)*t-turned*t*t,dk=1.+turned-2.*turned*t;
    vec3 axis=normalize(vec3(lean.x*dk,high,lean.y*dk)),e=normalize(cross(axis,vec3(.13,0.,1.))),f=cross(e,axis);
    float girth=mix(.125,.16,smoothstep(7.,20.,high))*(1.12-.34*t)+.17*exp(-up*1.9)+.06*exp(-up*.55)+.05*smoothstep(.965,1.,t);
    girth*=1.+.035*sin(up*2.7+seed*30.)+.05*exp(-up*1.5)*sin(a*3.+seed*20.);
    normal=normalize(e*cos(a)+f*sin(a)+axis*.18*exp(-up*1.5));
    world=root.xyz+vec3(lean.x*k,up-.35*(1.-smoothstep(0.,.08,t)),lean.y*k)+vec3(push.x,0.,push.y)*t*t+(e*cos(a)+f*sin(a))*girth;
    uv=vec2(position.x,up*.82+seed*5.);
    tint=mix(vec3(.98,.95,.9),vec3(.8,.88,.6),smoothstep(.93,1.,t))*(.86+.28*hash(seed*17.));
    shade=mix(.5,1.,smoothstep(0.,.55,up))*mix(1.,.45,smoothstep(.86,.985,t));
  }else if(part.x<1.5){
    float t=position.x,across=position.y,rank=part.y,i=part.z,a1=hash(i*1.7+seed*91.),a2=hash(i*3.1+seed*47.),a3=hash(i*5.3+seed*13.);
    float dead=step(1.-form.w,rank),yaw=i*2.39996+seed*40.+(a1-.5)*.55;
    float rise=mix(1.42,-.5,pow(rank,.85))+(a2-.5)*.34,arch=mix(.34,1.45,smoothstep(0.,.55,rank))*(.72+.5*a1);
    rise=mix(rise,-1.18-.2*a2,dead);arch=mix(arch,.2,dead);
    // Fronds ride the gust: the base barely, the tip a good deal, each in its own time.
    float beat=sin(uTime*(1.3+.7*a3)+i*2.1+seed*30.),stir=uWind*(.35+.65*gust(root.xz+i));
    yaw+=stir*.035*beat;rise-=stir*.03*beat;arch+=stir*(.09*beat+.05*sin(uTime*3.1+i));
    float reach=(4.6+1.2*a3)*size*mix(.6,1.,smoothstep(0.,.22,rank))*mix(1.,.82,dead);
    vec2 out2=vec2(cos(yaw),sin(yaw));float tip=max(rise-arch,-1.52);
    vec3 d0=vec3(out2.x*cos(rise),sin(rise),out2.y*cos(rise)),d1=vec3(out2.x*cos(tip),sin(tip),out2.y*cos(tip));
    d1.xz+=vec2(.78,.62)*stir*.07;
    vec3 a=d0*reach*.5,b=a+d1*reach*.5,along=normalize((1.-t)*a+t*(b-a)),side=vec3(-out2.y,0.,out2.x);
    float roll=(a2-.5)*1.1*t+(a1-.5)*.35;vec3 up=cross(side,along);
    vec3 s2=side*cos(roll)+up*sin(roll),u2=cross(s2,along);
    // Leaflets stand up from a young midrib and hang from an old one, longest a third of the way out.
    float wide=.8*size*smoothstep(.03,.3,t)*(1.-.62*smoothstep(.4,.93,t))*(1.-.72*smoothstep(.9,1.,t))*mix(1.,.5,dead);
    float fall=mix(-.4,1.0,smoothstep(.05,.95,rank))+.25*(a3-.5);fall=mix(fall,1.25,dead);
    float e=across<0.?-1.:1.,far=abs(across);vec3 d=s2*e*cos(fall)-u2*sin(fall);
    world=top+vec3(out2.x*.1,-.05-.34*rank,out2.y*.1)+2.*(1.-t)*t*a+t*t*b+d*far*wide-vec3(0.,far*far*wide*(.16+.2*rank),0.);
    vec3 plane=cross(d,along)*e;
    normal=normalize(plane+.55*normalize(world-top+vec3(0.,1.6,0.)));
    float strip=dead>.5?3.:rank<.4?(e<0.?0.:1.):rank<.78?(a1<.5?1.:e<0.?0.:2.):2.;
    float v0=strip<.5?0.:strip<2.5?.5:1.,dir=strip<.5||strip>1.5&&strip<2.5?1.:-1.;
    uv=vec2(.004+t*.992,v0+dir*(.003+.243*far));layer=0.;
    tint=mix(vec3(1.18,1.14,.86),vec3(.8,.93,.78),smoothstep(0.,.45,rank));
    tint=mix(tint,vec3(1.12,1.0,.62),smoothstep(.72,1.,rank)*a2);tint*=.84+.32*hash(seed*17.)+.12*(a3-.5);
    tint=mix(tint,vec3(.95,.82,.7),dead);
    shade=mix(.36,1.,smoothstep(.02,.5,t))*mix(1.,.62,rank*rank)*(.86+.14*far);gloss=.38*(1.-dead);
  }else{
    float i=part.z,a1=hash(i*2.3+seed*61.),a2=hash(i*4.7+seed*19.),yaw=(floor(i/3.)*2.2+mod(i,3.)*.42)+seed*50.;
    vec3 c=vec3(cos(yaw)*(.3+.05*a1),-.34-.17*a2-.07*mod(i,3.),sin(yaw)*(.3+.05*a1));
    float r=mix(.085,.135,a1)*step(.16,a2);
    world=top+c+position*r*vec3(1.,1.2,1.);normal=position;uv=vec2(.3+.1*position.x,.4+.1*position.y);
    tint=mix(vec3(.62,.86,.3),a2>.6?vec3(1.1,.72,.3):vec3(.8,.66,.45),step(.4,a1));shade=.5+.35*position.y*.5;gloss=.25;
  }
  vPlace=vec3(uv,layer);vCut=vec2(part.x>.5&&part.x<1.5?1.:0.,1.);
  lightLeaf(world,normal,tint,shade,gloss,0.);
}
`;
// One bush for every (root, form) pair: root = foot and radius, form = height, kind, seed with tone, how many cards it
// may use; lie = the slope it stands on.
const shrubVertex=`
attribute vec4 part,root,form; attribute vec2 lie;
${leafVertex}
void main(){
  float wide=root.w,high=form.x,seed=fract(form.z),tone=floor(form.z)/16.,yaw=seed*6.28318,cs=cos(yaw),sn=sin(yaw),n=part.z;
  vec3 c=vec3(position.x*cs+position.z*sn,position.y,position.z*cs-position.x*sn);
  // Boughs swell out of the outline in a handful of lobes with dark gaps between them.
  float often=3.1+1.1*wide;vec3 q=c*often+vec3(seed*31.,seed*17.,seed*53.),k3=vec3(q.x+1.6*sin(q.z*.9),q.z*1.15+q.y,q.y*1.7-q.x*.8);
  float bough=sin(k3.x)+.8*sin(k3.y)+.6*sin(k3.z);
  vec3 swell=vec3(cos(k3.x)-.48*cos(k3.z),.8*cos(k3.y)+1.02*cos(k3.z),1.44*cos(k3.x)*cos(q.z*.9)+.92*cos(k3.y))*often;
  vec3 middle=vec3(c.x*wide*(1.+.1*bough),c.y*high*(1.+.09*bough),c.z*wide*(1.+.1*bough));
  middle.y+=dot(lie,middle.xz)*(1.-.5*c.y);middle+=root.xyz;
  vec3 normal=normalize(vec3(c.x/wide,(c.y+.12)/high,c.z/wide)),world=middle,tint;float shade;vec2 uv=vec2(.5);
  tint=mix(vec3(.84,.93,.86),vec3(1.2,1.12,.8),tone)*(form.y>.5?vec3(.95,.98,.92):vec3(1.02,1.,1.));
  if(n<-.5){
    // The heart of the bush: more leaves in near darkness, drawn in under the skirts and sunk into the ground.
    float foot=1.-smoothstep(0.,.42,position.y);
    world.xz-=(middle.xz-root.xz)*.2*foot;world.y-=.35*foot;
    vPlace=vec3(position.xz*.8+position.y*vec2(.3,.6)+seed,form.y>.5?2.:1.);vCut=vec2(0.,1.);shade=mix(.1,.3,position.y);tint*=vec3(.62,.6,.6);
  }else{
    float keep=clamp(form.w-n,0.,1.),k=hash(n*3.7+seed*77.),k2=hash(n*1.9+seed*23.),k4=hash(n*5.1+seed*7.),spin=(k-.5)*3.;
    vec3 lobed=normalize(normal-.085*(swell-c*dot(swell,c)));
    vec3 x=normalize(cross(vec3(.02,1.,.01),lobed)),y=cross(lobed,x),up;
    // Most sprays lie along the outside of the bush, tipped this way and that; every third one stands out of it.
    float tip=mod(n,3.)<.5?1.2+.5*(k2-.5):(k2-.5)*1.4;
    vec3 px=x*cos(spin)+y*sin(spin),py=y*cos(spin)-x*sin(spin);up=lobed*cos(tip)-py*sin(tip);py=py*cos(tip)+lobed*sin(tip);
    // Fewer cards from far away, each a little larger, so the bush keeps its cover.
    float leafy=(form.y>.5?.52:.45)*(.7+.6*k)*min(2.1,sqrt(max(1.,wide*(wide+high)*11./max(form.w,1.))));
    leafy=min(leafy,wide*.8)*keep;
    world+=(px*part.x+py*part.y)*leafy+up*part.w*leafy*.4+lobed*leafy*(.55*k4-.25);
    float stir=uWind*gust(middle.xz)*c.y;
    world+=vec3(.78,.1,.62)*stir*(.035+.03*sin(uTime*2.3+n*1.7))*high;
    normal=normalize(lobed+(px*part.x+py*part.y)*.3+vec3(0.,.12,0.));
    float turned=k>.5?1.:-1.;uv=vec2(.5+part.x*.455*turned,.5+part.y*.455);
    shade=mix(.38,1.,smoothstep(0.,.55,position.y))*mix(.5,1.,smoothstep(-1.6,.8,bough))*mix(.78,1.,part.w)*(.86+.28*k2);
    vPlace=vec3(uv,form.y>.5?2.:1.);vCut=vec2(1.);
  }
  lightLeaf(world,normal,tint,shade,.13,1.);
}
`;
// Leaves with a fixed place. uReach fades the low growth out where it is too small to matter.
const stillVertex=`
attribute vec3 place; attribute vec4 tint,leafNormal; uniform float uReach;
${leafVertex}
void main(){
  vec3 world=position;float stir=leafNormal.w*uWind*gust(position.xz);
  world+=vec3(.78,-.12,.62)*stir*(.14+.09*sin(uTime*2.6+position.x*3.+position.z*2.));
  vPlace=place;vCut=vec2(place.z>4.5&&place.z<5.5?0.:1.,fract(place.z)>.1?1.:1.-smoothstep(uReach*.7,uReach,distance(position.xz,cameraPosition.xz)));
  lightLeaf(world,leafNormal.xyz,tint.rgb*2.,tint.a,.1,1.);
}
`;
const groundVertex=`
${lighting}${haze}
uniform vec4 uSea; uniform float uTime; varying vec3 vWorld,vNormal2; varying vec2 vMap; varying vec4 vWash;
// The same waves the sea is drawn with, so the wet edge follows the water that made it.
float swell(vec2 p,float t){return uSea.x*(.22*sin(p.x*.38+p.y*.2+t*.65)+.13*sin(-p.x*.22+p.y*.52+t*.86))+uSea.y*(.065*sin(p.x*.9+p.y*.68+t*1.1)+.035*sin(p.x*1.72-p.y*1.36+t*1.3));}
void main(){
  vec4 world=modelMatrix*vec4(position,1.);vWorld=world.xyz;vMap=uv;vNormal2=normalize(mat3(modelMatrix)*normal);
  float t=uTime+uSea.w,now=swell(world.xz,t),was=swell(world.xz,t-.7),old=swell(world.xz,t-1.6);
  vWash=vec4(now,max(now,max(was,old-.05)),was,0.);
  vHaze=coastHaze(vWorld);
  gl_Position=projectionMatrix*viewMatrix*world;
}
`;
const groundFragment=`
precision highp sampler2DArray;
${lighting}
uniform sampler2DArray uSurfaces,uLeaves; uniform sampler2D uMap,uNoise,uCoastSky; uniform float uDetail,uFine;
varying vec3 vWorld,vNormal2; varying vec2 vMap; varying vec4 vWash,vHaze;
void main(){
  vec4 map=texture2D(uMap,vMap);
  vec3 toEye=cameraPosition-vWorld;float range=length(toEye),y=vWorld.y;vec3 eye=toEye/range;
  vec2 p=vWorld.xz;
  float broad=texture2D(uNoise,p*.0043).r,mid=texture2D(uNoise,p*.037+broad*.11).r,blot=mid*.6+broad*.4-.5;
  // A phone reads the ground once instead of twice, a little sharper to make up for it, and closer in.
  #ifdef LEAN
    const float SHARP=.7;float near=uDetail*(1.-smoothstep(9.,30.,range)),close=uDetail*(1.-smoothstep(3.,10.,range));
  #else
    const float SHARP=1.;float near=uDetail*(1.-smoothstep(14.,46.,range)),close=uDetail*(1.-smoothstep(5.,17.,range));
  #endif
  // Sand: pale and loose above the tide, dark, smooth and glossy where the last waves have been.
  float damp=1.-smoothstep(.36,.8,y+blot*.34),film=1.-smoothstep(-.06,.2,y-vWash.y-blot*.2),shade=map.r;
  vec3 color=mix(vec3(.70,.565,.40),vec3(.84,.725,.555),smoothstep(-.3,.35,blot+.12*sin(y*3.)));
  float litter;vec3 bump=vec3(0.);
  if(near>.002){
    // Grain, ripples and lace are only read where they will show.
    vec2 q=p*.43,g=mat2(.8,.6,-.6,.8)*p*1.9+.37,w=(mat2(.93,.36,-.36,.93)*p+blot*.9)*vec2(.52,.7),gx=dFdx(g)*SHARP,gy=dFdy(g)*SHARP,wx=dFdx(w)*SHARP,wy=dFdy(w)*SHARP;
    vec4 sand=textureGrad(uSurfaces,vec3(q,0.),dFdx(q)*SHARP,dFdy(q)*SHARP),fine=vec4(.498),ripple=vec4(.498);
    if(close>.01)fine=textureGrad(uSurfaces,vec3(g,0.),gx,gy);
    // Ripples only on open sand: low ones across the damp slope, sharper ones where the wind crosses the dry shelf.
    float open=(1.-map.g)*(1.-map.a)*(1.-shade),windy=open*smoothstep(.56,.8,mid)*smoothstep(1.,1.6,y)*.55,tidal=open*(1.-smoothstep(.0,.26,abs(y-.55)))*smoothstep(.5,.7,mid)*.3;
    float loose=mix(1.,.16,damp),crests=max(windy,tidal);
    if(crests>.01)ripple=textureGrad(uSurfaces,vec3(w,1.),wx,wy);
    bump.xz=(sand.rg-.498)*1.5*loose*near+(fine.rg-.498)*mix(.75,.3,damp)*close+(ripple.rg-.498)*crests*near;
    color*=1.+near*((sand.b-.5)*mix(.5,.25,damp)+(ripple.b-.5)*.22*crests)+close*(fine.b-.5)*.85;
    // Fallen leaves under the trees, small creeping leaves where it is greener: whichever there is more of.
    litter=smoothstep(.3,.55,map.g+blot*.45);float green=smoothstep(.34,.6,map.b+blot*.7);
    if(max(litter,green)>.01){
      bool grows=green>litter*.75;vec2 bed=mat2(.94,.34,-.34,.94)*p*(grows?.95:.55)+broad*1.6,dx=dFdx(bed),dy=dFdy(bed);float some=1.;
      if(grows){
        // One creeping plant to a cell, each turned and sized its own way, some missing.
        vec2 cell=floor(bed),seat=fract(bed)-.5;float h=fract(sin(dot(cell,vec2(127.1,311.7)))*43758.5453),a=h*61.,big=1.05+.9*fract(h*17.);mat2 r=mat2(cos(a),sin(a),-sin(a),cos(a))*big;
        seat=r*(seat+(vec2(fract(h*31.),fract(h*53.))-.5)*.3)+.5;dx=r*dx;dy=r*dy;bed=seat;
        some=step(.22,h)*step(abs(seat.x-.5),.5)*step(abs(seat.y-.5),.5);
      }
      vec4 leaves=textureGrad(uLeaves,vec3(bed,grows?1.:6.),dx,dy)*vec4(1.,1.,1.,some);
      color=mix(color,vec3(.20,.155,.105)*(.7+.6*mid),litter*near*.86);
      if(grows)color=mix(color,leaves.rgb*vec3(.62,.72,.5),smoothstep(.45,.6,leaves.a*(.35+green))*near);
      else{
        #ifndef LEAN
          vec4 under=textureGrad(uLeaves,vec3(bed.yx*1.31+.37,6.),dx.yx*1.31,dy.yx*1.31);
          color=mix(color,under.rgb*.46,smoothstep(.45,.6,under.a)*litter*near);
        #endif
        color=mix(color,leaves.rgb*(.55+.35*mid),smoothstep(.45,.6,leaves.a)*litter*near);
      }
    }
  }
  // From further off the same litter and low growth are only a change of colour.
  float cover=smoothstep(.25,.62,map.g+blot*.5);
  color=mix(color,mix(vec3(.20,.16,.10),vec3(.29,.235,.145),mid),cover*(1.-near)*.85);
  color=mix(color,vec3(.115,.175,.05)*(.6+.8*mid),smoothstep(.2,.55,map.b+blot*.5)*(1.-near)*.88);
  color=mix(color,vec3(.60,.50,.36)*(.9+.2*mid),map.a*.55*(1.-damp));
  // The last high tide: a thin broken band of weed, shell and stain.
  float line=y-.98-blot*.3-.05*sin(p.x*.9),wrack=exp(-line*line*260.)+.45*exp(-pow(line+.17,2.)*420.);
  color=mix(color,vec3(.27,.215,.15),clamp(wrack*smoothstep(.46,.62,mid)*.55*(1.-map.a),0.,.7));
  color*=mix(vec3(1.),vec3(.56,.49,.42),damp);
  vec3 n=normalize(vNormal2+vec3(bump.x,0.,bump.z));
  vec3 vn=normalize((viewMatrix*vec4(n,0.)).xyz);
  vec2 at=castPlace(vWorld);vec2 on=step(vec2(0.),at)*step(at,vec2(1.));
  vec2 thrown=on.x*on.y*texture2D(uCast,at).rg;float dark=max(thrown.r,thrown.g);
  // Where the shadow map does not reach, the painted shade stands in for it.
  float sunlit=(1.-uCastAmount*.9*dark)*(1.-shade*mix(.62,.3,uCastAmount));
  vec3 sum=skyLight(vn)*(1.-.68*shade)*(1.-.22*uCastAmount*dark),glint=vec3(0.);
  float glossy=max(film,damp*.38);vec3 smoothN=normalize(vNormal2+vec3(bump.x,0.,bump.z)*.22);
  #if NUM_DIR_LIGHTS > 0
    vec3 l=directionalLights[0].direction,sun=directionalLights[0].color*RECIPROCAL_PI*sunlit;
    sum+=sun*max(0.,(dot(vn,l)+.06)/1.06);
    vec3 h=normalize(l+(viewMatrix*vec4(eye,0.)).xyz);
    glint+=directionalLights[0].color*sunlit*glossy*pow(max(0.,dot(normalize((viewMatrix*vec4(smoothN,0.)).xyz),h)),mix(24.,240.,film))*mix(.05,.9,film);
    #if NUM_DIR_LIGHTS > 1
      sum+=directionalLights[1].color*RECIPROCAL_PI*max(0.,dot(vn,directionalLights[1].direction))*(1.-shade);
    #endif
  #endif
  color*=sum;
  if(glossy>.02){
    vec3 r=reflect(-eye,smoothN);r.y=abs(r.y);vec2 s=r.xz/(abs(r.x)+r.y+abs(r.z));
    vec3 sky=texture2D(uCoastSky,vec2(s.x+s.y,s.x-s.y)*.498047+.5).rgb;sky*=sky*4.;
    // Wet grains scatter most of the blue away: the sheen is paler than the sky it mirrors.
    sky=mix(vec3(dot(sky,vec3(.3,.55,.15))),sky,.35)*vec3(1.02,1.,.95);
    float f=.02+.5*pow(1.-max(0.,dot(eye,smoothN)),5.);
    color=mix(color,sky,f*glossy*(1.-.5*shade));
  }
  color+=glint;
  // The lace a wave leaves at the top of its run.
  float lip=y-vWash.x+blot*.05,edge=smoothstep(.0,.03,.05-abs(lip-.012))*uDetail;
  if(edge>.01){
    float lace=textureLod(uNoise,p*.61+blot,0.).r;
    color=mix(color,(skyLight(vn)+sum*.6)*vec3(.92,.96,.96),edge*smoothstep(.34,.62,lace+.25*(vWash.x-vWash.z)*8.)*.62);
  }
  gl_FragColor=vec4(mix(color,vHaze.rgb,vHaze.a),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
const solidVertex=`
attribute vec4 tint,surf;
${lighting}${haze}
varying vec3 vWorld,vNormal2; varying vec4 vTint,vSurf; varying vec2 vGrain;
void main(){
  vec4 world=modelMatrix*vec4(position,1.);vWorld=world.xyz;vNormal2=mat3(modelMatrix)*normal;vTint=tint;vSurf=surf;vGrain=uv;
  vHaze=coastHaze(vWorld);
  gl_Position=uCasting>.5?castFrom(vWorld):projectionMatrix*viewMatrix*world;
}
`;
const solidFragment=`
precision highp sampler2DArray;
${lighting}
uniform sampler2DArray uSurfaces; uniform sampler2D uNoise,uCoastSky; uniform float uDetail,uNight; uniform vec4 uGlint;
varying vec3 vWorld,vNormal2; varying vec4 vTint,vSurf,vHaze; varying vec2 vGrain;
void main(){
  if(uCasting>.5){gl_FragColor=vec4(0.,1.,0.,1.);return;}
  #ifndef OPAQUE
    if(vSurf.x*255.>4.5){gl_FragColor=vec4(0.,0.,0.,vTint.a*(1.-vHaze.a));return;}
  #endif
  vec3 toEye=cameraPosition-vWorld;float range=length(toEye);vec3 eye=toEye/range,n=normalize(vNormal2),color=vTint.rgb;
  float layer=floor(vSurf.x*255.+.5),near=uDetail*(1.-smoothstep(18.,60.,range)),gloss=vSurf.y,shade=vTint.a;
  if(layer>.5&&layer<1.5){
    // Stone is wrapped on from the sides it faces, each fading out before the next takes over.
    float up=abs(n.y);vec3 w=max(abs(n)-.45,0.);w*=w*w;w/=w.x+w.y+w.z;
    float stain=texture2D(uNoise,vec2(vWorld.x+vWorld.z*.7,vWorld.y*.16)*.11).r,patch2=texture2D(uNoise,vec2(vWorld.x+vWorld.y*.6,vWorld.z-vWorld.y*.8)*.043).r;
    vec3 p=vWorld*.46,dx=dFdx(p),dy=dFdy(p),bump=vec3(0.);vec4 stone=vec4(.5);
    if(near>.002){
      stone=vec4(0.);
      if(w.x>.03){vec4 s=textureGrad(uSurfaces,vec3(p.zy,2.),dx.zy,dy.zy);stone+=s*w.x;bump.zy+=(s.rg-.498)*w.x;}
      if(w.y>.03){vec4 s=textureGrad(uSurfaces,vec3(p.xz,2.),dx.xz,dy.xz);stone+=s*w.y;bump.xz+=(s.rg-.498)*w.y;}
      if(w.z>.03){vec4 s=textureGrad(uSurfaces,vec3(p.xy,2.),dx.xy,dy.xy);stone+=s*w.z;bump.xy+=(s.rg-.498)*w.z;}
      n=normalize(n+bump*1.5*near);
    }
    color*=(1.+(stone.b-.52)*1.5*near)*(.78+.44*patch2);
    // Rain runs dark down the flanks; pale lichen keeps to the tops.
    color*=1.-.34*smoothstep(.5,.78,stain)*(1.-up)*smoothstep(.4,1.4,vWorld.y);
    color=mix(color,vec3(.50,.50,.43),smoothstep(.6,.8,patch2+.12*(stone.b-.5))*smoothstep(.1,.8,vNormal2.y)*.4*smoothstep(1.,1.8,vWorld.y));
    // Between the tides: green-black weed low down, a dark wet band, a pale crust of barnacles above it.
    float tide=vWorld.y+(patch2-.5)*.5+(stain-.5)*.3;
    color=mix(color,vec3(.62,.58,.5)*(.8+.4*stone.b),.3*exp(-pow((tide-.92)/.13,2.)));
    color=mix(color,color*vec3(.42,.42,.38),1.-smoothstep(.5,.82,tide));
    color=mix(color,vec3(.055,.068,.03)*(.6+stone.b),(1.-smoothstep(.12,.5,tide))*.86);
    gloss=max(gloss,(1.-smoothstep(.25,.6,tide))*.55);
  }else if(layer>2.5&&layer<3.5){
    // Forest on a far ridge: crowns are only a mottling, lit from one side.
    vec2 q=vWorld.xz+vWorld.y*vec2(.4,.9);float crown=texture2D(uNoise,q*.021).r,tuft=texture2D(uNoise,q*.06+.3).r;
    n=normalize(n+vec3(crown-.5,0.,tuft-.5)*.9);color*=.55+.62*crown+.45*tuft;
  }else if(layer>1.5&&layer<2.5){
    vec4 wood=near>.002?texture(uSurfaces,vec3(vGrain,3.)):vec4(.5);
    color*=1.+(wood.b-.5)*1.5*near;
    // Piles standing in the sea are dark and slimy up to the tide line.
    color*=mix(vec3(1.),vec3(.34,.38,.28),1.-smoothstep(.35,.95,vWorld.y));
    n=normalize(n+normalize(cross(n,vec3(.31,.2,.93)))*(wood.g-.498)*.8*near);
  }
  vec3 vn=normalize((viewMatrix*vec4(n,0.)).xyz);
  vec2 at=castPlace(vWorld);vec2 on=step(vec2(0.),at)*step(at,vec2(1.));
  float sunlit=1.-uCastAmount*.88*on.x*on.y*texture2D(uCast,at).r;
  vec3 sum=skyLight(vn)*shade,glint=vec3(0.);
  #if NUM_DIR_LIGHTS > 0
    vec3 l=directionalLights[0].direction,sun=directionalLights[0].color*sunlit*mix(.45,1.,shade);
    sum+=sun*RECIPROCAL_PI*max(0.,dot(vn,l));
    vec3 h=normalize(l+(viewMatrix*vec4(eye,0.)).xyz);
    glint+=sun*pow(max(0.,dot(vn,h)),mix(12.,150.,gloss))*gloss*(layer>.5&&layer<1.5?.14:.5)*step(0.,dot(vn,l));
    #if NUM_DIR_LIGHTS > 1
      sum+=directionalLights[1].color*RECIPROCAL_PI*max(0.,dot(vn,directionalLights[1].direction))*shade;
    #endif
  #endif
  vec3 base=color;color*=sum*(1.-.75*vSurf.w);
  if(gloss>.02||vSurf.w>.02){
    vec3 r=reflect(-eye,n);r.y=abs(r.y);vec2 s=r.xz/(abs(r.x)+r.y+abs(r.z));
    vec3 sky=texture2D(uCoastSky,vec2(s.x+s.y,s.x-s.y)*.498047+.5).rgb;sky*=sky*4.;
    // The rougher the surface, the less of the sky it gives back at a slant, and the paler.
    float f=.04+max(gloss-.04,0.)*pow(1.-max(0.,dot(eye,n)),5.);vec3 pale=mix(vec3(dot(sky,vec3(.3,.55,.15))),sky,.25+.75*gloss*gloss);
    // Old metal mirrors a blur of all that surrounds it, tinted by the metal itself.
    color=mix(color,pale,f*gloss*.8*shade)+mix(skyLight(vn),sky,.22)*base*vSurf.w*shade*1.3;glint=mix(glint,glint*base*2.6,vSurf.w);
  }
  color+=glint;
  color+=vTint.rgb*vSurf.z*vec3(.65+3.3*uNight,.39+.28*uNight,.1-.04*uNight)*1.3;
  float solid=1.;
  if(uGlint.w>0.){vec3 d=vWorld-uGlint.xyz;color+=vec3(2.6,2.35,1.9)*uGlint.w*(exp(-dot(d,d)*1600.)+.22*exp(-dot(d,d)*130.));}
  #ifndef OPAQUE
    // Old bottle glass: clear face on, bright and closed towards its edges.
    float rim=1.-abs(dot(eye,n));solid=clamp(.3+.75*rim*rim+dot(glint,vec3(.5)),0.,1.);
  #endif
  gl_FragColor=vec4(mix(color,vHaze.rgb,vHaze.a),solid);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const layered=(data,size,layers,color,sharp=1)=>{
  const texture=new THREE.DataArrayTexture(data,size,size,layers);
  texture.format=THREE.RGBAFormat;texture.type=THREE.UnsignedByteType;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.minFilter=THREE.LinearMipmapLinearFilter;texture.magFilter=THREE.LinearFilter;texture.generateMipmaps=true;texture.anisotropy=sharp;
  if(color)texture.colorSpace=THREE.SRGBColorSpace;
  texture.needsUpdate=true;return texture;
};
// Filtering at a slant costs a phone more than it shows there.
export function createIslandLook({skyMap,economy=false}){
  const [leafSharp,groundSharp]=economy?[1,1]:[4,4];
  const flat=layered(new Uint8Array(4*SURFACE_LAYERS).fill(127),1,SURFACE_LAYERS,false),blank=new THREE.DataTexture(new Uint8Array(4),1,1);blank.needsUpdate=true;
  const shared={uCoastSky:skyMap??{value:blank},uTime:{value:0},uWind:{value:1},uNight:{value:0},uSea:{value:new THREE.Vector4(1,1,0,0)},
    uLeaves:{value:layered(new Uint8Array(4*LEAF_LAYERS),1,LEAF_LAYERS,true)},uLeafSize:{value:1},uSurfaces:{value:flat},uNoise:{value:valueTexture()},uDetail:{value:0},
    uCast:{value:blank},uCasting:{value:0},uCastAmount:{value:0},uCastBox:{value:new THREE.Vector4(0,0,1,1)},uCastSun:{value:new THREE.Vector4()},uReach:{value:30},uGlint:{value:new THREE.Vector4()}};
  const make=(name,vertexShader,fragmentShader,extra={},settings={})=>new THREE.ShaderMaterial({name,vertexShader,fragmentShader,lights:true,fog:false,uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),...shared,...extra},...settings}),both={side:THREE.DoubleSide};
  const look={shared,blank,
    palm:make('Island palms',palmVertex,leafFragment,{},both),
    shrub:make('Island scrub',shrubVertex,leafFragment,{},both),
    still:make('Island leaves',stillVertex,leafFragment,{},both),
    solid:make('Island stone and timber',solidVertex,solidFragment),
    // Bottle glass and the soft shade under small things.
    clear:make('Island glass and shade',solidVertex,solidFragment,{},{transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),
    ground(map){const material=make('Island sand',groundVertex,groundFragment,{uMap:{value:null}},economy?{defines:{LEAN:1}}:{});look.setMap(material,map);return material;},
    // Ground maps are four times as wide as deep.
    setMap(material,map){
      const deep=Math.sqrt(map.length/16),texture=new THREE.DataTexture(map,deep*4,deep);texture.magFilter=texture.minFilter=THREE.LinearFilter;texture.needsUpdate=true;
      material.uniforms.uMap.value?.dispose();material.uniforms.uMap.value=texture;
    },
    setLeaves(data,size){const old=shared.uLeaves.value;shared.uLeaves.value=layered(data,size,LEAF_LAYERS,true,leafSharp);shared.uLeafSize.value=size;old.dispose();},
    setSurfaces(data,size){const old=shared.uSurfaces.value;shared.uSurfaces.value=layered(data,size,SURFACE_LAYERS,false,groundSharp);old.dispose();look.detailed=true;},
    detailed:false,calm:false,
    update(elapsed,dt,night,calm){
      look.calm=calm;if(!calm)shared.uTime.value=elapsed;
      shared.uWind.value=calm?.5:Math.min(2.6,.9+(sea.gain-1)*1.6+sea.swell*1.4);
      shared.uNight.value=night;shared.uSea.value.set(sea.gain,sea.chop,sea.swell,sea.shift);
      if(look.detailed&&shared.uDetail.value<1)shared.uDetail.value=calm?1:Math.min(1,shared.uDetail.value+dt*1.4);
    }};
  return look;
}

export function staticMesh(set,material,name){
  const geometry=new THREE.BufferGeometry();
  for(const [key,[array,size]] of Object.entries(set.attributes))geometry.setAttribute(key,new THREE.BufferAttribute(array,size,!(array instanceof Float32Array)));
  geometry.setIndex(new THREE.BufferAttribute(set.index,1));geometry.computeBoundingSphere();
  const mesh=new THREE.Mesh(geometry,material);mesh.name=name;mesh.matrixAutoUpdate=false;
  return mesh;
}
export const tier=(template,material,capacity,name,widths={root:4,form:4})=>{
  const geometry=new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(template.position,3));geometry.setAttribute('part',new THREE.BufferAttribute(template.part,4));
  geometry.setIndex(new THREE.BufferAttribute(template.index,1));
  for(const [key,width] of Object.entries(widths)){const a=new THREE.InstancedBufferAttribute(new Float32Array(capacity*width),width);a.setUsage(THREE.DynamicDrawUsage);geometry.setAttribute(key,a);}
  geometry.instanceCount=0;
  const mesh=new THREE.Mesh(geometry,material);mesh.name=name;mesh.frustumCulled=false;mesh.matrixAutoUpdate=false;
  return mesh;
};
// Every palm and bush of both islands, sorted each frame into three levels of detail and out of the view altogether.
// The levels carry the same fronds and leaves, only more or less finely cut, so moving between them does not show.
export function createPlants(plans,look,economy){
  const palms=plans.flatMap(plan=>plan.palms),shrubs=plans.flatMap(plan=>plan.shrubs);
  const trees=[economy?1:0,2,3].map((cut,level)=>tier(palmTemplate(cut),look.palm,palms.length,'Coconut palms '+level));
  const bushes=[[economy?84:110,true],[economy?40:52,false],[22,false]].map(([cards,bulged],level)=>Object.assign(tier(shrubTemplate(cards,bulged),look.shrub,shrubs.length,'Beach scrub '+level,{root:4,form:4,lie:2}),{cards}));
  const near=economy?17:24,mid=economy?48:70,frustum=new THREE.Frustum(),ball=new THREE.Sphere(),projection=new THREE.Matrix4(),last=new THREE.Matrix4();
  let drawn=false;
  function fill(tiers){for(const mesh of tiers){mesh.geometry.instanceCount=0;mesh.visible=false;}}
  function add(mesh,plant){
    const {geometry}=mesh,i=geometry.instanceCount++;mesh.visible=true;
    for(const key in plant.place){const from=plant.place[key],{array}=geometry.attributes[key],n=from.length;for(let k=0;k<n;k++)array[i*n+k]=from[k];}
  }
  function flush(tiers){
    for(const {geometry} of tiers)if(geometry.instanceCount)for(const a of Object.values(geometry.attributes))if(a.isInstancedBufferAttribute){a.clearUpdateRanges();a.addUpdateRange(0,geometry.instanceCount*a.itemSize);a.needsUpdate=true;}
  }
  return {meshes:[...trees,...bushes],
    sees:(x,y,z,r)=>{ball.center.set(x,y,z);ball.radius=r;return !drawn||frustum.intersectsSphere(ball);},
    // Until there are leaves to draw, one empty mesh of each stays in the scene so that its shader is compiled in time.
    update(eye,camera,leafy){
      if(!leafy)return;
      if(camera){projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);if(drawn&&projection.equals(last))return;last.copy(projection);frustum.setFromProjectionMatrix(projection);}
      drawn=true;
      const stands=[[],[],[]],clumps=[[],[],[]];
      for(const p of palms){
        const [x,y,z,high]=p.place.root,[lx,lz]=p.place.form;
        ball.center.set(x+lx*.6,y+high*.62,z+lz*.6);ball.radius=high*.42+5.2;
        if(camera&&!frustum.intersectsSphere(ball))continue;
        const d=eye?Math.hypot(eye.x-x,eye.z-z):200;
        stands[d<near?0:d<mid?1:2].push(p);
      }
      for(const s of shrubs){
        const [x,y,z,wide]=s.place.root,[high]=s.place.form;
        ball.center.set(x,y+high*.5,z);ball.radius=wide*1.4+.6;
        if(camera&&!frustum.intersectsSphere(ball))continue;
        // Cards wanted: enough to cover the bush close up, thinning smoothly with distance.
        const d=eye?Math.max(1,Math.hypot(eye.x-x,eye.y-y,eye.z-z)-wide):200,area=wide*(wide+high);
        const want=Math.min(area*(economy?13:17)*Math.max(0,Math.min(1,(economy?7:10)/d)-.08)+7+Math.min(15,area*1.4),bushes[0].cards);
        const level=want>bushes[1].cards||d<9?0:want>bushes[2].cards?1:2;
        s.place.form[3]=Math.min(want,bushes[level].cards);
        clumps[level].push(s);
      }
      for(const [tiers,lists] of [[trees,stands],[bushes,clumps]]){
        // A straggler or two is cheaper drawn with the next finer level than on its own.
        for(let level=2;level;level--)if(lists[level].length<3&&lists[level-1].length)lists[level-1].push(...lists[level].splice(0));
        fill(tiers);lists.forEach((list,level)=>{for(const plant of list)add(tiers[level],plant);});
      }
      flush(trees);flush(bushes);
    }};
}
export function castingPalms(plan,look){
  const mesh=tier(palmTemplate(3),look.palm,plan.palms.length,'Palm shadows'),{root,form}=mesh.geometry.attributes;
  plan.palms.forEach((p,i)=>{root.array.set(p.place.root,i*4);form.array.set(p.place.form,i*4);});
  mesh.count=plan.palms.length;return mesh;
}
// The sun's own shadows of palms, stones and timber on the island being visited: everything is flattened along the light
// into one small map, redrawn only when the light has moved a fraction of a degree. No extra program: the same materials
// draw it with uCasting set, into a target that passes for the canvas so that three.js keeps the compiled shaders.
export function createShade(look,economy){
  const {blank}=look;
  const width=economy?768:1280,height=economy?320:512,target=new THREE.WebGLRenderTarget(width,height,{depthBuffer:false,generateMipmaps:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
  target.isXRRenderTarget=true;target.texture.colorSpace=THREE.SRGBColorSpace;target.texture.internalFormat='RGBA8';
  const {shared}=look,sun=new THREE.Vector3(),clear=new THREE.Color(),drawn=new THREE.Vector2(1e9,0);let place=-1,level=0;
  shared.uCast.value=target.texture;
  return {
    get place(){return place;},
    // Shadows run this far for each metre of height, and fade as the light nears the horizon.
    aim(light){
      sun.copy(light).normalize();const flat=Math.max(.16,sun.y);
      shared.uCastSun.value.x=sun.x/flat;shared.uCastSun.value.y=sun.z/flat;
      level=THREE.MathUtils.smoothstep(sun.y,.03,.14);
    },
    stale(isle){const s=shared.uCastSun.value;return level>0&&(isle!==place||Math.hypot(s.x-drawn.x,s.y-drawn.y)>.012*(1+s.x*s.x+s.y*s.y));},
    fade(isle){shared.uCastAmount.value=isle===place?level:0;},
    draw(renderer,scene,camera,isle,box,meshes){
      const s=shared.uCastSun.value,before=renderer.getRenderTarget(),alpha=renderer.getClearAlpha();renderer.getClearColor(clear);
      place=isle;drawn.set(s.x,s.y);s.z=s.x;s.w=s.y;
      shared.uCastBox.value.set(box[0],box[1],1/(box[2]-box[0]),1/(box[3]-box[1]));
      const touched=new Set();shared.uCasting.value=1;shared.uCast.value=blank;
      renderer.setRenderTarget(target);renderer.setClearColor(0,0);renderer.clear(true,false,false);
      for(const mesh of meshes){
        // A stand of trees kept only for its shadow is empty in every other drawing.
        if(mesh.count)mesh.geometry.instanceCount=mesh.count;
        touched.add(mesh.material);mesh.material.uniformsNeedUpdate=true;renderer.renderBufferDirect(camera,scene,mesh.geometry,mesh.material,mesh,null);
        if(mesh.count)mesh.geometry.instanceCount=0;
      }
      shared.uCasting.value=0;shared.uCast.value=target.texture;for(const material of touched)material.uniformsNeedUpdate=true;
      renderer.setRenderTarget(before);renderer.setClearColor(clear,alpha);
      shared.uCastAmount.value=level;
    }};
}
