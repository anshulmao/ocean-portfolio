import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const output=path.join(root,'.vercel/output/static');
if(!output.startsWith(root+path.sep))throw Error('Unexpected deployment output path');
await fs.rm(output,{recursive:true,force:true});
const config=JSON.parse(await fs.readFile(path.join(root,'vercel.json')));
await fs.mkdir(output,{recursive:true});await fs.cp(path.join(root,'dist'),output,{recursive:true});
// Each header rule becomes a route that adds its headers and carries on. A rule's source is written as a plain regular
// expression (tools/host-headers.mjs) and is anchored here the way the host anchors it, so a rule reaches the same
// paths either way; a source in the host's own path syntax (:name) would not, and stops this. Query conditions are
// the same in both.
const routes=config.headers.map(rule=>{
  if(/(?<![?\\]):[A-Za-z_]/.test(rule.source))throw Error(`Header rule ${rule.source} is not a plain regular expression`);
  return {src:`^${rule.source}$`,...(rule.has&&{has:rule.has}),...(rule.missing&&{missing:rule.missing}),headers:Object.fromEntries(rule.headers.map(h=>[h.key,h.value])),continue:true};
});
routes.push({handle:'filesystem'},{src:'/(.*)',status:404,dest:'/404.html'});
await fs.writeFile(path.join(root,'.vercel/output/config.json'),JSON.stringify({version:3,routes},null,2));console.log('Prepared static deployment output');
