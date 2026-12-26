// Bundles the ocean page's scripts for publishing. ocean-refined/ is served as it is written in development, one file a
// module; a visitor would ask for some 140 of them, so the build joins them into a handful of files named by their own
// content, which a browser may keep for good.
//
// index.html stays the one list of what the page runs. Its module scripts become three, in the same order:
//   first   analytics and the health report, so that they still report when the world does not come up
//   world   the 3D scene
//   panels  everything else on the page (the archive, the map, the dive summary, sound, the instruments)
// Code two of them share goes into files both import, so every module still runs once. three.js has a file of its own:
// it changes far less often than the rest.
import fs from 'node:fs/promises';
import path from 'node:path';

// Published scripts keep every name as written, so an error in a visitor's console still reads.
const OPTIONS = {bundle: true, format: 'esm', target: 'es2022', minifyWhitespace: true, minifySyntax: true, charset: 'utf8',
  legalComments: 'inline', metafile: true, write: false, logLevel: 'silent',
  // The line number of an error report (health-report.js) then says where in a bundle it happened.
  lineLimit: 500};
const FIRST = ['analytics.js', 'health-report.js'], WORLD = ['world.js'];
// Pages outside the ocean load this one by its plain name, and must get the module the ocean runs.
const STABLE = ['analytics.js'];
// Written to the published folder beside the bundles (sync-services.mjs).
const SEPARATE = ['services-config.js'];
// Imported on demand in the source and part of a bundle that is on the page by then: no request of their own, and none
// that could fail in a tab left open across a deployment.
const RESIDENT = ['submissions.js', 'ui-ticker.js'];

export const HASHED_SCRIPT = /^[a-z0-9-]+-[A-Z2-7]{8}\.js$/;

const moduleScripts = html => [...html.matchAll(/^[ \t]*<script type="module" src="\.\/([^"]+)"><\/script>[ \t]*\n/gm)];

// Each script tag of the source page fails alone: an error in one leaves the others running. Joined in one file the first
// error would end them all, so the body of a script nothing imports runs inside a try of its own, and what it throws is
// reported as the uncaught error it would have been.
export function isolated(text) {
  if (/^export\b/m.test(text)) return text;
  const imports = [];
  const body = text.replace(/^import\s*(?:[\w$*{}\s,]+?\s*from\s*)?(["'])[^"'\n]+\1[ \t]*;?/gm, statement => { imports.push(statement); return ''; });
  return `${imports.join('\n')}\ntry{\n${body}\n}catch(error){if(globalThis.reportError)reportError(error);else setTimeout(()=>{throw error;});}\n`;
}

/**
 * Write the page's scripts to `out` and return the page with its script tags replaced.
 * `edits`: per source file, the replacements the published copy needs, as [text, replacement] pairs. One that no longer
 * finds its text stops the build.
 */
export async function bundleOcean({source, out, html, edits = {}}) {
  const {build, transform} = await import('esbuild').catch(() => { throw Error('esbuild is not installed: run npm install'); });
  const tags = moduleScripts(html), scripts = tags.map(tag => tag[1]);
  for (const name of [...FIRST, ...WORLD]) if (!scripts.includes(name)) throw Error(`index.html no longer loads ${name}`);
  const groups = {first: FIRST, world: WORLD, panels: scripts.filter(name => !FIRST.includes(name) && !WORLD.includes(name))};
  const entries = new Set(scripts), pending = new Map(Object.entries(edits).map(([name, list]) => [name, [...list]]));
  const read = async name => {
    let text = await fs.readFile(path.join(source, name), 'utf8');
    for (const [find, replacement] of pending.get(name) || []) {
      if (!text.includes(find)) throw Error(`${name}: ${JSON.stringify(find)} not found`);
      text = text.replaceAll(find, () => replacement);
    }
    return text;
  };
  const used = new Set();
  const plugin = {name: 'ocean', setup({onResolve, onLoad}) {
    onResolve({filter: /^group:/}, ({path: name}) => ({path: name.slice(6), namespace: 'group'}));
    onLoad({filter: /.*/, namespace: 'group'}, ({path: name}) => ({resolveDir: source,
      contents: (groups[name] || [name === 'three' ? 'vendor/three.module.min.js' : 'tropical-shore.js']).map(script => `import './${script}';`).join('\n')}));
    onResolve({filter: /^\.\.?\//}, ({path: name, kind, resolveDir}) => {
      const file = path.relative(source, path.resolve(resolveDir, name)).replaceAll('\\', '/');
      if (SEPARATE.includes(file)) return {path: './' + file, external: true};
      if (kind === 'dynamic-import' && RESIDENT.includes(file)) throw Error(`${file} is imported on demand in a form the build does not know`);
      return {path: path.join(source, file)};
    });
    onLoad({filter: /\.js$/}, async ({path: file}) => {
      const name = path.relative(source, file).replaceAll('\\', '/'); used.add(name);
      let contents = await read(name);
      for (const target of RESIDENT) {
        const call = new RegExp(`\\bimport\\(\\s*(["'])\\./${target.replace('.', '\\.')}\\1\\s*\\)`, 'g');
        if (!call.test(contents)) continue;
        const names = [...(await read(target)).matchAll(/^export (?:async )?(?:function|const|let|class) ([\w$]+)/gm)].map(match => match[1]), alias = export_ => `resident_${export_}`;
        contents = `import {${names.map(name => `${name} as ${alias(name)}`)}} from './${target}';\n` + contents.replace(call, `Promise.resolve({${names.map(name => `${name}:${alias(name)}`)}})`);
      }
      // Read as it stands first: inside a block of its own a name declared twice would pass, and the browser refuses it.
      if (entries.has(name)) { await transform(contents, {format: 'esm', target: 'es2022', logLevel: 'silent'}); contents = isolated(contents); }
      return {contents, loader: 'js', resolveDir: path.dirname(file)};
    });
  }};
  const write = async (name, text) => fs.writeFile(path.join(out, name), text);

  const result = await build({...OPTIONS, absWorkingDir: source, outdir: out, splitting: true, plugins: [plugin],
    entryNames: '[name]-[hash]', chunkNames: '[name]-[hash]',
    entryPoints: [...[...Object.keys(groups), 'three', 'shore-worker'].map(name => ({in: `group:${name}`, out: name})), ...STABLE.map(name => ({in: './' + name, out: path.parse(name).name}))]});
  for (const name of Object.keys(edits)) if (!used.has(name)) throw Error(`${name} has edits and is not part of the page`);

  // Shared files are all called chunk-<hash>: name each after its largest module, for the console and the network panel.
  const {outputs} = result.metafile, base = file => path.basename(file), renamed = new Map();
  for (const [file, {entryPoint, inputs}] of Object.entries(outputs)) if (!entryPoint && base(file).startsWith('chunk-')) {
    const [largest] = Object.entries(inputs).sort((a, b) => b[1].bytesInOutput - a[1].bytesInOutput)[0] || ['shared.js'];
    renamed.set(base(file), base(largest).split('.')[0].toLowerCase() + base(file).slice(5));
  }
  const rename = text => text.replace(/\bchunk-[A-Z2-7]{8}\.js\b/g, name => renamed.get(name) || name);
  const page = {}, graph = new Map();
  for (const [file, output] of Object.entries(outputs)) {
    const stable = STABLE.find(name => output.entryPoint === name), entry = output.entryPoint?.match(/^group:([\w-]+)$/)?.[1];
    const name = stable || rename(base(file)), text = result.outputFiles.find(item => base(item.path) === base(file)).text;
    if (entry === 'three') continue;
    if (entry) page[entry] = name;
    await write(name, rename(text));
    const reached = kind => output.imports.filter(item => item.kind === kind && !item.external).map(item => rename(base(item.path)));
    graph.set(name, {statics: reached('import-statement'), dynamics: reached('dynamic-import'), modules: Object.keys(output.inputs), bytes: output.bytes});
  }

  // One tag each, in the page's order, and a preload for every file they import, so that all of them are asked for at once
  // instead of a level of imports a round trip. The files the dive needs follow: asked for from the page's head, a slow
  // connection carries them after the ones that put the surface on screen.
  const order = ['first', 'world', 'panels'].map(name => page[name]);
  const closure = names => { const seen = new Set(), walk = name => { if (seen.has(name)) return; seen.add(name); graph.get(name).statics.forEach(walk); }; names.forEach(walk); return seen; };
  const surface = closure([page.first, page.world]), panels = closure([page.panels]);
  const later = closure([...surface].flatMap(name => graph.get(name).dynamics));
  const preload = (name, low) => `<link rel="modulepreload"${low ? ' fetchpriority="low"' : ''} href="./${name}">`;
  const links = [...[...surface].filter(name => !order.includes(name)).sort((a, b) => graph.get(b).bytes - graph.get(a).bytes).map(name => preload(name)),
    ...[...panels].filter(name => !order.includes(name) && !surface.has(name)).map(name => preload(name)),
    ...[...later].filter(name => !surface.has(name) && !panels.has(name)).map(name => preload(name, true))];
  // The shore worker (tropical-shore.js) starts before the page's scripts have arrived, and before the stylesheet, which a
  // script further down would wait for.
  const starter = `<script>{const start=window.oceanShoreWorker={sent:[]};try{const worker=start.worker=new Worker('./${page['shore-worker']}',{type:'module',name:'shore'});worker.onmessage=event=>start.sent.push(event);worker.onerror=()=>start.failed=true;}catch{start.failed=true;}}</script>`;
  if (!html.includes('  <link rel="stylesheet"')) throw Error('index.html links no stylesheet');
  html = html.replace('  <link rel="stylesheet"', `  ${starter}\n  <link rel="stylesheet"`);
  let written = 0;
  html = html.replace(/[ \t]*<!--(?:(?!-->)[^])*-->[ \t]*\n(?=[ \t]*<link rel="modulepreload")/, '').replace(/^[ \t]*<link rel="modulepreload"[^>]*>[ \t]*\n/gm, '')
    .replace(/^[ \t]*<script type="module" src="\.\/[^"]+"><\/script>[ \t]*\n/gm, () => written++ ? '' : order.map(name => `  <script type="module" src="./${name}"></script>\n`).join(''))
    .replace('</head>', `  ${links.join('\n  ')}\n</head>`);
  return {html, scripts: [...graph.keys()], graph, worker: page['shore-worker'], modules: [...used]};
}
