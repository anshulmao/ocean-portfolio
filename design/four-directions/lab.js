(() => {
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const button=document.querySelector('[data-motion]');
  let paused=false;
  const render=()=>{const stopped=reduce.matches||paused;document.body.classList.toggle('motion-off',stopped);document.body.classList.toggle('motion-on',!stopped);if(button){button.hidden=false;button.disabled=reduce.matches;button.textContent=reduce.matches?'Reduced motion on':paused?'Play motion':'Pause motion';button.setAttribute('aria-pressed',String(stopped));}};
  button?.addEventListener('click',()=>{paused=!paused;render();});
  reduce.addEventListener('change',render);render();
})();
