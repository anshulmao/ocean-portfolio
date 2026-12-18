// Performance probe of the built site (dist/), for before/after comparisons of anything that changes its weight.
// Three profiles: phone (390×844, touch, 4× CPU), tablet (768×1024, touch, 2× CPU), and desktop (1440×900). Each run is a fresh
// browser with an empty cache, and records:
//   load     requests and bytes until the surface is ready, until the first dive is usable, and until every model pack
//            has settled; bytes are raw and "wire" (text types gzipped as a host would; GLB, fonts, images as they are)
//   time     ms to ready, to the first usable dive, to settled; long tasks (count, total ms) up to the first usable dive
//   memory   JS heap after load and after a 20 s dive (after a forced collection)
//   renderer renderer.info at the surface and in the dive: draw calls, triangles, programs, textures, geometries
//   frame    main-thread cost while diving: the time spent in animation-frame callbacks per drawn frame (the frame loop:
//            simulation, culling and the WebGL calls of the draw), and CDP's script/task time per second of dive
// SwiftShader draws on the CPU, so frame rates here say little about a GPU; the CPU/JS numbers, bytes, requests,
// calls, triangles and memory are what to compare. Noisy numbers are the median of the runs.
// SwiftShader also fills pixels slowly enough (a frame or two a second at 1440×900 on a shared machine) that everything
// the page paces by its frames, loading included, waits on it. So by default the page is told its display has a quarter
// of a pixel per CSS pixel: draw calls, triangles and the CPU work are unchanged, the fill is a sixteenth, and the
// timings measure the page rather than the software rasteriser. --real-fill keeps the profile's own pixel ratio (use it
// for screenshots and to read the pixel ratio the page picks); the result records which was used.
// --profile adds a CPU profile of the fixed steps (CDP sampling): the functions with the most self time (with
// PROBE_JS_FLAGS=--max-inlined-bytecode-size=0 a function inlined into its caller is counted as itself), and saves
// the profile as <out>/<label>-<profile>-<run>.cpuprofile (DevTools opens it).
//   node tools/perf-probe.mjs [--runs 3] [--only phone|tablet|desktop] [--label name] [--shots] [--real-fill] [--profile] [--upload] [--seconds 20] [--settle-ms 0] [--ocean-path /ocean.html] [--startup-only | --shell] [--out dir] [--dist dir]
// Run `npm run build` first. Writes <out>/perf-<label>.json and prints a table. PLAYWRIGHT_CHROMIUM_PATH as for smoke.
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {launchBrowser} from './browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), option = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
// --dist serves another build (a copy of an earlier one, to compare against); its vercel.json is the one beside it.
const dist = path.resolve(option('dist', path.join(root, 'dist')));
const RUNS = Number(option('runs', 3)), ONLY = option('only', ''), LABEL = option('label', 'probe'), SHOTS = args.includes('--shots'), FILL = args.includes('--real-fill') ? 'real' : 'lite', PROFILE = args.includes('--profile'), UPLOAD = args.includes('--upload');
const OCEAN_PATH = option('ocean-path','/ocean.html'), SHELL = args.includes('--shell'), START_ONLY = args.includes('--startup-only');
const OUT = path.resolve(option('out', path.join(os.tmpdir(), 'ocean-perf')));
await fs.mkdir(OUT, {recursive: true});
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.pdf': 'application/pdf', '.xml': 'application/xml', '.txt': 'text/plain', '.md': 'text/markdown'};
const TEXT = /^(?:text\/|application\/(?:json|xml)|image\/svg)/;

// The server notes every response with its raw size and the size a compressing host would send.
const wire = new Map();
async function wireSize(file, bytes, type) { if (!TEXT.test(type)) return bytes.length; if (!wire.has(file)) wire.set(file, zlib.gzipSync(bytes, {level: 6}).length); return wire.get(file); }
// Headers as the host sends them (vercel.json, written by the build).
const HOST_HEADERS = JSON.parse(await fs.readFile(path.join(dist, '..', 'vercel.json'), 'utf8')).headers.map(rule => ({match: new RegExp(`^${rule.source}$`), headers: rule.headers}));
const hostHeaders = pathname => Object.fromEntries(HOST_HEADERS.filter(rule => rule.match.test(pathname)).flatMap(rule => rule.headers.map(header => [header.key, header.value])));
let log = [];
const server = http.createServer(async (request, response) => {
  let file = path.join(dist, decodeURIComponent(new URL(request.url, 'http://local').pathname));
  if (!file.startsWith(dist)) { response.writeHead(403).end(); return; }
  try {
    if ((await fs.stat(file)).isDirectory()) file = path.join(file, 'index.html');
    const bytes = await fs.readFile(file), type = TYPES[path.extname(file)] || 'application/octet-stream';
    const head = request.method === 'HEAD';
    log.push({at: Date.now(), method: request.method, path: path.relative(dist, file), raw: head ? 0 : bytes.length, wire: head ? 0 : await wireSize(file, bytes, type)});
    response.writeHead(200, {...hostHeaders(new URL(request.url, 'http://local').pathname), 'Content-Type': type, 'Content-Length': bytes.length}); response.end(request.method === 'HEAD' ? undefined : bytes);
  } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/`;

const PROFILES = {
  phone: {context: {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 3}, throttle: 4, cores: 6},
  tablet: {context: {viewport: {width: 768, height: 1024}, isMobile: true, hasTouch: true, deviceScaleFactor: 2}, throttle: 2, cores: 6},
  // This machine has few cores, and fewer than five puts world.js in economy detail: a desktop says it has eight.
  desktop: {context: {viewport: {width: 1440, height: 900}, deviceScaleFactor: 1}, throttle: 1, cores: 8}
};
// Fixed places for the dive: [eye, look-at], each held for half of the dive.
const SPOTS = [[[0, -9, 4], [6, -12, -14]], [[-20, -22, -40], [-6, -28, -60]]];
const DIVE_SECONDS = Math.max(6, Number(option('seconds', 20)));
const SETTLE_MS = Math.max(0, Number(option('settle-ms', 0)));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Runs in the page before any of its scripts: long tasks from the start, every resource timed, and the time spent in
// each animation-frame callback.
function instrument({cores, lite, upload}) {
  Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', {get: () => cores, configurable: true});
  if (lite) Object.defineProperty(window, 'devicePixelRatio', {get: () => .25, configurable: true});
  performance.setResourceTimingBufferSize(5000);
  const probe = window.__probe = {longTasks: [], rafMs: 0, rafCalls: 0, drawGaps: [], drawWork: [], collecting: false, lastDraw: 0, uploadBytes: 0};
  // Only bufferSubData, not texture traffic or driver allocation. Measure in
  // a separate run so the wrapper doesn't alter the normal timing samples.
  if (upload) {
    const proto = WebGL2RenderingContext.prototype, original = proto.bufferSubData;
    proto.bufferSubData = function (...args) {
      if (probe.collecting) {
        const data = args[2], offset = args[3] ?? 0, length = args[4];
        if (ArrayBuffer.isView(data)) probe.uploadBytes += length
          ? length * (data.BYTES_PER_ELEMENT ?? 1)
          : data.byteLength - offset * (data.BYTES_PER_ELEMENT ?? 1);
        else if (data instanceof ArrayBuffer) probe.uploadBytes += data.byteLength;
      }
      return original.apply(this,args);
    };
  }
  try { new PerformanceObserver(list => { for (const entry of list.getEntries()) probe.longTasks.push([Math.round(entry.startTime), Math.round(entry.duration)]); }).observe({type: 'longtask', buffered: true}); } catch {}
  // The dive waits for the landmarks (world.js): the wall-clock moment they settle marks what a first dive must download.
  const watch = setInterval(() => { if (window.oceanDiagnostics?.landmarksSettled) { probe.landmarksAt = Date.now(); clearInterval(watch); } }, 50);
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = callback => raf(now => { const start = performance.now(), before = window.oceanDiagnostics?.frames; try { callback(now); } finally { const spent = performance.now() - start; probe.rafMs += spent; probe.rafCalls++; if (probe.collecting && before !== window.oceanDiagnostics?.frames) { if (probe.lastDraw) probe.drawGaps.push(now - probe.lastDraw); probe.lastDraw = now; probe.drawWork.push(spent); } } });
}

async function heap(cdp) { await cdp.send('HeapProfiler.collectGarbage'); return (await cdp.send('Runtime.getHeapUsage')).usedSize; }
async function cdpTimes(cdp) { const {metrics} = await cdp.send('Performance.getMetrics'), get = name => metrics.find(m => m.name === name)?.value ?? 0; return {task: get('TaskDuration') * 1000, script: get('ScriptDuration') * 1000, layout: get('LayoutDuration') * 1000, style: get('RecalcStyleDuration') * 1000}; }
const info = page => page.evaluate(() => {
  const r = window.oceanControls.getRenderer(), d = window.oceanDiagnostics;
  const rows = new Map(), undo = [];
  window.oceanControls.getScene().traverseVisible(node => {
    if (!node.geometry || !node.isMesh) return;
    const old = node.onBeforeRender;
    node.onBeforeRender = function (...args) {
      old.apply(this,args);
      const geometry=this.geometry, group=args[5], index=geometry.index,
        count=(index?.count ?? geometry.attributes.position?.count ?? 0),
        start=Math.max(geometry.drawRange.start,group?.start ?? 0),
        end=Math.min(geometry.drawRange.start+geometry.drawRange.count,(group?.start ?? 0)+(group?.count ?? Infinity),count);
      const name=this.name.replace(/ \([0-9]+\)$/, '') || this.parent?.name || this.material?.name || this.type;
      rows.set(name,(rows.get(name)||0)+Math.max(0,end-start)/3*(this.isInstancedMesh?this.count:1));
    };
    undo.push(()=>{node.onBeforeRender=old;});
  });
  try { window.oceanControls.render(); } finally { for(const restore of undo)restore(); }
  const triangleLeaders=[...rows].sort((a,b)=>b[1]-a[1]).slice(0,12);
  return {triangleLeaders,calls: r.info.render.calls, triangles: r.info.render.triangles, programs: r.info.programs?.length ?? 0, textures: r.info.memory.textures, geometries: r.info.memory.geometries, pixelRatio: d.pixelRatio, renderScale: d.renderScale, quality: d.quality, antialias: d.antialias};
});
const sumLog = (from, to) => { const list = log.filter(entry => entry.at >= from && entry.at <= to); return {requests: list.length, raw: list.reduce((n, e) => n + e.raw, 0), wire: list.reduce((n, e) => n + e.wire, 0)}; };

async function run(name, profile, index) {
  const browser = await launchBrowser({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...(process.env.PROBE_JS_FLAGS ? [`--js-flags=${process.env.PROBE_JS_FLAGS}`] : [])]});
  try { return await (SHELL?measureShell(name,profile,browser):measure(name, profile, index, browser)); } finally { await browser.close(); }
}
async function measureShell(name,profile,browser){
  const context=await browser.newContext(profile.context),page=await context.newPage();
  const cdp=await context.newCDPSession(page),error=[];
  page.on('pageerror',e=>error.push(e.message));
  try{
    if(profile.throttle>1)await cdp.send('Emulation.setCPUThrottlingRate',{rate:profile.throttle});
    log=[];const start=Date.now();
    // The phone homepage is the reading entry; desktop/tablet profile links
    // intentionally bypass WebGL here. To time the desktop redirect, run the
    // full probe separately with --ocean-path / --only desktop.
    await page.goto(new URL(name==='phone'?'/':'/profile.html',base).href,{waitUntil:'load'});
    await page.waitForFunction(()=>document.querySelector('.dv-porthole img')?.complete||window.oceanDiagnostics?.error);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const atReady=await page.evaluate(()=>{
      const image=document.querySelector('.dv-porthole img'),paint=performance.getEntriesByName('first-contentful-paint')[0];
      if(!image?.naturalWidth||!document.querySelector('h1')||window.oceanDiagnostics)throw Error('Reading entry did not render without WebGL');
      return {fcpMs:paint?.startTime??null,headline:document.querySelector('h1').textContent,
        pathname:location.pathname,eager:[...document.images].filter(image=>image.loading!=='lazy').length};
    });
    return {errors:error,...atReady,load:sumLog(start,Date.now())};
  }finally{await context.close();}
}
async function measure(name, profile, index, browser) {
  const context = await browser.newContext(profile.context), page = await context.newPage(), errors = [];
  await context.addInitScript(instrument, {cores: profile.cores, lite: FILL === 'lite', upload: UPLOAD});
  page.on('pageerror', error => errors.push(String(error.message).slice(0, 200)));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text().slice(0, 200)); });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  if (profile.throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', {rate: profile.throttle});
  log = [];
  const t0 = Date.now();
  await page.goto(new URL(OCEAN_PATH, base).href, {waitUntil: 'domcontentloaded', timeout: 120000});
  await page.waitForFunction(() => window.oceanDiagnostics?.ready === true || window.oceanDiagnostics?.error, null, {timeout: 180000, polling: 50});
  const tReady = Date.now();
  const ready = await page.evaluate(() => ({readyAt: window.oceanDiagnostics.readyAt, error: window.oceanDiagnostics.error, startup: window.oceanDiagnostics.startup}));
  if (ready.error) throw Error(`${name}: ${ready.error}`);
  const loadReady = sumLog(t0, tReady);
  if(START_ONLY)return {profile:name,run:index,errors,load:{ready:loadReady},time:{readyMs:ready.readyAt},startup:ready.startup};
  // The surface as a visitor first sees it: a clear day, with weather and the clock held fixed for matched runs.
  await page.evaluate(() => { document.querySelector('#day')?.click(); window.oceanControls.weather.set('clear'); window.oceanControls.weather.lock(true); window.oceanControls.time.lock(true); window.oceanControls.setRenderBudget('full'); });
  await sleep(1500);
  const surface = await info(page);
  if (SHOTS) await page.screenshot({path: path.join(OUT, `${LABEL}-${name}-surface.png`)});
  const heapReady = await heap(cdp), atSurface = await page.evaluate(() => ({optionalModels: window.oceanDiagnostics.optionalModels, requests: performance.getEntriesByType('resource').length}));
  // The first dive, as the dive button asks for it.
  await page.evaluate(() => window.oceanControls.startDive());
  await page.waitForFunction(() => window.oceanExperienceMetrics.snapshot().stages.firstUsableDive !== undefined, null, {timeout: 240000, polling: 100});
  const tDive = Date.now();
  const diveStages = await page.evaluate(() => ({stages: window.oceanExperienceMetrics.snapshot().stages, longTasks: window.__probe.longTasks}));
  const loadDive = sumLog(t0, tDive);
  const longUntilDive = diveStages.longTasks.filter(([start]) => start <= diveStages.stages.firstUsableDive);
  // Every model pack settled (landmarks, then creatures and corals): what the whole first visit downloads.
  await page.waitForFunction(() => { const d = window.oceanDiagnostics; return d.landmarksSettled && (d.optionalModels === 'settled' || d.prewarm === 'data-saver'); }, null, {timeout: 300000, polling: 250}).catch(() => errors.push('models never settled'));
  const tSettled = Date.now(), loadSettled = sumLog(t0, tSettled), loadGate = sumLog(t0, await page.evaluate(() => window.__probe.landmarksAt || Date.now()));
  // What was fetched, largest first (a file fetched twice shows count 2).
  const files = {};for (const entry of log) if (entry.at <= tSettled) { const f = files[entry.path] ||= {count: 0, wire: 0, first: entry.at - t0}; f.count++; f.wire += entry.wire; }
  const settledAt = await page.evaluate(() => window.oceanExperienceMetrics.snapshot().stages.optionalModelsSettled ?? null);
  // The dive: two fixed places, half of it each. Frame cost is what the frame loop spent per frame it drew.
  if (SETTLE_MS) await sleep(SETTLE_MS);
  const frames = [];
  let dive = null, hotspots = null, fixed = null;
  const before = await cdpTimes(cdp), clockBefore = Date.now();
  for (const [i, [eye, look]] of SPOTS.entries()) {
    await page.evaluate(([eye, look]) => window.oceanControls.place(eye, look), [eye, look]);
    await sleep(1500);
    const start = await page.evaluate(() => { const p = window.__probe; p.lastDraw = 0; p.collecting = true; p.drawGaps = []; p.drawWork = []; p.uploadBytes = 0; return {at: performance.now(), ms: p.rafMs, calls: p.rafCalls, frames: window.oceanDiagnostics.frames, backgroundSteps:window.oceanDiagnostics.work.steps}; });
    await sleep(DIVE_SECONDS * 500 - 1500);
    const end = await page.evaluate(() => { const p = window.__probe, d=window.oceanDiagnostics; p.collecting = false; return {at: performance.now(), ms: p.rafMs, calls: p.rafCalls, frames: d.frames, gaps: p.drawGaps, work: p.drawWork, uploadBytes: p.uploadBytes, backgroundSteps:d.work.steps, drawCalls:d.drawCalls, triangles:d.triangles, displayHz:d.displayHz, gpuMs:d.gpuMs}; });
    frames.push({ms: end.ms - start.ms, calls: end.calls - start.calls, drawn: end.frames - start.frames, elapsed: end.at - start.at, gaps: end.gaps, work: end.work, uploadBytes: end.uploadBytes, backgroundSteps:end.backgroundSteps-start.backgroundSteps, drawCalls:end.drawCalls, triangles:end.triangles, displayHz:end.displayHz, gpuMs:end.gpuMs});
    if (i === 0) {
      dive = await info(page);
      if (SHOTS) await page.screenshot({path: path.join(OUT, `${LABEL}-${name}-dive.png`)});
    } else if (SHOTS) await page.screenshot({path: path.join(OUT, `${LABEL}-${name}-slope.png`)});
  }
  const q = (values, p) => values.length ? +[...values].sort((a,b) => a-b)[Math.min(values.length-1, Math.floor(values.length*p))].toFixed(2) : null;
  const summarize = ({gaps, work, elapsed}) => ({elapsed, draws: work.length, fps: +(work.length * 1000 / elapsed).toFixed(1), drawP50Ms: q(gaps,.50), drawP95Ms: q(gaps,.95), frameWorkP95Ms: q(work,.95)});
  const percentiles = summarize({gaps:frames.flatMap(f=>f.gaps), work:frames.flatMap(f=>f.work), elapsed:frames.reduce((n,f)=>n+f.elapsed,0)});
  const after = await cdpTimes(cdp), seconds = (Date.now() - clockBefore) / 1000;
  // Do the fixed-step CPU diagnostic after the natural frame pacing
  // windows, so blocking this test doesn't perturb the next camera's tail.
  await page.evaluate(([eye, look]) => window.oceanControls.place(eye, look), SPOTS[0]);
  await sleep(1500);
  if (PROFILE) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', {interval: 200}); await cdp.send('Profiler.start'); }
  fixed = await page.evaluate(() => {
    const c = window.oceanControls, renderer = c.getRenderer(), render = renderer.render, steps = [], median = list => list.sort((a, b) => a - b)[list.length >> 1];
    renderer.render = () => {};
    try { for (let i = 0; i < 130; i++) { const start = performance.now(); c.step(1 / 30, 1 / 30); if (i >= 10) steps.push(performance.now() - start); } } finally { renderer.render = render; }
    return {updateMs: +median(steps).toFixed(2), updateP90Ms: +steps.sort((a, b) => a - b)[Math.floor(steps.length * .9)].toFixed(2)};
  });
  if (PROFILE) { const {profile: cpu} = await cdp.send('Profiler.stop'); hotspots = selfTimes(cpu, 120); await fs.writeFile(path.join(OUT, `${LABEL}-${name}-${index}.cpuprofile`), JSON.stringify(cpu)); }
  const heapDive = await heap(cdp);
  const drawn = frames.reduce((n, f) => n + f.drawn, 0), rafMs = frames.reduce((n, f) => n + f.ms, 0);
  const detail = await page.evaluate(() => { const d = window.oceanDiagnostics; return {renderScale: d.renderScale, pixelRatio: d.pixelRatio, quality: d.quality, gpuTier: d.gpuTier, antialias: d.antialias, fps: d.fps, preparedChart: d.preparedChart ?? false, work: {steps: d.work.steps, ms: Math.round(d.work.ms), longest: d.work.longest, longestName: d.work.longestName}, under: d.startup.under, coralCache: window.oceanControls.models?.coralCache?.status ?? null}; });
  detail.atSurface = atSurface;
  return {
    profile: name, run: index, errors, files: Object.fromEntries(Object.entries(files).sort((a, b) => b[1].wire - a[1].wire)),
    load: {ready: loadReady, gate: loadGate, dive: loadDive, settled: loadSettled},
    time: {readyMs: ready.readyAt, diveMs: diveStages.stages.firstUsableDive, settledMs: settledAt, longTasksToDive: longUntilDive.length, longTaskMsToDive: longUntilDive.reduce((n, [, d]) => n + d, 0), longestToDive: Math.max(0, ...longUntilDive.map(([, d]) => d))},
    memory: {heapReadyMB: +(heapReady / 1e6).toFixed(1), heapDiveMB: +(heapDive / 1e6).toFixed(1)},
    renderer: {surface, dive},
    frame: {drawn, ...(UPLOAD ? {bufferUploadBytesPerDraw: Math.round(frames.reduce((sum,f)=>sum+f.uploadBytes,0)/Math.max(1,drawn))} : {}), rafMsPerFrame: drawn ? +(rafMs / drawn).toFixed(2) : null, scriptMsPerSecond: +((after.script - before.script) / seconds).toFixed(1), taskMsPerSecond: +((after.task - before.task) / seconds).toFixed(1), styleLayoutMsPerSecond: +((after.style + after.layout - before.style - before.layout) / seconds).toFixed(1), ...fixed, ...percentiles, byView: frames.map(({backgroundSteps, drawCalls, triangles, displayHz, gpuMs, ...timing})=>({...summarize(timing), backgroundSteps, drawCalls, triangles, displayHz, gpuMs}))},
    detail, startup: ready.startup, ...(hotspots ? {hotspots} : {})
  };
}

// Self time per function (ms per fixed step), from a CDP CPU profile.
function selfTimes(profile, drawn) {
  const byId = new Map(profile.nodes.map(node => [node.id, node])), self = new Map();
  for (let i = 0; i < profile.samples.length; i++) {
    const node = byId.get(profile.samples[i]), frame = node.callFrame, dt = (profile.timeDeltas[i + 1] ?? 0) / 1000;
    const key = `${frame.functionName || '(anonymous)'} ${frame.url.split('/').pop()}:${frame.lineNumber + 1}`;
    self.set(key, (self.get(key) || 0) + dt);
  }
  return [...self].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([key, ms]) => [key, +(ms / Math.max(1, drawn)).toFixed(3)]);
}
const median = values => { const list = values.filter(v => typeof v === 'number').sort((a, b) => a - b); return list.length ? list[list.length >> 1] : null; };
// The median of every numeric leaf across the runs; the rest is taken from the first run.
function combine(runs) {
  const merge = (items) => {
    const first = items[0];
    if (typeof first === 'number') return median(items);
    if (first && typeof first === 'object' && !Array.isArray(first)) return Object.fromEntries(Object.keys(first).map(key => [key, merge(items.map(item => item?.[key]))]));
    return first;
  };
  return merge(runs);
}

const results = {label: LABEL, at: new Date().toISOString(), runs: RUNS, fill: FILL, profiles: {}};
try {
  for (const [name, profile] of Object.entries(PROFILES)) {
    if (ONLY && ONLY !== name) continue;
    const runs = [];
    for (let i = 0; i < RUNS; i++) { const result = await run(name, profile, i); runs.push(result); console.error(SHELL?`${name} run ${i + 1}/${RUNS}: reading FCP ${result.fcpMs} ms, ${result.load.wire} bytes`:`${name} run ${i + 1}/${RUNS}: ready ${result.time.readyMs} ms, dive ${result.time.diveMs ?? 'not measured'} ms, ${result.frame?.rafMsPerFrame ?? 'not measured'} ms/frame${result.errors.length ? ', errors: ' + result.errors.join(' | ') : ''}`); }
    results.profiles[name] = {median: combine(runs), runs};
  }
} finally { server.close(); }
await fs.writeFile(path.join(OUT, `perf-${LABEL}.json`), JSON.stringify(results, null, 1));

const kb = n => `${(n / 1024).toFixed(0)} KB`, mb = n => `${(n / 1048576).toFixed(2)} MB`;
const rows = SHELL?[['reading FCP (ms)',m=>m.fcpMs],['reading wire bytes',m=>kb(m.load.wire)],['reading requests',m=>m.load.requests],['eager images',m=>m.eager]]:START_ONLY?[['requests to ready',m=>m.load.ready.requests],['wire bytes to ready',m=>kb(m.load.ready.wire)],['ready (ms)',m=>m.time.readyMs]]:[
  ['requests to ready', m => m.load.ready.requests], ['wire bytes to ready', m => kb(m.load.ready.wire)], ['raw bytes to ready', m => kb(m.load.ready.raw)],
  ['requests until dive may go under', m => m.load.gate.requests], ['wire bytes until dive may go under', m => mb(m.load.gate.wire)],
  ['requests to first dive', m => m.load.dive.requests], ['wire bytes to first dive', m => mb(m.load.dive.wire)],
  ['requests to settled', m => m.load.settled.requests], ['wire bytes to settled', m => mb(m.load.settled.wire)],
  ['ready (ms)', m => m.time.readyMs], ['first usable dive (ms)', m => m.time.diveMs], ['models settled (ms)', m => m.time.settledMs],
  ['long tasks to dive', m => `${m.time.longTasksToDive} / ${m.time.longTaskMsToDive} ms (max ${m.time.longestToDive})`],
  ['heap after ready (MB)', m => m.memory.heapReadyMB], ['heap after dive (MB)', m => m.memory.heapDiveMB],
  ['surface calls / tris', m => `${m.renderer.surface.calls} / ${Math.round(m.renderer.surface.triangles / 1000)}k`],
  ['dive calls / tris', m => `${m.renderer.dive.calls} / ${Math.round(m.renderer.dive.triangles / 1000)}k`],
  ['programs / textures / geometries', m => `${m.renderer.dive.programs} / ${m.renderer.dive.textures} / ${m.renderer.dive.geometries}`],
  ['world update ms (1/30 s step)', m => m.frame.updateMs], ['world update p90 ms', m => m.frame.updateP90Ms],
  ['frame-loop ms per drawn frame', m => m.frame.rafMsPerFrame], ['script ms per s (dive)', m => m.frame.scriptMsPerSecond], ['main-thread task ms per s', m => m.frame.taskMsPerSecond],
  ['drawn fps (SwiftShader)', m => m.frame.fps], ['scene-draw gap p50 / p95 ms', m => `${m.frame.drawP50Ms} / ${m.frame.drawP95Ms}`], ['frame callback p95 ms', m => m.frame.frameWorkP95Ms], ['pixel ratio × scale', m => `${m.renderer.dive.pixelRatio} (${m.renderer.dive.renderScale})`]
];
const names = Object.keys(results.profiles);
console.log(`\nperf-probe ${LABEL}, median of ${RUNS} run(s), ${FILL} fill\n`);
console.log(['metric'.padEnd(34), ...names.map(n => n.padStart(26))].join(''));
for (const [title, get] of rows) console.log([title.padEnd(34), ...names.map(n => String(get(results.profiles[n].median)).padStart(26))].join(''));
console.log(`\n${path.join(OUT, `perf-${LABEL}.json`)}`);
