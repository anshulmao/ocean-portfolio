// The island's keys, icons and controls sheet. F is the one that acts; every other letter opens or does what its menu row says.
export const shoreKeys={
  interact:'KeyF', menu:'KeyM', photo:'KeyC', journal:'KeyI', check:'KeyQ', gear:'KeyG', camp:'KeyB', boat:'KeyR', cross:'KeyT'
};

const strokes={
  back:'<path d="M19 12H5m6-6-6 6 6 6"/>',
  menu:'<path d="M4 8h16M4 16h16"/>',
  x:'<path d="M6 6l12 12M18 6 6 18"/>',
  settings:'<path d="M4 8h9m5 0h2M4 16h2m5 0h9"/><circle cx="15.5" cy="8" r="2.4"/><circle cx="8.5" cy="16" r="2.4"/>',
  check:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="m8.5 13 2.5 2.5 4.5-5M9 4V2.5m6 1.5V2.5"/>',
  journal:'<path d="M6 3.5h11.5v17H6zM6 8H4M6 12H4M6 16H4M10 8h4"/>',
  help:'<circle cx="12" cy="12" r="8.5"/><path d="M9.7 9.5c.2-1.4 1.1-2.2 2.4-2.2 1.4 0 2.4.9 2.4 2.1 0 1.8-2.4 1.9-2.4 3.7M12.1 16.2v.1"/>',
  photo:'<path d="M4 8.5h3.2L8.8 6h6.4l1.6 2.5H20v10H4z"/><circle cx="12" cy="13" r="3.2"/>',
  album:'<path d="M7 4h13v13H7zM4 8v12h12M9 14l3-3.5 2.5 2.5 1.5-1.5 3 3"/>',
  jump:'<path d="M12 19V5m-6 6 6-6 6 6"/>',
  dive:'<path d="M12 3v11m-5-5 5 5 5-5M4 20q2-2 4 0t4 0 4 0 4 0"/>',
  gear:'<path d="M9 8.5C9 6.7 10.3 5.5 12 5.5s3 1.2 3 3V21H9zM12 5.5V3M9.5 3h5M9 12h6"/>',
  camp:'<path d="M12 5 3.5 19h17L12 5Zm0 0V3M12 11l-3.5 8M12 11l3.5 8"/>',
  turn:'<path d="M19.5 12a7.5 7.5 0 1 1-2.3-5.4M19.5 3.5V8H15"/>',
  boat:'<path d="M11 3v13M11 4c3.6 3 5.8 6.6 6.4 10.6H11M9 7c-2 2.2-3.2 4.7-3.6 7.6H9M3.5 17.5h17c-1 2.2-2.6 3.5-5 3.5h-7c-2.4 0-4-1.3-5-3.5Z"/>',
  palm:'<path d="M12 21c.6-4 .7-8-.6-12M11.4 9C9 6.6 6 6.4 3.6 8.2M11.4 9c-3.2-.6-5.6 1-6.4 4M11.4 9c1-3 3.6-4.6 6.6-4M11.4 9c3-1.2 6-.2 7.6 2.6"/>',
  fire:'<path d="M12 21c3.7 0 6-2.3 6-5.6 0-3.4-2.7-4.9-3.2-8.9-2.3 1-3.7 2.8-3.9 5.3-1-.6-1.6-1.5-1.7-2.8C7.4 10.6 6 12.9 6 15.4 6 18.7 8.3 21 12 21Z"/>',
  seat:'<path d="M6 4v9h9M6 13l-1.5 7M15 13l2 7M6 9h7"/>',
  shell:'<path d="M12 20c-1.4 0-2.6-.5-3-1.6C5.5 16.6 3.5 13.6 4 10.5 4.6 6.7 8 4.5 12 4.5s7.4 2.2 8 6c.5 3.1-1.5 6.1-5 7.9-.4 1.1-1.6 1.6-3 1.6ZM12 20V4.5M9 18.4 6.3 7.2M15 18.4l2.7-11.2"/>',
  bell:'<path d="M6 17c1.4-1.7 1.7-3.6 1.7-6.2C7.7 7.9 9.5 6 12 6s4.3 1.9 4.3 4.8c0 2.6.3 4.5 1.7 6.2ZM12 6V3.5M10.3 20h3.4"/>',
  dial:'<circle cx="12" cy="13" r="7"/><path d="M12 13V8.5M12 13l3 2M12 3v1.5"/>',
  bottle:'<path d="M10 3h4M10.5 3v4.5C8.6 8.6 8 10 8 12v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2v-7c0-2-.6-3.4-2.5-4.5V3M8 13h8"/>'
};
// The finds' kinds, in the order island-journal.js numbers them.
export const findIcons=['shell','bell','dial','bottle'];
export function shoreIcon(name){return '<svg class="shore-icon-'+name+'" viewBox="0 0 24 24" aria-hidden="true">'+strokes[name]+'</svg>';}

const sheet=(kind,rows)=>`<dl data-for="${kind}">${rows.map(([keys,text,id])=>`<div><dt>${keys.split(' ').map(key=>kind==='keys'?`<kbd>${key}</kbd>`:key).join(' ')}</dt><dd${id?` id="${id}"`:''}>${text}</dd></div>`).join('')}</dl>`;
// One sheet, three sets of hands: the list for what the visitor is using is the one that shows (island.css).
export const shoreHelp=`<dialog id="shore-controls-help" class="w-card" aria-labelledby="shore-controls-title">
  <form method="dialog">
    <header><h2 id="shore-controls-title">Controls</h2><button class="w-btn w-round w-bare" aria-label="Close controls" autofocus>${shoreIcon('x')}</button></header>
    ${sheet('keys',[['W S','Walk or swim. At the helm, sail and brake.'],['A D','Step sideways','shore-ad'],['Mouse','Look around. Click once to hold the mouse, Esc or ; to let go.'],['↑ ↓ ← →','Look around without the mouse'],
      ['F','Do what the label says'],['Space','Jump'],['Shift','Dive, once you are clear of the shore'],['M','Menu. Its letters work without opening it.'],['Z X','Turn the camp while you place it'],['Esc','Back']])}
    ${sheet('touch',[['Left stick','Walk, swim or steer'],['Drag','Look around'],['Large button','Do what it says. It is there when something is in reach.'],['Arrow','Jump']])}
    ${sheet('gamepad',[['Left stick','Walk, swim or steer'],['Right stick','Look around'],['A','Do what the label says'],['B','Back'],['X','Jump'],['Y','Take a photo'],['Start','Menu']])}
  </form>
</dialog>`;
