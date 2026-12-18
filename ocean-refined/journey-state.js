import {JOURNEY_VERSION, STAGES, ACTIONS, SOURCES, ageBucket, cleanJourney, CAMPAIGNS} from './journey-schema.js';
export const JOURNEY_KEY = 'ocean-journey-v1';
const IDLE = 30 * 60 * 1000;
// A tab-scoped, 30-minute idle session. Only finite metadata enters this store or its outbox.
export function createJourney({storage, now=Date.now, uuid=()=>crypto.randomUUID(), allowed=()=>true, send=()=>false, campaign={}}) {
  let state=null,lastSaved=0;
  const save=()=>{lastSaved=now();try{storage?.setItem(JOURNEY_KEY,JSON.stringify(state));}catch{}};
  // A page entering the back-forward cache keeps its module state, while the next
  // page in this tab advances the shared journal. Reload on restore, never erase it.
  function release(){state=null;lastSaved=0;}
  function clear(){release();try{storage?.removeItem(JOURNEY_KEY);}catch{}}
  function load() {
    if(!allowed()){clear();return null;}
    if(!state)try{const s=JSON.parse(storage?.getItem(JOURNEY_KEY)||'null');
      if(s?.version===JOURNEY_VERSION && /^[0-9a-f-]{36}$/.test(s.id||'') && Number.isFinite(s.started) && Number.isFinite(s.last)
        && Array.isArray(s.seen) && s.seen.length<=128 && Array.isArray(s.pending) && s.pending.length<=128
        && s.pending.every(cleanJourney) && Number.isInteger(s.sequence) && s.sequence>=0 && s.sequence<=128)state={...s,pending:s.pending.map(cleanJourney)};
    }catch{}
    const time=now();
    if(!state || time-state.last>=IDLE || time<state.last){
      const safe=Object.fromEntries(Object.entries(CAMPAIGNS).flatMap(([k,v])=>v.includes(campaign[k])?[[k,campaign[k]]]:[]));
      state={version:JOURNEY_VERSION,id:uuid(),started:time,last:time,sequence:0,seen:[],pending:[],campaign:safe};
    }
    return state;
  }
  function flush(){
    if(!allowed()){clear();return;}
    const s=load();
    while(s?.pending.length){if(send('journey_step',s.pending[0])!==true)break;s.pending.shift();save();}
  }
  function record(stage,action,surface='page',extra={}) {
    if(!STAGES.includes(stage)||!ACTIONS.includes(action)||!SOURCES.includes(surface))return false;
    const s=load();if(!s)return false;
    s.last=now();
    const key=`${stage}:${action}:${surface}:${extra.tour_variant||''}`;
    if(s.seen.includes(key)||s.sequence>=128){if(now()-lastSaved>=30000)save();return false;}
    const event=cleanJourney({schema_version:JOURNEY_VERSION,journey_id:s.id,sequence:s.sequence+1,stage,action,surface,
      elapsed_bucket:ageBucket(now()-s.started),...s.campaign,tour_variant:extra.tour_variant});
    if(!event)return false;
    s.sequence++;s.seen.push(key);s.pending.push(event);save();flush();return true;
  }
  return {record,flush,clear,release};
}
