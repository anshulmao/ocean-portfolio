import test from 'node:test';
import assert from 'node:assert/strict';
import {createIntakeHandler,validateFeedback} from '../supabase/functions/portfolio-intake/handler.js';
import {eventProperties,sanitizeEvent,campaignProperties} from '../ocean-refined/analytics-privacy.js';

const id='46b62688-719d-4e86-8342-c07159268e6e';
const note={id,rating:5,feedback:'A quiet reef.',depthMeters:4,contact:{name:'Ignored',email:'private@example.com',consent:false}};
function request(kind='feedback',body=JSON.stringify(note),headers={}) {
  return new Request(`https://edge.invalid/portfolio-intake/${kind}`,{method:'POST',headers:{origin:'https://anshul-portfolio-rho.vercel.app',apikey:'public','content-type':'application/json',...headers},body});
}
function fixture({savedStatus=201,quota=true,uploadStatus=200}={}) {
  const calls=[];
  const handler=createIntakeHandler({url:'https://db.invalid',secret:'test-secret',publicKey:'public',fetcher:async(url,init)=>{
    calls.push({url,init});
    if(url.includes('/rpc/'))return Response.json(quota);
    if(url.includes('/storage/'))return new Response(null,{status:uploadStatus});
    if(url.includes('/portfolio_photos')) {
      if(init.method==='GET') return Response.json([]);
      if(savedStatus<300) return Response.json([JSON.parse(init.body)],{status:savedStatus});
    }
    return new Response(null,{status:savedStatus});
  }});
  return {handler,calls};
}
test('contact details are omitted unless explicitly consented',()=>{
  const result=validateFeedback(note);assert.equal(result.contact_name,null);assert.equal(result.contact_email,null);
  assert.equal(validateFeedback({...note,contact:{name:' A ',email:'a@example.com',consent:true}}).contact_name,'A');
  assert.throws(()=>validateFeedback({...note,rating:6}));
  assert.throws(()=>validateFeedback({...note,feedback:'x'.repeat(2001)}));
  assert.throws(()=>validateFeedback({...note,depthMeters:Infinity}));
});
test('CSAT v2 validates optional category and consent, including required reply email',async()=>{
  const value={id,rating:4,feedback:'A private note',depthMeters:0,category:'contact',contact:{name:' Example ',email:'example@example.com',consent:true}};
  const f=fixture(),response=await f.handler(request('feedback-v2',JSON.stringify(value)));
  assert.equal(response.status,201);assert.deepEqual(await response.json(),{id,saved:true});
  const stored=JSON.parse(f.calls.at(-1).init.body);
  assert.deepEqual(stored,{id,rating:4,feedback:'A private note',depth_meters:0,category:'contact',contact_consent:true,contact_name:'Example',contact_email:'example@example.com'});
  assert.equal(JSON.parse(f.calls[0].init.body).p_key,'feedback:global');
  assert.match(JSON.parse(f.calls[1].init.body).p_key,/^feedback:/);
  const anon={...value,category:'improvement',contact:null};
  const a=fixture();assert.equal((await a.handler(request('feedback-v2',JSON.stringify(anon)))).status,201);
  assert.equal(JSON.parse(a.calls.at(-1).init.body).contact_email,null);
  for(const invalid of [{...value,category:'personal@example.com'},{...value,contact:null},{...value,contact:{name:'Only name',email:'',consent:true}},{...value,contact:{name:'A',email:'not-an-email',consent:true}},{...value,contact:{name:'x'.repeat(101),email:'example@example.com',consent:true}}]){
    const f=fixture();assert.equal((await f.handler(request('feedback-v2',JSON.stringify(invalid)))).status,400);assert.equal(f.calls.length,0);
  }
  const legacy=fixture();assert.equal((await legacy.handler(request())).status,201);
  assert.equal('category' in JSON.parse(legacy.calls.at(-1).init.body),false);
  const rate=fixture({quota:false});assert.equal((await rate.handler(request('feedback-v2',JSON.stringify(value)))).status,429);
});
test('rejects origins and missing application keys before touching storage',async()=>{
  const {handler,calls}=fixture();
  assert.equal((await handler(request('feedback',JSON.stringify(note),{origin:'https://attacker.invalid'}))).status,403);
  assert.equal((await handler(request('feedback',JSON.stringify(note),{apikey:''}))).status,401);
  assert.equal(calls.length,0);
});
test('handles preflight and rejects malformed and oversized input',async()=>{
  const {handler,calls}=fixture();
  const preflight=new Request('https://edge.invalid/portfolio-intake/feedback',{method:'OPTIONS',headers:{origin:'https://anshul-portfolio-rho.vercel.app'}});
  assert.equal((await handler(preflight)).status,204);
  assert.equal((await handler(request('feedback','{'))).status,400);
  assert.equal((await handler(request('feedback','x'.repeat(16001)))).status,413);
  assert.equal(calls.length,0);
});
test('only reports success after database acknowledgement; retries use the same id',async()=>{
  const {handler,calls}=fixture();const response=await handler(request());
  assert.equal(response.status,201);assert.deepEqual(await response.json(),{id,saved:true});
  const write=calls.at(-1);assert.equal(JSON.parse(write.init.body).contact_email,null);
  assert.match(write.url,/on_conflict=id/);assert.match(write.init.headers.Prefer,/ignore-duplicates/);
  const failing=fixture({savedStatus:500});assert.equal((await failing.handler(request())).status,503);
});
test('quota rejection prevents writes',async()=>{
  const {handler,calls}=fixture({quota:false});assert.equal((await handler(request())).status,429);
  assert.equal(calls.length,1);assert.match(calls[0].url,/rpc/);
});
test('validates private JPEG uploads and leaves a recoverable object when metadata save fails',async()=>{
  const photo=new Uint8Array([255,216,1,2,255,217]);
  const headers={'content-type':'image/jpeg','x-request-id':id};
  const ok=fixture();assert.equal((await ok.handler(request('photo',photo,headers))).status,201);
  assert.match(ok.calls.find(call=>call.url.includes('/storage/')).url,/reef-photos/);
  assert.equal((await ok.handler(request('photo','bad',headers))).status,400);
  const fail=fixture({savedStatus:500});assert.equal((await fail.handler(request('photo',photo,headers))).status,503);
  assert.ok(fail.calls.every(c=>c.init.method!=='DELETE'),'ambiguous writes must not delete another request’s committed object');
});

// Stateful private Storage and PostgREST fixtures: immutable object creation,
// first-writer-wins metadata, independent ack losses and no real provider calls.
function photoFixture() {
  const objects=new Map(), rows=new Map(), calls=[];
  const faults={upload:null,metadata:null,quota:true};
  const handler=createIntakeHandler({url:'https://db.invalid',secret:'test-secret',publicKey:'public',fetcher:async(url,init)=>{
    calls.push({url,init});
    if(url.includes('/rpc/'))return Response.json(faults.quota);
    if(url.includes('/storage/')){
      const path=url.split('/').at(-1);
      if(init.method==='GET'){
        assert.match(url,/\/object\/authenticated\/reef-photos\//);
        assert.equal(init.headers.apikey,'test-secret');
        return objects.has(path)?new Response(objects.get(path)):new Response(null,{status:404});
      }
      assert.equal(init.method,'POST');
      assert.equal(init.headers['x-upsert'],'false');
      if(objects.has(path))return new Response(null,{status:409});
      const fault=faults.upload;faults.upload=null;
      if(fault==='throw-before')throw Error('upload interrupted before commit');
      objects.set(path,new Uint8Array(init.body));
      if(fault==='throw-after')throw Error('upload acknowledgement lost');
      return new Response(null,{status:200});
    }
    if(init.method==='GET'){
      const key=new URL(url).searchParams.get('id');
      assert.match(key,/^eq\.[a-f0-9-]+$/);
      const row=rows.get(key.slice(3));
      return Response.json(row?[row]:[]);
    }
    assert.equal(init.method,'POST');
    assert.match(init.headers.Prefer,/ignore-duplicates/);
    const row={note:null,...JSON.parse(init.body)};
    const fault=faults.metadata;faults.metadata=null;
    if(fault==='throw-before')throw Error('metadata interrupted before commit');
    if(fault==='http-error')return new Response(null,{status:500});
    if(rows.has(row.id))return Response.json([]);
    rows.set(row.id,row);
    if(fault==='throw-after')throw Error('metadata acknowledgement lost');
    return Response.json([row],{status:201});
  }});
  const photo=new Uint8Array([255,216,1,2,255,217]), different=new Uint8Array([255,216,3,4,255,217]);
  const share=(image=photo,note='reef note',requestId=id)=>handler(request('photo',image,{'content-type':'image/jpeg','x-request-id':requestId,'x-photo-note':encodeURIComponent(note)}));
  return {objects,rows,calls,faults,share,photo,different};
}
test('photo replay after completed save verifies immutable bytes and matching metadata, within quota',async()=>{
  const f=photoFixture();
  assert.equal((await f.share()).status,201);
  assert.deepEqual(await (await f.share()).json(),{id,saved:true});
  assert.equal(f.objects.size,1);assert.equal(f.rows.size,1);
  assert.equal(f.calls.filter(c=>c.url.includes('/storage/')&&c.init.method==='POST').length,1);
  assert.equal((await f.share(f.different)).status,503,'same length, different bytes cannot claim a saved photo');
  assert.equal((await f.share(f.photo,'different note')).status,503);
  f.objects.delete(id+'.jpg');
  assert.equal((await f.share()).status,503,'existing row with missing object is not successful or overwritten');
  assert.equal(f.objects.size,0);
  f.faults.quota=false;
  const start=f.calls.length;
  assert.equal((await f.share()).status,429);
  assert.ok(f.calls.slice(start).every(c=>c.url.includes('/rpc/')),'replays do not bypass quota');
});
test('photo reconciliation survives lost upload/metadata responses and retries a partial metadata failure',async()=>{
  for(const failure of ['throw-before','http-error','throw-after']){
    const f=photoFixture();f.faults.metadata=failure;
    const response=await f.share();
    assert.equal(response.status,failure==='throw-after'?201:503);
    assert.equal(f.objects.size,1);
    assert.equal(f.rows.size,failure==='throw-after'?1:0);
    if(f.rows.size===0) assert.equal((await f.share(f.different)).status,503,'cannot use an incomplete UUID with a different JPEG');
    assert.equal((await f.share()).status,201);
    assert.equal(f.objects.size,1);assert.equal(f.rows.size,1);
    assert.ok(f.calls.every(c=>c.init.method!=='DELETE'));
  }
  for(const failure of ['throw-before','throw-after']){
    const f=photoFixture();f.faults.upload=failure;
    assert.equal((await f.share()).status,failure==='throw-after'?201:503);
    assert.equal((await f.share()).status,201);
    assert.equal(f.rows.size,1);assert.equal(f.objects.size,1);
  }
});
test('concurrent photo retries are idempotent, do not overwrite or delete a competing record',async()=>{
  const same=photoFixture();
  assert.deepEqual((await Promise.all([same.share(),same.share()])).map(r=>r.status),[201,201]);
  assert.equal(same.objects.size,1);assert.equal(same.rows.size,1);
  const competing=photoFixture();
  assert.deepEqual((await Promise.all([competing.share(),competing.share(competing.different)])).map(r=>r.status).sort(),[201,503]);
  assert.equal(competing.objects.size,1);assert.equal(competing.rows.size,1);
  const notes=photoFixture();
  assert.deepEqual((await Promise.all([notes.share(),notes.share(notes.photo,'another note')])).map(r=>r.status).sort(),[201,503]);
  assert.equal(notes.objects.size,1);assert.equal(notes.rows.size,1);
  for(const f of [same,competing,notes]) assert.ok(f.calls.every(c=>c.init.method!=='DELETE'));
});
test('a shared photo keeps an optional note of up to 40 words',async()=>{
  const photo=new Uint8Array([255,216,1,2,255,217]);
  const note='Found the whale shark on the way down — loved it';
  const ok=fixture();assert.equal((await ok.handler(request('photo',photo,{'content-type':'image/jpeg','x-request-id':id,'x-photo-note':encodeURIComponent(note)}))).status,201);
  assert.equal(JSON.parse(ok.calls.at(-1).init.body).note,note);
  const plain=fixture();assert.equal((await plain.handler(request('photo',photo,{'content-type':'image/jpeg','x-request-id':id}))).status,201);
  assert.equal('note' in JSON.parse(plain.calls.at(-1).init.body),false);
  const long=fixture();assert.equal((await long.handler(request('photo',photo,{'content-type':'image/jpeg','x-request-id':id,'x-photo-note':encodeURIComponent(Array(41).fill('word').join(' '))}))).status,400);
  assert.equal(long.calls.length,0);
  assert.equal((await fixture().handler(request('photo',photo,{'content-type':'image/jpeg','x-request-id':id,'x-photo-note':'%E0%A4%A'}))).status,400);
});
test('analytics keeps only declared properties and strips URL/private attribution',()=>{
  assert.deepEqual(eventProperties('feedback_saved',{source:'reading',rating:5,feedback:'private',email:'a@example.com',name:'Private Name',category:'contact'}),{source:'reading'});
  assert.equal(eventProperties('invented_event',{}),null);
  const result=sanitizeEvent({event:'$pageview',properties:{$current_url:'https://site.invalid/profile.html?email=a#private',$referrer:'https://source.invalid/?token=secret','$set':{email:'a@example.com'},'$initial_current_url':'secret',utm_campaign:'private',distinct_id:'anonymous'}});
  assert.equal(result.properties.$current_url,'https://site.invalid/profile.html');
  assert.equal(result.properties.$referrer,'https://source.invalid/');
  assert.equal(result.properties.$set,undefined);assert.equal(result.properties.utm_campaign,undefined);
  assert.equal(result.properties.distinct_id,'anonymous');
});

test('production portfolio preflight permits feedback and photo note headers', async () => {
  const {handler} = fixture();
  const origin = 'https://anshulramprasad-portfolio.vercel.app';
  for (const route of ['feedback', 'photo']) {
    const response = await handler(new Request(`https://edge.invalid/portfolio-intake/${route}`, {
      method: 'OPTIONS', headers: {origin},
    }));
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), origin);
    assert.match(response.headers.get('access-control-allow-headers'), /x-photo-note/);
  }
});

test('campaign analytics keeps only approved campaign labels', () => {
  assert.deepEqual(campaignProperties('?utm_source=LinkedIn&utm_medium=portfolio&utm_campaign=Rae%20Engage'), {
    campaign_source:'linkedin', campaign_medium:'portfolio', campaign_name:'rae-engage',
  });
  assert.deepEqual(campaignProperties('?utm_source=alice%40example.com&utm_campaign=unknown'), {});
});
