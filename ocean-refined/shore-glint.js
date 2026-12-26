import * as T from './vendor/three.module.min.js';

// How something not yet found is noticed: a glint and two quiet notes, from as far as this, in metres.
export const reach=16;

// When it is heard: once as it comes within reach, then once for each stretch closer. Standing still and walking away are
// silent, and right beside it the thing itself takes over. Given the nearest thing, how far it is, how far round it lies
// from where the visitor looks (left is positive) and a clock, this answers with the sound to make, or nothing.
export function createCall(){
  let thing=null,last=Infinity,at=-Infinity;
  return (next,distance,side,clock)=>{
    if(next!==thing){thing=next;last=Infinity;}
    if(!next)return null;
    if(distance<2.8||distance>last-1.7||clock-at<1.2){last=Math.max(last,distance);return null;}
    const first=last===Infinity,turn=Math.abs(side);
    last=distance;at=clock;
    return {first,near:1-.88*distance/reach,pan:-Math.sin(side)*.7,
      where:turn<.6?'ahead':turn>2.4?'behind you':side>0?'on your left':'on your right'};
  };
}

// One small star, as if the light caught the thing, stronger as the visitor comes closer.
export function createGlint(root){
  const size=64,data=new Uint8Array(size*size*4).fill(255);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=Math.abs((x+.5)/size*2-1),v=Math.abs((y+.5)/size*2-1);
    data[(y*size+x)*4+3]=255*T.MathUtils.smoothstep(1-Math.sqrt(u)-Math.sqrt(v),0,.34);
  }
  const map=new T.DataTexture(data,size,size);
  map.minFilter=map.magFilter=T.LinearFilter;map.needsUpdate=true;
  // Not additive: over pale sand at noon only a drawn star can be seen.
  const star=new T.Sprite(new T.SpriteMaterial({map,color:'#fffbea',transparent:true,depthWrite:false,fog:false,toneMapped:false}));
  star.name='Glint';star.renderOrder=4;star.visible=false;root.add(star);
  return {
    hide(){star.visible=false;},
    show(at,camera,distance,time,calm){
      const near=1-distance/reach,flash=calm ? .8 : .35+.65*Math.pow(Math.max(0,Math.sin(time*2.1)),3);
      star.visible=true;
      // On its upper rim, in front of its own shape, and still hidden by a palm or a rock between them.
      star.position.copy(at).lerp(camera.position,Math.min(.5,.4/distance));star.position.y-=.1;
      star.scale.setScalar(distance*(.1+.05*near)*(.55+.45*flash));
      star.material.opacity=flash*(.6+.4*near)*T.MathUtils.smoothstep(distance,2.4,3.4);
    }
  };
}
