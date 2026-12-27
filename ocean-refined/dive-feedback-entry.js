// Optional feedback outside the safety stop. No automatic prompts or submissions.
export function mountDiveFeedbackEntry(track) {
  let dialog,previous,origin='reading',requestId='',lastPayload='';
  const style=document.createElement('style');
  style.textContent=`.feedback-entry{margin:24px auto;padding:18px;max-width:740px;font:inherit}.feedback-entry button,.portfolio-feedback button{min-height:44px;padding:10px 16px;border:1px solid #78b9c3;border-radius:12px;background:#102b3b;color:#e8f7fa;font:inherit;cursor:pointer}.portfolio-feedback{box-sizing:border-box;width:min(560px,calc(100% - 24px));max-height:85dvh;padding:24px;border:1px solid #659cae;border-radius:20px;background:#102535;color:#e8f7fa;font:16px/1.5 system-ui}.portfolio-feedback::backdrop{background:#0009}.portfolio-feedback h2{margin:0 0 8px;font-size:26px;line-height:1.2;letter-spacing:-.02em}.portfolio-feedback a{color:#9ee9e3}.portfolio-feedback label{display:block;margin:14px 0}.portfolio-feedback select,.portfolio-feedback textarea{box-sizing:border-box;width:100%;padding:10px;border:1px solid #7ca2b5;border-radius:8px;color:inherit;background:#173448;font:inherit}.portfolio-feedback p{color:#c3d9df}.portfolio-feedback .feedback-actions{display:flex;justify-content:space-between;gap:16px}.portfolio-feedback button:focus-visible,.feedback-entry button:focus-visible{outline:3px solid #ffcf7a;outline-offset:3px}.portfolio-feedback [role=alert]{color:#ffbd9c}`;
  document.head.append(style);
  function open(button,source) {
    if(dialog?.open)return;
    origin=source;previous=button;
    if(!dialog){
      dialog=document.createElement('dialog');dialog.className='portfolio-feedback';dialog.setAttribute('aria-labelledby','portfolio-feedback-title');
      dialog.innerHTML=`<form><h2 id="portfolio-feedback-title">How was the portfolio?</h2><p>A quick rating or note helps me make it clearer. Nothing is sent until you choose Send feedback.</p><label>Rating<select name="rating" required><option value="">Choose a rating</option><option value="5">5 · Great</option><option value="4">4 · Good</option><option value="3">3 · Mixed</option><option value="2">2 · Difficult</option><option value="1">1 · Did not work</option></select></label><label>Your note <small>(optional)</small><textarea name="feedback" rows="4" maxlength="2000" placeholder="Was anything hard to find or use?"></textarea></label><p>Saved privately for Anshul, separate from visit analytics. Please leave out sensitive information. <a href="/privacy.html" target="_blank" rel="noopener">Privacy</a></p><p role="alert" hidden></p><p role="status" aria-live="polite"></p><div class="feedback-actions"><button type="button" data-close>Close</button><button type="submit">Send feedback</button></div></form>`;
      document.body.append(dialog);
      dialog.querySelector('[data-close]').onclick=()=>dialog.close();
      dialog.addEventListener('close',()=>{if(!document.querySelector('dialog[open]'))window.oceanControls?.setInterfaceOpen?.(false);previous?.focus({preventScroll:true});});
      dialog.querySelector('form').addEventListener('submit',async event=>{
        event.preventDefault();const form=event.currentTarget;if(form.dataset.sending||!form.reportValidity())return;
        const payload={rating:Number(form.elements.rating.value),feedback:form.elements.feedback.value.trim(),depthMeters:0,contact:null};
        const signature=JSON.stringify(payload);if(signature!==lastPayload){requestId=crypto.randomUUID();lastPayload=signature;}
        const error=form.querySelector('[role=alert]'),status=form.querySelector('[role=status]'),submit=form.querySelector('[type=submit]');
        error.hidden=true;form.dataset.sending='true';submit.disabled=true;
        const fields=[...form.querySelectorAll('select,textarea')];fields.forEach(f=>f.disabled=true);status.textContent='Sending…';
        try{
          track('feedback_submit_attempted',{source:origin});
          const {sendFeedback}=await import('./submissions.js');await sendFeedback({id:requestId,...payload});
          track('feedback_saved',{source:origin});form.reset();lastPayload='';status.textContent='Sent. Thank you for helping improve the portfolio.';
        }catch{track('feedback_submit_failed',{source:origin});status.textContent='';error.textContent='Could not send. Your note is still here; you can try again.';error.hidden=false;}
        finally{delete form.dataset.sending;submit.disabled=false;fields.forEach(f=>f.disabled=false);}
      });
    }
    dialog.querySelector('[role=status]').textContent='';dialog.querySelector('[role=alert]').hidden=true;
    window.oceanControls?.setInterfaceOpen?.(true);dialog.showModal();dialog.querySelector('select').focus();track('feedback_started',{source});
  }
  function attach(parent,source){
    if(!parent||parent.querySelector('[data-feedback-entry]'))return;
    const box=document.createElement('div');box.className='feedback-entry';
    const button=document.createElement('button');button.type='button';button.dataset.feedbackEntry=source;button.textContent='Share feedback';button.onclick=()=>open(button,source);box.append(button);parent.append(box);
  }
  if(document.body.classList.contains('reading-page'))attach(document.querySelector('main'),'reading');
  return {observe(event){if(event==='dive_summary_opened')attach(document.querySelector('#dive-summary'),'summary');}};
}
