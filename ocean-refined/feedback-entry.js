import {mountDiveFeedbackEntry} from './dive-feedback-entry.js';

// Optional visitor feedback. Explicit submit only; drafts stay in the open dialog.
const reasons = [['enjoyed','Enjoyed it'],['improvement','Suggest an improvement'],['contact','Want to get in touch'],['other','Something else']];
const ratingWords = ['Very poor','Poor','Okay','Good','Loved it'];
const star = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m12 2.5 2.9 5.9 6.6.95-4.75 4.64 1.12 6.55L12 17.45l-5.87 3.09 1.12-6.55L2.5 9.35l6.6-.95L12 2.5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function mountFeedbackEntry(track) {
  // Keep the playable Ocean summary and safety-stop experience unchanged.
  if(!document.body.classList.contains('reading-page') && !document.querySelector('[data-daybreak-feedback-slot]'))return mountDiveFeedbackEntry(track);
  let dialog, previous, origin='reading', step=0, category=null, requestId='', lastPayload='', sending=false;
  const style=document.createElement('style');
  style.textContent=`
    .feedback-entry{margin:24px auto;padding:18px;max-width:740px;font:inherit}
    .feedback-entry button,.portfolio-feedback button{min-height:44px;padding:10px 16px;border:1px solid #78b9c3;border-radius:999px;background:#102b3b;color:#e8f7fa;font:inherit;cursor:pointer}
    .portfolio-feedback{box-sizing:border-box;width:min(520px,calc(100% - 24px));max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);overflow:auto;padding:clamp(18px,5vw,30px);border:1px solid #659cae;border-radius:24px;background:linear-gradient(150deg,#193945,#102535 55%);color:#e8f7fa;font:16px/1.5 system-ui;box-shadow:0 20px 60px #02131b9c}
    .portfolio-feedback::backdrop{background:#001019bd;backdrop-filter:blur(4px)}
    .portfolio-feedback h2{margin:0;font-size:23px;line-height:1.2;letter-spacing:-.025em}
    .portfolio-feedback h3{font-size:clamp(22px,5vw,30px);margin:0 0 8px;line-height:1.18;letter-spacing:-.025em}
    .portfolio-feedback p{font-size:14px;color:#c3d9df;margin:0 0 12px}
    .portfolio-feedback a{color:#9ee9e3;text-decoration:underline}
    .portfolio-feedback [hidden]{display:none!important}
    .portfolio-feedback .csat-header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:17px}
    .portfolio-feedback .csat-close{font-size:24px;width:44px;padding:0;line-height:1;flex:none}
    .portfolio-feedback .csat-progress{display:flex;gap:7px;align-items:center;margin:0 0 6px}
    .portfolio-feedback .csat-progress span{height:4px;border-radius:999px;flex:1;background:#5b798654}
    .portfolio-feedback .csat-progress span[data-complete]{background:#9edfdd}
    .portfolio-feedback .csat-counter{font:600 12px/1.5 system-ui;letter-spacing:.06em;text-transform:uppercase;color:#b4ccd1;margin-bottom:22px}
    .portfolio-feedback .csat-panel{min-width:0;border:0;padding:0;margin:0;animation:csat-enter .2s ease-out}
    .portfolio-feedback .csat-panel h3:focus,.portfolio-feedback .csat-success h3:focus{outline:none}
    .portfolio-feedback fieldset{min-width:0;border:0;margin:0;padding:0}
    .portfolio-feedback legend{font-weight:650;margin:0 0 8px;font-size:14px}
    .portfolio-feedback .csat-stars{display:flex;gap:clamp(2px,2vw,10px);justify-content:space-between;max-width:360px;margin:14px auto 4px}
    .portfolio-feedback .csat-star{position:relative;display:grid;place-items:center;min-width:44px;min-height:48px;flex:1;cursor:pointer;color:#b3cbd2;border-radius:10px}
    .portfolio-feedback .csat-star svg{width:clamp(32px,10vw,43px);height:auto}
    .portfolio-feedback .csat-star.rated svg{color:#ffe5a6;fill:#f9ce73;filter:drop-shadow(0 2px 5px #f4bb4644)}
    .portfolio-feedback .csat-star input,.portfolio-feedback .csat-sr{position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden;white-space:nowrap}
    .portfolio-feedback .csat-star:focus-within{outline:2px solid #c8efee;outline-offset:1px}
    .portfolio-feedback .csat-rating-label{text-align:center;font-size:13px;min-height:20px;margin:4px 0 18px;color:#d4e6e8}
    .portfolio-feedback .csat-chips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 8px}
    .portfolio-feedback .csat-chip{font-size:13px;padding:8px 12px;min-height:44px;line-height:1.3}
    .portfolio-feedback .csat-chip[aria-pressed="true"],.daybreak.home .portfolio-feedback .csat-chip[aria-pressed="true"]{border-color:#beece6;background:#c9e9e6;color:#153541;box-shadow:inset 0 1px #fff}
    .portfolio-feedback .csat-label{display:block;font-weight:650;font-size:14px;margin:12px 0 6px}
    .portfolio-feedback input:not([type="radio"]),.portfolio-feedback textarea{display:block;box-sizing:border-box;width:100%;margin:8px 0 0;padding:9px 12px;border:1px solid #7598a6;border-radius:12px;color:#effcfc;background:#112c3c;font:16px/1.5 system-ui;min-height:44px}
    .portfolio-feedback textarea{resize:vertical;min-height:88px}
    .portfolio-feedback [data-email-help]{margin:6px 0 0}
    .portfolio-feedback input::placeholder,.portfolio-feedback textarea::placeholder{color:#a2bfc8}
    .portfolio-feedback .csat-privacy{font-size:12px;color:#b9d0d4;margin:14px 0 0}
    .portfolio-feedback .feedback-actions{display:flex;justify-content:space-between;gap:12px;margin-top:20px}
    .portfolio-feedback .csat-next,.portfolio-feedback .csat-done{min-width:125px;font-weight:700;margin-left:auto}
    .portfolio-feedback .csat-next:disabled{opacity:.65;cursor:wait}
    .portfolio-feedback button:focus-visible,.feedback-entry button:focus-visible,.portfolio-feedback input:focus-visible,.portfolio-feedback textarea:focus-visible{outline:2px solid #c8efee;outline-offset:3px}
    .portfolio-feedback [role=alert]{color:#ffc3ae;margin:12px 0 0}
    .portfolio-feedback [role=status]{margin:8px 0 0}
    .portfolio-feedback .csat-success{padding:20px 0 12px;text-align:center}
    .portfolio-feedback .csat-check{display:grid;place-items:center;border:1px solid #a5e1db;border-radius:50%;width:56px;height:56px;margin:0 auto 18px;background:#2f6a70;color:#e7fffa;font-size:27px}
    @keyframes csat-enter{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}
    @media(max-width:360px){
      .portfolio-feedback .csat-header{margin-bottom:10px}
      .portfolio-feedback .csat-counter{margin-bottom:10px}
      .portfolio-feedback .csat-stars{margin-top:7px}
      .portfolio-feedback .csat-rating-label{margin-bottom:6px}
      .portfolio-feedback .csat-chips{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
      .portfolio-feedback .csat-chip{font-size:12px;padding-inline:7px}
      .portfolio-feedback .feedback-actions{margin-top:12px}
    }
    @media(prefers-reduced-motion:reduce){.portfolio-feedback .csat-panel{animation:none}}
  `;
  document.head.append(style);

  function open(button,source) {
    if(dialog?.open)return;
    origin=source;previous=button;
    if(!dialog) {
      dialog=document.createElement('dialog');dialog.className='portfolio-feedback';dialog.setAttribute('aria-labelledby','portfolio-feedback-title');
      dialog.innerHTML=`<div class="csat-header"><h2 id="portfolio-feedback-title">Share feedback</h2><button type="button" class="csat-close" data-close aria-label="Close">×</button></div>
      <form novalidate>
        <div class="csat-progress" aria-hidden="true"><span></span><span></span></div><p class="csat-counter" aria-live="polite"></p>
        <section class="csat-panel" data-step="0"><h3 tabindex="-1">How was your visit?</h3><p id="csat-auto-hint">Pick a rating and a feedback type to continue automatically, or choose Next to skip the feedback type.</p>
          <fieldset aria-describedby="csat-auto-hint"><legend class="csat-sr">Rating from 1 to 5 stars</legend><div class="csat-stars">${ratingWords.map((word,i)=>`<label class="csat-star"><input type="radio" name="rating" value="${i+1}" aria-label="${i+1} ${i===0?'star':'stars'} — ${word}">${star}</label>`).join('')}</div></fieldset>
          <p class="csat-rating-label" aria-live="polite">Choose a rating</p>
          <fieldset aria-describedby="csat-auto-hint"><legend>Feedback type <span>(optional)</span></legend><div class="csat-chips">${reasons.map(([value,label])=>`<button type="button" class="csat-chip" data-reason="${value}" aria-pressed="false">${label}</button>`).join('')}</div></fieldset>
        </section>
        <section class="csat-panel" data-step="1" hidden><h3 tabindex="-1">Anything else?</h3><p>Tell me what worked, what could be better, or what is on your mind.</p>
          <label class="csat-label">Name (optional)<input name="name" autocomplete="name" maxlength="100" placeholder="Your name"></label>
          <label class="csat-label"><span data-email-label>Email (optional)</span><input name="email" type="email" autocomplete="email" maxlength="254" placeholder="you@example.com" aria-describedby="csat-email-help"></label>
          <p id="csat-email-help" class="csat-privacy" data-email-help>Add your email if you’d like a reply. You can leave it blank.</p>
          <label class="csat-label">Your note (optional)<textarea name="feedback" rows="3" maxlength="2000" placeholder="Share a few thoughts…"></textarea></label>
          <p class="csat-privacy">Nothing is sent until you press Send feedback. Your rating, reason, note and any contact details you choose to provide are saved privately for Anshul, separate from visit analytics. Please avoid sensitive information.</p>
          <p class="csat-preview" hidden>Preview only: feedback is not sent from this preview.</p>
        </section>
        <p class="csat-privacy"><a href="/privacy.html" target="_blank" rel="noopener">Privacy</a></p><p role="alert" hidden></p><p role="status" aria-live="polite"></p>
        <div class="feedback-actions"><button type="button" data-back hidden>Back</button><button type="submit" class="csat-next">Next</button></div>
      </form>
      <section class="csat-success" hidden><div class="csat-check" aria-hidden="true">✓</div><h3 tabindex="-1">Thank you!</h3><p>Your feedback has been saved. I appreciate you taking the time.</p><button type="button" class="csat-done" data-done>Done</button></section>`;
      document.body.append(dialog);
      const form=dialog.querySelector('form');
      // Unapproved Vercel preview hosts must not send private fields to the live service.
      const preview=location.hostname.endsWith('.vercel.app')&&!['anshulramprasad-portfolio.vercel.app','anshul-portfolio-rho.vercel.app'].includes(location.hostname);
      dialog.querySelector('.csat-preview').hidden=!preview;
      const error=form.querySelector('[role=alert]'), status=form.querySelector('[role=status]'), next=form.querySelector('[type=submit]');
      function updateRating(){
        const rating=Number(form.elements.rating.value);
        form.querySelectorAll('.csat-star').forEach((label,i)=>label.classList.toggle('rated',i<rating));
        form.querySelector('.csat-rating-label').textContent=rating?`${rating} / 5 · ${ratingWords[rating-1]}`:'Choose a rating';
      }
      function updateCategory(){
        form.querySelectorAll('[data-reason]').forEach(chip=>chip.setAttribute('aria-pressed',String(chip.dataset.reason===category)));
        const contact=category==='contact';form.elements.email.required=contact;
        form.querySelector('[data-email-help]').textContent=contact?'Leave your email so I can get back to you.':'Add your email if you’d like a reply. You can leave it blank.';
        form.querySelector('[data-email-label]').textContent=contact?'Email (required for a reply)':'Email (optional)';
      }
      function showStep(index,focus=true){
        step=index;error.hidden=true;status.textContent='';
        form.querySelectorAll('[data-step]').forEach(panel=>panel.hidden=Number(panel.dataset.step)!==step);
        form.querySelector('.csat-counter').textContent=`Step ${step+1} of 2`;
        form.querySelectorAll('.csat-progress span').forEach((bar,i)=>bar.toggleAttribute('data-complete',i<=step));
        form.querySelector('[data-back]').hidden=step===0;
        next.textContent=step===1?'Send feedback':'Next';
        if(focus){form.querySelector(`[data-step="${step}"] h3`).focus({preventScroll:true});dialog.scrollTop=0;}
      }
      function showError(message,field){
        error.textContent=message;error.hidden=false;field?.focus();
      }
      const reset=()=>{
        form.reset();category=null;requestId='';lastPayload='';sending=false;
        form.hidden=false;dialog.querySelector('.csat-success').hidden=true;
        updateRating();updateCategory();showStep(0,false);
      };
      dialog.querySelector('[data-close]').onclick=()=>{if(!sending)dialog.close();};
      dialog.querySelector('[data-done]').onclick=()=>dialog.close();
      dialog.addEventListener('cancel',event=>{if(sending)event.preventDefault();});
      dialog.addEventListener('close',()=>{
        reset();if(!document.querySelector('dialog[open]'))window.oceanControls?.setInterfaceOpen?.(false);
        previous?.focus({preventScroll:true});
      });
      // Changing either answer completes the first panel once both are present.
      // Returning with Back doesn't trigger this until a visitor changes an answer.
      function advanceWhenReady(){
        if(step===0&&category&&form.elements.rating.value)showStep(1);
      }
      form.addEventListener('change',event=>{
        if(event.target.name==='rating'){updateRating();error.hidden=true;advanceWhenReady();}
      });
      form.querySelectorAll('[data-reason]').forEach(chip=>chip.addEventListener('click',()=>{
        category=category===chip.dataset.reason?null:chip.dataset.reason;updateCategory();advanceWhenReady();
      }));
      form.querySelector('[data-back]').addEventListener('click',()=>{if(!sending&&step>0)showStep(step-1);});
      form.addEventListener('submit',async event=>{
        event.preventDefault();if(sending)return;
        const rating=Number(form.elements.rating.value),name=form.elements.name.value.trim(),email=form.elements.email.value.trim();
        if(!rating){showStep(0,false);showError('Choose a rating from 1 to 5 stars.',form.elements.rating[0]);return;}
        if(step===0){showStep(1);return;}
        if(name.length>100){showError('Keep your name to 100 characters or fewer.',form.elements.name);return;}
        if((category==='contact'&&!email)||(email&&(!emailPattern.test(email)||email.length>254))){
          showError(!email?'Please enter an email so I can get back to you.':'Please enter a valid email address.',form.elements.email);return;
        }
        if(preview){showError('This is a preview. Nothing was sent.');return;}
        const feedback=form.elements.feedback.value.trim();
        if(feedback.length>2000){showError('Keep your note to 2000 characters or fewer.',form.elements.feedback);return;}
        const payload={rating,category,feedback,depthMeters:0,contact:name||email?{name,email,consent:true}:null};
        const signature=JSON.stringify(payload);if(signature!==lastPayload){requestId=crypto.randomUUID();lastPayload=signature;}
        error.hidden=true;sending=true;next.textContent='Sending…';status.textContent='Sending your feedback…';
        const fields=[...form.querySelectorAll('input,textarea,button'),dialog.querySelector('[data-close]')];fields.forEach(field=>field.disabled=true);
        try{
          track('feedback_submit_attempted',{source:origin});
          const {sendFeedbackWithCategory}=await import('./submissions.js');await sendFeedbackWithCategory({id:requestId,...payload});
          track('feedback_saved',{source:origin});reset();form.hidden=true;dialog.querySelector('.csat-success').hidden=false;
          dialog.querySelector('.csat-success h3').focus();
        }catch{track('feedback_submit_failed',{source:origin});status.textContent='';showError('Could not send. Your answers are still here; please try again.');}
        finally{sending=false;fields.forEach(field=>field.disabled=false);if(!form.hidden)next.textContent='Send feedback';}
      });
      reset();
    }
    window.oceanControls?.setInterfaceOpen?.(true);dialog.showModal();dialog.querySelector('[data-step="0"] h3').focus();track('feedback_started',{source});
  }
  function attach(parent,source){
    if(!parent||parent.querySelector('[data-feedback-entry]'))return;
    const box=document.createElement('div');box.className='feedback-entry';
    const button=document.createElement('button');button.type='button';button.dataset.feedbackEntry=source;button.textContent='Share feedback';button.onclick=()=>open(button,source);box.append(button);parent.append(box);
  }
  attach(document.querySelector('main'),'reading');
  return {observe(){}};
}
