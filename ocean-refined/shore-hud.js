import * as T from './vendor/three.module.min.js';
import {shoreHelp,shoreIcon} from './shore-controls.js';

// What the island shows. At rest that is two buttons, with a stick and a jump button for thumbs. Then the one thing that can
// be done here, on a line to the thing itself; a line about what just happened; a menu and a journal when asked for.
// What is possible, and doing it, is island-walk.js. The parts are the world kit's (world-ui.css); island.css places them.
const input=()=>document.documentElement.dataset.input;
const clamp=T.MathUtils.clamp;

export function createShoreHud({act,back,jump,turnCamp,cancelCamp,rows,page}){
  const ui=document.createElement('section');
  ui.id='island-walk';ui.hidden=true;ui.tabIndex=-1;ui.setAttribute('aria-label','Island');
  ui.innerHTML=`<button id="leave-shore" class="w-btn w-round" type="button">${shoreIcon('back')}</button>
    <button id="shore-more" class="w-btn w-round" type="button" aria-label="Menu" aria-expanded="false" aria-controls="shore-menu" aria-keyshortcuts="M">${shoreIcon('menu')}${shoreIcon('x')}</button>
    <div id="shore-menu" class="w-card" role="group" aria-label="Menu" hidden></div>
    <section id="shore-journal" class="w-card" aria-labelledby="shore-journal-title" hidden></section>
    <p id="shore-note" class="w-note" aria-hidden="true" hidden></p>
    <p id="shore-say" role="status"></p>
    <div id="shore-pin" hidden><button id="shore-tag" class="w-tag" type="button"><span class="w-key" aria-hidden="true"></span><span></span><small></small></button></div>
    <div id="shore-foot">
      <output id="shore-read" class="w-read" aria-live="off" hidden></output>
      <button id="shore-do" class="w-btn" type="button" hidden><span class="w-key" aria-hidden="true"></span><span></span></button>
      <div id="shore-camp" role="group" aria-label="Place your camp" hidden>
        <p class="w-note">${shoreIcon('camp')}<output id="camp-fit" aria-live="polite"></output></p>
        <button id="camp-turn" class="w-btn" type="button" aria-keyshortcuts="Z X">${shoreIcon('turn')}<span>Turn</span><kbd aria-hidden="true">Z X</kbd></button>
        <button id="camp-cancel" class="w-btn" type="button" aria-keyshortcuts="Escape">${shoreIcon('x')}<span>Cancel</span><kbd aria-hidden="true">Esc</kbd></button>
      </div>
    </div>
    <div id="shore-stick" class="w-stick" role="img" aria-label="Thumb stick: walk, swim or steer"><i></i></div>
    <div id="shore-thumb" class="w-thumb">
      <button id="shore-jump" type="button" aria-label="Jump" aria-keyshortcuts="Space">${shoreIcon('jump')}</button>
      <button id="shore-act" class="w-act" type="button" hidden></button>
    </div>
    <div id="shore-fade" hidden></div>
    ${shoreHelp}`;
  document.body.append(ui);
  const el=id=>ui.querySelector(id),write=(node,text)=>{if(node.textContent!==text)node.textContent=text;};
  const leave=el('#leave-shore'),more=el('#shore-more'),menu=el('#shore-menu'),journal=el('#shore-journal');
  const line=el('#shore-note'),voice=el('#shore-say'),pin=el('#shore-pin'),tag=el('#shore-tag'),plain=el('#shore-do'),thumb=el('#shore-act');
  const read=el('#shore-read'),camp=el('#shore-camp'),fit=el('#camp-fit'),leap=el('#shore-jump'),fade=el('#shore-fade');

  // One thumb can press while the other holds the stick, and a second finger never makes a click. So a finger or a pen acts
  // when it lifts, and the browser is kept from sending a late click to whatever has taken the button's place by then. With
  // the other thumb down there is no click to stop, and the event may not be cancelable.
  function press(button,run){
    button.addEventListener('touchend',e=>{
      if(e.cancelable)e.preventDefault();
      const lifted=[...e.changedTouches].find(({target})=>button.contains(target)),r=button.getBoundingClientRect();
      if(lifted&&lifted.clientX>=r.left&&lifted.clientX<=r.right&&lifted.clientY>=r.top&&lifted.clientY<=r.bottom)run(e);
    });
    button.addEventListener('click',run);
  }
  press(leave,back);press(leap,jump);press(thumb,act);press(tag,act);press(plain,act);
  press(el('#camp-turn'),()=>turnCamp(1));press(el('#camp-cancel'),cancelCamp);

  // Notes: one line at a time. A note that can wait is said after the one on screen.
  let until=0,now=0,waiting=[],owed='';
  function say(text){voice.textContent='';voice.textContent=text;}
  function show({text,name='',icon='',hold}){
    line.replaceChildren();
    if(icon)line.insertAdjacentHTML('afterbegin',shoreIcon(icon));
    const words=document.createElement('span');
    if(name)words.append(Object.assign(document.createElement('b'),{textContent:name}),text?' ':'');
    words.append(text);line.append(words);line.hidden=false;
    until=now+(hold??Math.max(3.6,1.6+(name+' '+text).split(' ').length*.32));say((name+' '+text).trim());
  }
  function note(text,options={}){
    const entry={...options,text};
    if(options.after&&!line.hidden){waiting.push(entry);return;}
    waiting=[];show(entry);
  }
  function quiet(){waiting=[];line.hidden=true;}
  // Words for a screen reader alone. They wait for a note that is still being read.
  function aside(text){if(line.hidden)say(text);else waiting.push({text,aside:true});}
  function next(){
    line.hidden=true;
    while(line.hidden&&waiting.length){const entry=waiting.shift();if(entry.aside)say(entry.text);else show(entry);}
    if(line.hidden&&owed){say(owed);owed='';}
  }

  // The tag stands at the thing, or at the edge of the view on the side where the thing is.
  const spot=new T.Vector3();
  let shown='',size=[0,0],bounds=null;
  const measure=()=>{bounds=null;};
  addEventListener('resize',measure);globalThis.visualViewport?.addEventListener('resize',measure);
  function frame(){
    const r=leave.getBoundingClientRect(),W=innerWidth,H=innerHeight,stacked=W<620;
    // Notes sit between the two buttons on a wide screen and under them on a narrow one; a tag never covers either.
    return bounds={W,H,left:r.left,right:W-r.left,top:r.bottom+(stacked?64:10),bottom:H-(input()==='touch'?148:88)};
  }
  function stand(at,camera){
    spot.copy(at).project(camera);
    const ahead=spot.z<1,{W,H,left,right,top,bottom}=bounds??frame();
    if(pin.hidden===ahead)pin.hidden=!ahead;
    if(!ahead)return;
    if(!size[0])size=[tag.offsetWidth,tag.offsetHeight];
    const px=(spot.x+1)*W/2,py=(1-spot.y)*H/2,x=clamp(px,left+22,Math.max(left+22,right-size[0]+22)),y=clamp(py,top+size[1]+30,Math.max(top+size[1]+30,bottom));
    pin.style.transform='translate('+x.toFixed(1)+'px,'+y.toFixed(1)+'px)';
    pin.dataset.edge=String(Math.abs(px-x)>8||Math.abs(py-y)>8);
    pinned.x=x;pinned.y=y;
  }
  const pinned={x:0,y:0};
  function offer(o,camera){
    const signature=o?[o.verb,o.thing,o.name,Boolean(o.at),input()].join('|'):'';
    if(signature!==shown){
      shown=signature;size=[0,0];bounds=null;owed='';
      const key=input()==='gamepad'?'A':'F';
      pin.hidden=!o?.at;plain.hidden=!o||Boolean(o.at);thumb.hidden=!o;
      if(o){
        const [k,verb,thing]=tag.children;
        write(k,key);write(verb,o.verb);write(thing,input()==='touch'?o.name??o.thing:o.thing??'');
        write(plain.children[0],key);write(plain.children[1],o.verb);
        thumb.innerHTML=shoreIcon(o.icon)+'<span>'+o.verb+'</span>';
        const whole=[o.verb,o.thing].filter(Boolean).join(' ');
        for(const button of [tag,plain,thumb])button.setAttribute('aria-label',whole);
        // Something that comes within reach while a note is read is spoken after it, if it still is by then.
        const words=whole+(input()==='touch'?'':'. Press '+key+'.');
        if(line.hidden)say(words);else owed=words;
      }
    }
    if(o?.at)stand(o.at,camera);
  }

  // The menu and the journal: one at a time, and gone as soon as the visitor moves on.
  let card=null,items=[];
  const cell=({icon,label,sub,key,count},i)=>`<li><button class="w-row" type="button" data-row="${i}">${icon}<span>${label}${sub?`<small>${sub}</small>`:''}</span>${count?`<output>${count}</output>`:key?`<kbd aria-hidden="true">${key}</kbd>`:''}</button></li>`;
  function fill(box,list){
    items=list;return `<ul class="w-rows">${list.map((item,i)=>cell({...item,icon:shoreIcon(item.icon)},i)).join('')}</ul>`;
  }
  function paintJournal(isle){
    const {title,lead,entries,other}=page(isle);
    journal.innerHTML=`<header><h2 id="shore-journal-title">${title}</h2><button id="shore-journal-close" class="w-btn w-round w-bare" type="button" aria-label="Close the journal">${shoreIcon('x')}</button></header>
      <p>${lead}</p><ul class="w-rows">${entries.map(({icon,found,name,where})=>`<li class="shore-find" data-found="${found}"><i>${shoreIcon(icon)}</i><span>${name}<small>${where}</small></span></li>`).join('')}</ul>
      ${fill(journal,[other])}`;
  }
  function open(next,{focus=false,row=null,isle}={}){
    if(document.pointerLockElement===ui)document.exitPointerLock();
    menu.hidden=journal.hidden=true;card=next;quiet();
    if(next==='menu')menu.innerHTML=fill(menu,rows());else paintJournal(isle);
    const box=next==='menu'?menu:journal;
    box.hidden=false;box.scrollTop=0;ui.dataset.card=next;
    more.setAttribute('aria-expanded',String(next==='menu'));more.setAttribute('aria-label',next==='menu'?'Close the menu':'Menu');
    const target=row===null?null:items.findIndex(item=>item.id===row);
    if(focus||target!==null)(target>=0&&target!==null?box.querySelectorAll('[data-row]')[target]:box.querySelector('button')).focus({preventScroll:true});
  }
  function close(refocus=true){
    if(!card)return false;
    card=null;menu.hidden=journal.hidden=true;delete ui.dataset.card;
    more.setAttribute('aria-expanded','false');more.setAttribute('aria-label','Menu');
    if(refocus)ui.focus({preventScroll:true});
    return true;
  }
  const toggle=(which,options)=>{if(card===which)close();else open(which,options);};
  // A press from the keyboard takes the focus into the card. A mouse or a thumb is already where it points.
  press(more,e=>toggle('menu',{focus:e.type==='click'&&!e.detail}));
  for(const box of [menu,journal])box.onclick=e=>{
    if(e.target.closest('#shore-journal-close')){close();return;}
    const item=items[e.target.closest('[data-row]')?.dataset.row];
    if(!item)return;
    if(item.stay){item.run(!e.detail);return;}
    close();item.run();
  };
  // Up and down move along the rows, for arrow keys and a gamepad's stick.
  function nudge(by){
    const list=[...(card==='menu'?menu:journal).querySelectorAll('button')],i=list.indexOf(document.activeElement);
    list[clamp(i+by,0,list.length-1)]?.focus();
  }

  return {
    ui,el,note,aside,quiet,offer,open,close,toggle,nudge,pinned,leap,
    get card(){return card;},get tagged(){return !pin.hidden;},
    choose(){if(ui.contains(document.activeElement)&&document.activeElement!==ui)document.activeElement.click();},
    back(label){if(leave.getAttribute('aria-label')!==label)leave.setAttribute('aria-label',label);},
    tick(clock){now=clock;if(!line.hidden&&clock>until)next();},
    // Speed and where the bow points; null puts it away.
    reading(r){
      if(read.hidden!==!r)read.hidden=!r;
      if(!r)return;
      if(!read.firstChild)read.innerHTML='<strong><span></span><small>kn</small></strong><span></span>';
      write(read.querySelector('strong span'),r.speed);write(read.lastElementChild,r.where);
    },
    placing(state){
      if(camp.hidden!==!state)camp.hidden=!state;
      if(state){write(fit,state.text);camp.dataset.fits=String(state.fits);}
    },
    // A short fade between two places. The move itself happens while nothing can be seen.
    fade(move){
      fade.hidden=false;fade.getBoundingClientRect();fade.dataset.on='true';
      setTimeout(()=>{move();delete fade.dataset.on;setTimeout(()=>{fade.hidden=true;},480);},260);
    }
  };
}
