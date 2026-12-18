import {palette, randomStream} from './memory-coral.js';

const ink='#f0f0db', green='#9edace';
export const clock=t=>[Math.floor(t/60),Math.floor(t%60)].map(i=>String(i).padStart(2,'0')).join(':');
export const serial=n=>String(n).padStart(2,'0');
export const variety=shape=>shape.depth>24?'Vermilion fan':shape.depth>11?'Copper fan':'Honey fan';

function backdrop(ctx,w,h,seed){
  const rand=randomStream(seed),wash=ctx.createRadialGradient(w*.5,h*.41,0,w*.5,h*.41,w*.74);
  wash.addColorStop(0,'#144650');wash.addColorStop(.7,'#082e3b');wash.addColorStop(1,'#041c29');
  ctx.fillStyle=wash;ctx.fillRect(0,0,w,h);
  for(let i=0;i<w*5;i++){
    const r=.24+rand()**6*w*.0014;
    ctx.fillStyle=i%17?'#d2ede414':'#e2fff753';
    ctx.fillRect(rand()*w,rand()*h,r,r);
  }
}
function dot(ctx,x,y,r,color){
  ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
}
function mount(ctx,w,h,base){
  ctx.translate(w*.5,base);ctx.scale(w*.44,-w*.44);
  ctx.lineWidth=.0012;ctx.strokeStyle='#9be8da28';
  for(const r of [.33,.66,1,1.31]){
    ctx.beginPath();ctx.arc(0,0,r,0,Math.PI);ctx.stroke();
  }
  for(let i=0;i<=90;i++){
    const a=i*Math.PI/90,x=Math.cos(a),y=Math.sin(a),r=i%5?.985:.956;
    ctx.beginPath();ctx.moveTo(x*r,y*r);ctx.lineTo(x,y);ctx.stroke();
  }
  ctx.beginPath();ctx.moveTo(-1.02,-.016);ctx.lineTo(1.02,-.016);ctx.stroke();
  ctx.lineCap='round';
}

// A retained drawing lets playback add only the new branch tips per frame.
export function illustration(canvas,fan,shape,marks){
  const w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d');
  const plate=document.createElement('canvas');
  plate.width=w;plate.height=h;
  const layer=plate.getContext('2d'),colors=palette(shape);
  const base=h*.93;
  let next=0,previous=-1;
  function grow(t){
    if(previous<0||t<previous){
      next=0;
      layer.setTransform(1,0,0,1,0,0);
      backdrop(layer,w,h,shape.seed);mount(layer,w,h,base);
    }
    for(;next<fan.stems.length&&fan.stems[next].b.birth<=t;next++){
      const {a,b,level}=fan.stems[next];
      const r=b.r*2;
      layer.lineWidth=Math.max(.0013,r);
      layer.strokeStyle=colors[level+1];
      layer.beginPath(); layer.moveTo(a.x,a.y);layer.lineTo(b.x,b.y);layer.stroke();
      if(level<2){
        layer.lineWidth=r*.28;layer.strokeStyle='#ffdfae85';
        layer.beginPath();layer.moveTo(a.x-r*.17,a.y);layer.lineTo(b.x-r*.17,b.y);layer.stroke();
      }
      if(level>1)dot(layer,b.x,b.y,r*.89,'#fff3c885');
    }
    previous=t;
    ctx.drawImage(plate,0,0);
    ctx.save();ctx.translate(w*.5,base);ctx.scale(w*.44,-w*.44);
    for(const m of marks){
      if(m.fraction>t||m.tip.birth>t)continue;
      const p=m.tip;
      dot(ctx,p.x,p.y,.027,'#fff4b62e');
      dot(ctx,p.x,p.y,.013,'#603a21');
      dot(ctx,p.x,p.y,.010,'#fff5ba');
    }
    ctx.restore();
  }
  return grow;
}

// The print is drawn at its own resolution and never reads the WebGL canvas.
export function savePrint(record,shape,fan,marks){
  const sheet=document.createElement('canvas'),art=document.createElement('canvas');
  sheet.width=1600;sheet.height=2000;art.width=1460;art.height=935;
  illustration(art,fan,shape,marks)(1);
  const g=sheet.getContext('2d');
  backdrop(g,1600,2000,shape.seed);
  g.strokeStyle='#92cabc85';g.lineWidth=2;g.strokeRect(45,45,1510,1910);
  const line=y=>{g.beginPath();g.moveTo(106,y);g.lineTo(1494,y);g.stroke();};
  function text(label,x,y,size,align='left',font='monospace',color=green){
    g.font=size+'px '+font;g.fillStyle=color;g.textAlign=align;g.fillText(label,x,y);
  }
  const date=new Date(record.started).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});
  text('M E M O R Y   R E E F',106,147,29);
  text('DIVE   /   '+serial(shape.number),1494,147,29,'right');
  line(193);
  text(variety(shape),800,355,116,'center','Georgia, serif',ink);
  text(date.toUpperCase(),800,428,28,'center');
  g.drawImage(art,70,495);
  line(1496);
  const facts=[['DURATION',clock(record.time)],['MAX DEPTH',shape.depth.toFixed(1)+' m'],['TRACK',shape.distance+' m'],['SPECIES',String(shape.sightings)]];
  facts.forEach(([label,value],i)=>{
    const x=269+i*354;
    text(label,x,1589,25,'center');text(value,x,1678,58,'center','Georgia, serif',ink);
  });
  line(1756);
  text('Grown from the path of a single dive',106,1860,36,'left','Georgia, serif',ink);
  text('ANSHUL RAMPRASAD',1494,1860,26,'right');
  sheet.toBlob(blob=>{
    if(!blob)return;
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download='memory-reef-dive-'+serial(shape.number)+'.png';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  },'image/png');
}
