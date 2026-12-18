// The same small growth record drives the gallery, the print and the reef.
// Only the shape goes into tab storage. No photographs or location history.
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const arms = 11;

export function encodeDive(record) {
  const { track, profile, maxDepth } = record;
  let distance = 0, seed = 2166136261;
  const mix = n => { seed = Math.imul(seed ^ Math.round(n * 10), 16777619); };
  // Time selects a sector from left to right. Depth extends it, turns
  // bend its branches and swimming farther gives the fan a denser lace.
  const sectors = Array.from({length:arms}, () => [0, 0, 0]);
  for (let i = 0; i < track.length; i++) {
    const [x,z] = track[i], [px,pz] = track[i-1] || track[i];
    const [time, depth] = profile[i+1] || profile.at(-1);
    const part = sectors[clamp(Math.floor(arms*time/record.time), 0, arms-1)];
    const dx=x-px, dz=z-pz;
    distance += Math.hypot(dx,dz);
    part[0] += depth;
    part[1] += dx*.85+dz*.52;
    part[2]++;
    mix(x); mix(z); mix(depth);
  }
  for (const id of Object.keys(record.seen)) for (const letter of id) mix(letter.charCodeAt(0));
  const genes = sectors.map(([d,b,n],i) => {
    // Short dives can have fewer samples than sectors.
    const depth = n ? d/n : profile[Math.round((profile.length-1)*(i+.5)/arms)][1];
    return [Math.round(depth*10)/10, Math.round(100*Math.tanh(b/7))/100];
  });
  return { seed: seed>>>0, genes, distance:Math.round(distance), depth:Math.round(maxDepth*10)/10,
    number:record.number, sightings:Object.keys(record.seen).length };
}

export function randomStream(seed) {
  return () => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}

// Branches have a little relief out of the fan's plane. The print is a
// projection of these very same joints, without the current's motion.
export function growFan(shape) {
  const rand=randomStream(shape.seed);
  const jitter=()=>rand()-.5;
  const stems=[], tips=[];
  const rich=Math.min(1, Math.sqrt(shape.distance/240));
  const root={x:0,y:0,z:0,r:.037,birth:0};
  const fork={x:jitter()*.05,y:.115,z:.01,r:.026,birth:.047};
  stems.push({a:root,b:fork,level:-1});
  for(let i=0;i<arms;i++){
    const [depth,bend]=shape.genes[i], u=i/(arms-1);
    const bearing=(u-.5)*2.68 + .075*jitter();
    const length=.74+.27*depth/Math.max(1,shape.depth)+.16*jitter();
    const phase=u*.69;
    function shoot(parent,angle,reach,level,lean){
      let a=parent;
      const curl=lean*.22+jitter()*.37;
      for(let k=1;k<=4;k++){
        const dir=angle+curl*k/4+jitter()*.35+(level===0?bearing*(k-2.5)*.21:0);
        const y=a.y+Math.cos(dir)*reach/4;
        const b={
          x:a.x+Math.sin(dir)*reach*.26,
          y:Math.max(.063,y),
          z:a.z+reach*(jitter()*.12+Math.sin(i*3+level*.7)*.061),
          r:(.014-.006*k/4)*Math.pow(.64,level),
          birth:.051+phase+.226*(level+k/4)/5
        };
        stems.push({a,b,level});
        // Lateral branchlets fill out the lace between the large forks.
        if(level>0 && level<4 && k%2===0){
          const side=dir+(k===2?-1:1)*(.42+rand()*.64);
          const span=reach*(.28+rand()*.52);
          const spur={x:b.x+Math.sin(side)*span,y:Math.max(.046,b.y+Math.cos(side)*span),
            z:b.z+span*jitter()*.25,r:b.r*.52,birth:b.birth+.026};
          stems.push({a:b,b:spur,level:level+1});
          for(const off of [-.34,.28]){
            const d=side*.74+off;
            stems.push({a:spur,b:{x:spur.x+Math.sin(d)*span*.44,
              y:Math.max(.04,spur.y+Math.cos(d)*span*.44),z:spur.z,r:b.r*.32,birth:spur.birth+.014},level:4});
          }
        }
        a=b;
      }
      if(level===4){
        tips.push(a);
        return;
      }
      const split=.21+rand()*.37;
      const middle=angle*.59+bearing*.31+curl;
      const children=rand()<.23+rich*.21?3:2;
      for(let j=0;j<children;j++){
        const side=j/(children-1)*2-1;
        shoot(a,middle+side*split,reach*(.73+jitter()*.24),level+1,lean*.65);
      }
    }
    shoot(fork,bearing,length*.335,0,bend);
  }
  const width=Math.max(...stems.map(({b})=>Math.abs(b.x)));
  const height=Math.max(...stems.map(({b})=>b.y));
  // Keep the natural aspect ratio. All consumers use a 2 x 1.24 frame.
  const scale=Math.min(1/width,1.24/height);
  for(const {b} of stems){b.x*=scale;b.y*=scale;b.z*=scale;}
  stems.sort((s,t)=>s.b.birth-t.b.birth);
  tips.sort((a,b)=>a.x-b.x);
  return {stems,tips};
}

export function palette(shape) {
  if(shape.depth>24)return ['#922f47','#ce4350','#eb6260','#ff8d72','#ffb486','#ffe4b0'];
  if(shape.depth>11)return ['#9b432e','#d95b39','#f37d43','#ffab62','#ffcd88','#fff0c8'];
  return ['#87512c','#bd7136','#eb9c4d','#ffc879','#ffe0a0','#fff1d2'];
}
