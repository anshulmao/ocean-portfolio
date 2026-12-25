// The cache policy the host applies, in one place: the build writes these rules to vercel.json, the deploy fallback
// (prepare-output.mjs) turns them into routes, and the build check and the perf probe read them back the same way.
//
// Every source is a plain regular expression that is also valid in the host's own path syntax (groups in brackets,
// nothing capturing inside a group, dots escaped), so both readings match the same paths. A path gets its Cache-Control
// from exactly one rule; the build check proves that for every published file.
export const IMMUTABLE='public, max-age=31536000, immutable',REVALIDATE='public, max-age=0, must-revalidate',HOUR='public, max-age=3600, must-revalidate';
const cache=value=>[{key:'Cache-Control',value}];
// Names made from a file's own bytes: esbuild's chunks (eight characters of base 32), and the build's own twelve
// hexadecimal digits for the bundled stylesheet, the fonts and the responsive images.
const CHUNK='[\\w.-]+-[0-9A-Z]{8}\\.js',SHEET='[\\w.-]+-[0-9a-f]{12}\\.css',PACK='models/user-sets/v-',VERSION='[0-9a-f]{12}';
export function hostHeaderRules(){
  return [
    {source:'/(.*)',headers:[{key:'X-Content-Type-Options',value:'nosniff'},{key:'Referrer-Policy',value:'strict-origin-when-cross-origin'},{key:'X-Frame-Options',value:'SAMEORIGIN'}]},
    // Published under a name made from their own bytes, so a change is a new address and a browser may keep them for
    // good: the creature pack's directory, the script chunks, the bundled and the injected stylesheets, the fonts and
    // the responsive images. A second visit asks for none of them again.
    {source:`/assets/${PACK}(.*)`,headers:cache(IMMUTABLE)},
    {source:'/([\\w.-]+)-([0-9A-Z]{8})\\.js',headers:cache(IMMUTABLE)},
    {source:'/([\\w.-]+)-([0-9a-f]{12})\\.css',headers:cache(IMMUTABLE)},
    {source:`/assets/((?!${PACK}).*)-([0-9a-f]{12})\\.(woff2|webp)`,headers:cache(IMMUTABLE)},
    // The reading pages name their own scripts and sheets with ?v=<the file's hash> (the build stamps it from the
    // published bytes): the same promise, kept in the query instead of the name.
    {source:`/assets/((?!${PACK}).*)\\.(js|css)`,has:[{type:'query',key:'v',value:VERSION}],headers:cache(IMMUTABLE)},
    // Everything else that is text is asked about on every visit: pages, the few scripts with a fixed address, data.
    {source:`/((?!assets/)(?!${CHUNK}$)(?!${SHEET}$).*)\\.(js|css|html|json)`,headers:cache(REVALIDATE)},
    {source:`/assets/((?!${PACK}).*)\\.(js|css|html|json)`,missing:[{type:'query',key:'v'}],headers:cache(REVALIDATE)},
    // Pictures, sound and documents under a plain name: an hour.
    {source:`/assets/((?!${PACK})(?!.*-[0-9a-f]{12}\\.(?:woff2|webp)$)(?!.*\\.(?:js|css|html|json)$).*)`,headers:cache(HOUR)},
  ];
}
const condition=(query,{type,key,value})=>{
  if(type!=='query')throw Error(`Header rule condition of type ${type} is not supported here`);
  return query.has(key)&&(value===undefined||new RegExp(`^${value}$`).test(query.get(key)));
};
export function ruleMatches(rule,pathname,search=''){
  if(!new RegExp(`^${rule.source}$`).test(pathname))return false;
  const query=new URLSearchParams(search);
  return (rule.has??[]).every(item=>condition(query,item))&&!(rule.missing??[]).some(item=>condition(query,item));
}
// The headers a request receives; a later rule's value replaces an earlier one's, as on the host.
export const headersFor=(rules,pathname,search='')=>Object.fromEntries(rules.filter(rule=>ruleMatches(rule,pathname,search)).flatMap(rule=>rule.headers.map(header=>[header.key,header.value])));
// The rules that set Cache-Control for a request: there must never be two.
export const cacheRulesFor=(rules,pathname,search='')=>rules.filter(rule=>rule.headers.some(header=>header.key==='Cache-Control')&&ruleMatches(rule,pathname,search));
