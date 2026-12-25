// One key, one name. What cannot be done where the visitor stands is not on screen (island-walk.js syncDeck).
export const shoreKeys={
  interact:'KeyF', photo:'KeyC', journal:'KeyI', check:'KeyQ', gear:'KeyG', camp:'KeyB', boat:'KeyR', cross:'KeyT'
};

const strokes={
  back:'<path d="M20 12H4m7-7-7 7 7 7"/>',
  check:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="m8 13 2.5 2.5L16 10M9 4V2m6 2V2"/>',
  journal:'<path d="M5 3h14v18H7a2 2 0 0 1-2-2Zm0 15c0-1.1.9-2 2-2h12M9 7h6m-6 4h4"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.25 9a2.8 2.8 0 0 1 5.5.6c0 1.3-.8 1.9-1.6 2.4-.8.5-1.2.9-1.2 2M12 17h.01"/>',
  more:'<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  sound:'<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5ZM15.5 9a4 4 0 0 1 0 6m2.5-9a8 8 0 0 1 0 12"/>',
  photo:'<path d="M4 8.5h3.2L8.8 6h6.4l1.6 2.5H20v10H4z"/><circle cx="12" cy="13" r="3.2"/>',
  album:'<path d="M7 3h14v14H7zM3 8v13h13M7 14l4-4 3 3 2-2 5 4"/><circle cx="16" cy="7" r="1"/>',
  water:'<path d="M3 6h16m-4-3 4 3-4 3M21 12H5m4-3-4 3 4 3M3 18q2-2 4 0t4 0 4 0 4 0"/>',
  jump:'<path d="M12 18V4m-5 5 5-5 5 5M5 21h14"/>',
  dive:'<path d="M12 3v14m-5-5 5 5 5-5M4 21q2-2 4 0t4 0 4 0 4 0"/>',
  gear:'<rect x="8" y="7" width="8" height="14" rx="3"/><path d="M10.5 7V4.5h3V7M12 4.5V2.5M9 12h6"/>',
  camp:'<path d="m12 4 9 15H3Zm0 0v15M8 19l4-7 4 7"/>',
  boat:'<path d="M3 16h18l-4 5H7ZM12 16V3l7 10h-7M9 7l-4 6h4"/>',
  interact:'<circle cx="12" cy="12" r="3"/><path d="M12 3v3.5M12 17.5V21M3 12h3.5M17.5 12H21"/>',
  fire:'<path d="M12 3c1 4-2 5-2 8 2 0 3-2 3-3 3 2 5 4 5 7a6 6 0 0 1-12 0c0-3 2-5 4-7-.2 2 .3 3 1 3"/>',
  seat:'<path d="m7 4 3 10h8m-8 0-4 6m12-6 2 6M3 20h19"/>'
};
export function shoreIcon(name){return '<svg viewBox="0 0 24 24" aria-hidden="true">'+strokes[name]+'</svg>';}
export function shoreButton(id,icon,label,key='',attrs=''){
  const shortcut=key==='Esc'?'Escape':key==='?'?'Shift+/':key;
  return '<button type="button" id="'+id+'" class="shore-key" '+attrs+(key?' aria-keyshortcuts="'+shortcut+'"':'')+'>'+shoreIcon(icon)+'<span>'+label+'</span>'+(key?'<kbd aria-hidden="true">'+key+'</kbd>':'')+'</button>';
}
export const shoreStick=`<div id="shore-stick" role="img" aria-label="Thumb-stick: move around or steer the sailboat"><div class="touch-stick-base" aria-hidden="true"><i class="touch-stick-knob"></i></div></div>`;
export const shoreHelp=`<dialog id="shore-controls-help" aria-labelledby="shore-controls-title">
  <form method="dialog">
    <div class="shore-help-heading"><div><h2 id="shore-controls-title">Controls</h2></div><button autofocus>Done</button></div>
    <p>Drag to look around. On a phone, move with the stick at the bottom left.</p>
    <dl><div><dt><kbd>W</kbd><kbd>S</kbd></dt><dd>Move forward or back</dd></div>
      <div><dt><kbd>A</kbd><kbd>D</kbd></dt><dd id="shore-ad">Move sideways (left and right arrows turn)</dd></div>
      <div><dt><kbd>↑</kbd><kbd>↓</kbd></dt><dd>Look up or down</dd></div>
      <div><dt><kbd>F</kbd></dt><dd>Do what the main button says. In the boat, step off.</dd></div>
      <div><dt><kbd>C</kbd><kbd>I</kbd></dt><dd>Take a photo / see your finds</dd></div>
      <div><dt><kbd>Space</kbd><kbd>Shift</kbd></dt><dd>Jump on land / dive when clear of shore</dd></div>
      <div><dt><kbd>G</kbd><kbd>Q</kbd></dt><dd>Leave or get your gear / check it</dd></div>
      <div><dt><kbd>B</kbd><kbd>R</kbd><kbd>T</kbd></dt><dd>Camp / sailboat / swim out or ashore</dd></div>
      <div><dt><kbd>Z</kbd><kbd>X</kbd></dt><dd>Rotate the camp while placing it</dd></div>
      <div><dt><kbd>Esc</kbd><kbd>;</kbd></dt><dd>Close or back out / release the cursor</dd></div>
    </dl>
  </form>
</dialog>`;
