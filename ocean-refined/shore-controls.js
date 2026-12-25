// One key for the surface dock, the island bar and the island dock: an icon, a label and, where a keyboard is in
// use, its shortcut. The explore keys keep their names and places; a mode (placing a camp, at camp, at the helm)
// swaps the dock for the few keys that work there instead of leaving a row of disabled ones.
export const shoreKeys={
  interact:'KeyF', photo:'KeyC', journal:'KeyI', check:'KeyQ', gear:'KeyG', camp:'KeyB', boat:'KeyR', cross:'KeyT'
};

const strokes={
  back:'<path d="M20 12H4m7-7-7 7 7 7"/>',
  check:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="m8 13 2.5 2.5L16 10M9 4V2m6 2V2"/>',
  journal:'<path d="M5 3h14v18H7a2 2 0 0 1-2-2Zm0 15c0-1.1.9-2 2-2h12M9 7h6m-6 4h4"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.25 9a2.8 2.8 0 0 1 5.5.6c0 1.3-.8 1.9-1.6 2.4-.8.5-1.2.9-1.2 2M12 17h.01"/>',
  photo:'<path d="M4 8.5h3.2L8.8 6h6.4l1.6 2.5H20v10H4z"/><circle cx="12" cy="13" r="3.2"/>',
  album:'<path d="M7 3h14v14H7zM3 8v13h13M7 14l4-4 3 3 2-2 5 4"/><circle cx="16" cy="7" r="1"/>',
  palm:'<path d="M2 20q10-4 20 0M9 17q3-4 3-10M4 10q2-6 8-3Q9 3 6 3m6 4q3-5 7-4m-7 4q6-2 9 3m-9-3q5 1 5 6M7 13q1-4 5-6"/>',
  water:'<path d="M3 6h16m-4-3 4 3-4 3M21 12H5m4-3-4 3 4 3M3 18q2-2 4 0t4 0 4 0 4 0"/>',
  jump:'<path d="M12 18V4m-5 5 5-5 5 5M5 21h14"/>',
  dive:'<path d="M12 3v14m-5-5 5 5 5-5M4 21q2-2 4 0t4 0 4 0 4 0"/>',
  gear:'<rect x="8" y="7" width="8" height="14" rx="3"/><path d="M10.5 7V4.5h3V7M12 4.5V2.5M9 12h6"/>',
  camp:'<path d="m12 4 9 15H3Zm0 0v15M8 19l4-7 4 7"/>',
  boat:'<path d="M3 16h18l-4 5H7ZM12 16V3l7 10h-7M9 7l-4 6h4"/>',
  interact:'<circle cx="12" cy="12" r="3"/><path d="M12 3v3.5M12 17.5V21M3 12h3.5M17.5 12H21"/>',
  fire:'<path d="M12 3c1 4-2 5-2 8 2 0 3-2 3-3 3 2 5 4 5 7a6 6 0 0 1-12 0c0-3 2-5 4-7-.2 2 .3 3 1 3"/>',
  seat:'<path d="m7 4 3 10h8m-8 0-4 6m12-6 2 6M3 20h19"/>',
  pack:'<path d="M6 9h12l1 11H5ZM9 9V6a3 3 0 0 1 6 0v3M5.5 14h13"/>',
  left:'<path d="M19 12H5m6-6-6 6 6 6"/>',
  right:'<path d="M5 12h14m-6-6 6 6-6 6"/>',
  up:'<path d="M12 19V5m-6 6 6-6 6 6"/>',
  down:'<path d="M12 5v14m-6-6 6 6 6-6"/>',
  turnLeft:'<path d="M4 5v5h5M4.6 10A8 8 0 1 1 6.4 17.7"/>',
  turnRight:'<path d="M20 5v5h-5m4.4 0A8 8 0 1 0 17.6 17.7"/>',
  confirm:'<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  close:'<path d="M6 6l12 12M18 6 6 18"/>'
};
export function shoreIcon(name){return '<svg viewBox="0 0 24 24" aria-hidden="true">'+strokes[name]+'</svg>';}
export function shoreButton(id,icon,label,key='',attrs=''){
  const shortcut=key==='Esc'?'Escape':key==='?'?'Shift+/':key;
  return '<button type="button"'+(id?' id="'+id+'"':'')+' class="shore-key" '+attrs+(key?' aria-keyshortcuts="'+shortcut+'"':'')+'>'+shoreIcon(icon)+'<span>'+label+'</span>'+(key?'<kbd aria-hidden="true">'+key+'</kbd>':'')+'</button>';
}
export const shoreStick=`<div id="shore-stick" role="img" aria-label="Thumb-stick: move around or steer the sailboat"><div class="touch-stick-base" aria-hidden="true"><i class="touch-stick-knob"></i></div></div>`;
export const shoreHelp=`<dialog id="shore-controls-help" class="shore-sheet" aria-labelledby="shore-controls-title">
  <form method="dialog">
    <header class="shore-sheet-head"><div><p class="shore-eyebrow">Islands and lagoon</p><h2 id="shore-controls-title">Controls</h2></div><button class="shore-done" autofocus>Done</button></header>
    <p class="shore-sheet-lede">Drag the scene to look around. On a touch screen the stick on the left moves you; the dock on the right always shows what you can do where you stand.</p>
    <dl class="shore-keys-list"><div><dt><kbd>W</kbd><kbd>S</kbd></dt><dd>Move forward or back</dd></div>
      <div><dt><kbd>A</kbd><kbd>D</kbd></dt><dd id="shore-ad">Strafe (left and right arrows turn)</dd></div>
      <div><dt><kbd>↑</kbd><kbd>↓</kbd></dt><dd>Look up or down</dd></div>
      <div><dt><kbd>F</kbd></dt><dd>Do what the dock’s top button says. At the helm, step off.</dd></div>
      <div><dt><kbd>C</kbd><kbd>I</kbd></dt><dd>Take a photo / open the journal</dd></div>
      <div><dt><kbd>Space</kbd><kbd>Shift</kbd></dt><dd>Jump on land / dive when clear of shore</dd></div>
      <div><dt><kbd>G</kbd><kbd>Q</kbd></dt><dd>Leave or retrieve gear / check equipment</dd></div>
      <div><dt><kbd>B</kbd><kbd>R</kbd><kbd>T</kbd></dt><dd>Camp / sailboat / cross the shoreline</dd></div>
      <div><dt><kbd>Z</kbd><kbd>X</kbd></dt><dd>Rotate the camp while placing it</dd></div>
      <div><dt><kbd>Esc</kbd><kbd>;</kbd></dt><dd>Close or back out / release the cursor</dd></div>
    </dl>
  </form>
</dialog>`;
