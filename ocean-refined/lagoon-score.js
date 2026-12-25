// A slow original 6/8 score. The same motif moves from bright, short
// mallet notes on the sand to long, filtered chords on the reef.
const harmony=[
  [38,57,61,64,66],[35,54,57,62,66],[31,55,59,62,69],[33,52,57,62,64],
  [30,54,57,61,64],[35,54,57,62,66],[31,55,59,62,69],[33,57,61,64,71]
];
const phrases=[
  [69,null,76,78,null,76],[74,71,null,69,null,null],
  [67,null,71,74,78,null],[76,null,74,null,null,null],
  [73,76,null,81,78,null],[74,null,71,69,null,66],
  [67,null,74,71,null,69],[64,null,69,null,null,null]
];
const hz=n=>440*2**((n-69)/12);
export function lagoonScore(ctx,bus,noise){
  const music=ctx.createGain(),tone=ctx.createBiquadFilter(),delay=ctx.createDelay(),repeat=ctx.createGain();
  tone.type='lowpass';tone.frequency.value=2800;music.gain.value=0;
  music.connect(bus);tone.connect(music);
  delay.delayTime.value=.62;repeat.gain.value=.23;
  tone.connect(delay);delay.connect(repeat);repeat.connect(music);repeat.connect(delay);
  function voice(output,at,freq,life,volume,attack=.009,end=freq,pan=0){
    const source=ctx.createOscillator(),env=ctx.createGain(),stereo=ctx.createStereoPanner();
    source.frequency.setValueAtTime(freq,at);source.frequency.exponentialRampToValueAtTime(end,at+life);
    stereo.pan.value=pan;env.gain.setValueAtTime(0,at);env.gain.linearRampToValueAtTime(volume,at+attack);
    env.gain.exponentialRampToValueAtTime(.00001,at+life);
    source.connect(env).connect(stereo).connect(output);
    source.start(at);source.stop(at+life+.01);
  }
  function rustle(at,frequency,length,gain){
    const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),env=ctx.createGain();
    src.buffer=noise;filter.type='bandpass';filter.Q.value=.66;
    filter.frequency.setValueAtTime(frequency,at);filter.frequency.exponentialRampToValueAtTime(frequency*.42,at+length);
    env.gain.setValueAtTime(0,at);env.gain.linearRampToValueAtTime(gain,at+.022);
    env.gain.exponentialRampToValueAtTime(.0001,at+length);
    src.connect(filter).connect(env).connect(bus);src.start(at,Math.random());src.stop(at+length);
  }
  function cue(name,at=ctx.currentTime){
    if(name==='splash'){rustle(at,2600,.74,.39);rustle(at+.11,820,.8,.48);}
    if(name==='gear'){rustle(at,800,.39,.35);voice(bus,at+.11,918,.14,.041);voice(bus,at+.17,510,.17,.039);}
    // Close to something not yet found: the first two notes of a find, fuller as it comes near, from the side it lies on.
    if(name.near)[74,78].forEach((n,i)=>voice(bus,at+i*.15,hz(n),1.15,.033*name.near,.025,hz(n)*1.002,name.pan));
    if(name==='find'||name==='pulse'){
      const notes=name==='find'?[74,78,81,88]:[50,57,64];
      notes.forEach((n,i)=>voice(bus,at+i*.105,hz(n),1.15,.033,.025,hz(n)*1.002,i*.28-.42));
    }
  }
  let next=.08,beat=0,stepAt=0,birdAt=4,lastAmount;
  function tick(time,s,amount,shore){
    const wet=s.under>.55;
    if(lastAmount!==amount){music.gain.setTargetAtTime(amount,time,.17);lastAmount=amount;}
    tone.frequency.setTargetAtTime(wet?620:shore?.land?3800:2200,time,.6);
    if(next<time)next=time+.04;
    while(next<time+.55){
      const bar=Math.floor(beat/6)%8,i=beat%6,chord=harmony[bar],at=next;
      if(amount>0){
        if(!i){
          voice(tone,at,hz(chord[0]),4.2,.105,.16);
          chord.slice(1).forEach((n,j)=>voice(tone,at+j*.031,hz(n),6,.049,.67,hz(n)*1.003,j*.38-.58));
        }
        const note=phrases[bar][i];
        if(note!==null&&(!wet||i%2===0)){
          const f=hz(note-(wet?12:0)),pan=Math.sin(beat*.71)*.46;
          voice(tone,at,f,2.5,.099,.008,f*.998,pan);
          voice(tone,at,f*2.005,.61,.031,.005,f*2,pan);
        }
        if(shore?.land&&(i===1||i===4))voice(tone,at,hz(chord[2]+12),.68,.054,.012);
      }
      beat++;next+=.414;
    }
    if(shore?.active&&shore.speed>.45&&time>=stepAt){
      if(shore.land){
        rustle(time,1440+Math.random()*620,.24,.24);voice(bus,time,142,.14,.036,.015,71);
      }else rustle(time,1180,.64,.28);
      stepAt=time+(shore.land ? .41 : .88);
    }
    if(!wet&&time>=birdAt&&s.storm<.25){
      const pan=Math.sin(time*.45)*.77;
      voice(bus,time,1090,.36,.011,.06,660,pan);
      voice(bus,time+.24,1390,.42,.008,.03,780,pan);
      birdAt=time+9+Math.random()*19;
    }
  }
  return {tick,cue};
}
