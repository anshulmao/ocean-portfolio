import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {readingIcon as icon} from './reading-icons.mjs';
import {renderPortfolioDirections} from './render-portfolio-directions.mjs';
import {auroraFooter} from './aurora-footer.mjs';
import {diveRenderer} from './render-dive.mjs';

const templateRoot=path.join(path.dirname(fileURLToPath(import.meta.url)),'templates');
const escape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const json=value=>JSON.stringify(value).replaceAll('<','\\u003c');
const pad=n=>String(n).padStart(2,'0');
const projectIcons={rae:'build',reengage:'chat',sage:'health',wattmana:'energy','ocean-world':'wave',openclaw:'code'};
const accents={rae:'rae',reengage:'engage',sage:'sage',wattmana:'watt','ocean-world':'world',openclaw:'claw'};
const accent=id=>`--c:var(--o-${accents[id]??'accent'})`;

// A complete reading path: all content and links work without JavaScript.
export async function renderPortfolio({out,content,media={},siteURL}){
  const origin=new URL(siteURL).origin, projects=content.projects.entries;
  const ids=new Set();
  for(const entry of projects){
    if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.id)||ids.has(entry.id))throw Error('Invalid or duplicate project route: '+entry.id);
    ids.add(entry.id);
  }
  const overview=content.about.entries.find(e=>e.id==='overview')??content.about.entries[0];
  const resume=content.resume.entries[0], now=content.experience.entries[0];
  const publicLinks=(overview.links??[]).filter(link=>/^https:\/\/(?:www\.)?(?:linkedin\.com|github\.com)\//.test(link.url)).map(link=>link.url);
  const person={'@context':'https://schema.org','@type':'Person','@id':origin+'/profile.html#person',name:'Anshul Ramprasad',url:origin+'/profile.html',jobTitle:overview.role??overview.tag,sameAs:publicLinks};
  const paths=[];
  const stylesheet=await fs.readFile(path.join(templateRoot,'portfolio-reading.css'));
  const styleHash=createHash('sha256').update(stylesheet).digest('hex').slice(0,12);
  const diveSheet=await fs.readFile(path.join(templateRoot,'portfolio-dive.css'));
  const diveHash=createHash('sha256').update(diveSheet).digest('hex').slice(0,12);
  const localURL=(value,prefix)=>{
    if(/^https:\/\//.test(value)||/^mailto:/.test(value))return value;
    if(/^\.\/assets\/[a-zA-Z0-9_./-]+$/.test(value)&&!value.includes('..'))return prefix+value.slice(2);
    return null;
  };
  const linkAttrs=url=>url.startsWith('https:')?' target="_blank" rel="noopener noreferrer"':'';
  const newTab=url=>url.startsWith('https:')?'<span class="sr-only"> (opens a new tab)</span>':'';
  const tags=list=>list?.length?`<ul class="reading-tags">${list.map(text=>`<li>${escape(text)}</li>`).join('')}</ul>`:'';
  const linkIcon=link=>link.download?'download':link.url.startsWith('mailto:')?'mail':/github/.test(link.url)?'code':'diagonal';
  const links=(entry,prefix,className='reading-links')=>{
    const items=(entry.links??[]).map(link=>{const url=localURL(link.url,prefix);return url?`<a class="reading-chip" href="${escape(url)}"${link.download?' download':''}${linkAttrs(url)}>${icon(linkIcon(link))}<span>${escape(link.label)}</span>${newTab(url)}</a>`:'';}).filter(Boolean);
    return items.length?`<div class="${className}">${items.join('')}</div>`:'';
  };
  const image=(id,prefix,{eager=false,caption=true}={})=>{
    const asset=media[id];if(!asset)return '';
    const src=localURL(asset.src,prefix);if(!src)return '';
    return `<img src="${escape(src)}" alt="${escape(asset.alt)}" width="${Number(asset.width)}" height="${Number(asset.height)}" loading="${eager?'eager':'lazy'}" decoding="async">${caption?`<figcaption>${escape(asset.caption)}</figcaption>`:''}`;
  };
  const cover=(entry,prefix,eager=false)=>image(entry.id,prefix,{caption:false,eager})||`<div class="reading-concept">${icon(projectIcons[entry.id])}<span>${escape(entry.diagram?.label??entry.title)}</span>${entry.diagram?.steps?`<ol>${entry.diagram.steps.map((step,i)=>`<li><span>${pad(i+1)}</span>${escape(step)}</li>`).join('')}</ol>`:''}</div>`;
  const nav=prefix=>`<header class="reading-nav"><a class="reading-wordmark" href="${prefix}profile.html" aria-label="Anshul Ramprasad, portfolio home"><span class="reading-monogram" aria-hidden="true">a.</span><span>Anshul Ramprasad<small>Product · AI · Experience</small></span></a><nav aria-label="Portfolio"><ul>${[['projects','Work'],['about','About'],['experience','Experience'],['resume','Résumé'],['contact','Contact']].map(([id,label])=>`<li><a href="${prefix}profile.html#${id}">${label}</a></li>`).join('')}</ul></nav><a class="reading-dive" href="${prefix}ocean.html">${icon('wave')}<span>Explore the ocean</span>${icon('diagonal')}</a></header>`;
  const footer=prefix=>`<footer class="reading-footer"><p>Anshul Ramprasad <span>·</span> Kuala Lumpur, Malaysia</p><ul><li><a href="mailto:anshulramprasad@gmail.com">Email ${icon('diagonal')}</a></li>${publicLinks.map(url=>`<li><a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${/linkedin/.test(url)?'LinkedIn':'GitHub'} ${icon('diagonal')}<span class="sr-only"> (opens a new tab)</span></a></li>`).join('')}<li><a href="${prefix}privacy.html">Privacy</a></li><li><button class="analytics-toggle" type="button" data-analytics-toggle hidden>Analytics on · turn off</button></li><li><a href="${prefix}assets/models/CREDITS.md">Model credits</a></li></ul></footer>`;
  const document=({title,description,route,prefix='../../',main,socialImage,structured=person,page='home',bodyStyle='',navigation=null,bodyClass='',extraHead='',beforeMain='',dive=null})=>{
    const canonical=origin+route;
    const social=origin+'/'+(socialImage??'./assets/portfolio/home-page.png').replace(/^\.\//,'');
    // The reading site is read on the ocean's night palette, like the portfolio sheet in the dive (render-dive.mjs).
    // The five layout previews (render-portfolio-directions.mjs) keep the earlier sheet they were drawn on.
    const sheets=dive?`<link rel="stylesheet" href="${prefix}tokens.css"><link rel="stylesheet" href="${prefix}portfolio-dive.css?v=${diveHash}">`:`<link rel="stylesheet" href="${prefix}tokens.css"><link rel="stylesheet" href="${prefix}portfolio-reading.css?v=${styleHash}"><link rel="stylesheet" href="${prefix}ui-system.css">`;
    const body=dive?`<body class="reading-page dive-page reading-page--${page} ${bodyClass}"${bodyStyle?` style="${bodyStyle}"`:''}><a class="reading-skip" href="#main">Skip to content</a>${page === 'home' ? '' : dive.ocean}<div class="reading-progress" aria-hidden="true"></div>${dive.nav(prefix,page==='home')}${page==='home'?`<script type="module" src="${prefix}dive-scroll.js"></script>`:''}<main id="main">${main}</main>${page==='home'?auroraFooter():footer(prefix)}</body></html>\n`
      :`<body class="reading-page reading-page--${page} ${bodyClass}"${bodyStyle?` style="${bodyStyle}"`:''}><a class="reading-skip" href="#main">Skip to content</a><div class="reading-progress" aria-hidden="true"></div>${navigation??nav(prefix)}${beforeMain}<main id="main">${main}</main>${page==='home'?auroraFooter():''}${footer(prefix)}</body></html>\n`;
    return `<!doctype html>\n<html lang="en"${dive?' data-theme="night"':''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="${dive?'dark':'light dark'}"><meta name="theme-color" content="${dive?'#0b1630':'#f3fbfa'}"><title>${escape(title)}</title><meta name="description" content="${escape(description)}"><link rel="canonical" href="${escape(canonical)}"><meta property="og:site_name" content="Anshul Ramprasad"><meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(description)}"><meta property="og:type" content="website"><meta property="og:url" content="${escape(canonical)}"><meta property="og:image" content="${escape(social)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escape(title)}"><meta name="twitter:description" content="${escape(description)}"><meta name="twitter:image" content="${escape(social)}"><link rel="icon" href="${prefix}favicon.svg"><link rel="preload" href="${prefix}assets/fonts/outfit-300.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="${prefix}assets/fonts/outfit-400.woff2" as="font" type="font/woff2" crossorigin>${sheets}${extraHead}<script type="application/ld+json">${json(structured)}</script><script type="module" src="${prefix}analytics.js"></script></head>${body}`;
  };
  const write=async(file,text)=>{await fs.mkdir(path.dirname(path.join(out,file)),{recursive:true});await fs.writeFile(path.join(out,file),text);paths.push(file);};
  await fs.writeFile(path.join(out,'portfolio-reading.css'),stylesheet);
  await fs.writeFile(path.join(out,'portfolio-dive.css'),diveSheet);
  const dive=diveRenderer({escape,localURL,media,content});
  const sectionHeading=(number,label,title,description='')=>`<div class="reading-section-heading"><p class="reading-kicker">${label}</p><div><h2>${title}</h2>${description?`<p class="reading-section-intro">${description}</p>`:''}</div></div>`;
  const resumeLink=resume?.links?.find(link=>link.download);

  const hero=`<section class="reading-hero" aria-labelledby="hero-title"><div class="reading-hero-copy"><p class="reading-kicker">${icon('compass')}Product manager &amp; AI builder</p><h1 id="hero-title">I build<span>intelligent experiences.</span></h1><p class="reading-lead">I bring ideas to life through product design, AI, and work with real users.</p><div class="reading-actions"><a class="reading-button reading-button--primary" href="#projects">Explore my work ${icon('arrow')}</a>${resumeLink?`<a class="reading-text-link" href="${escape(localURL(resumeLink.url,'./'))}" download>${icon('download')}Get my résumé</a>`:''}</div><dl class="reading-proof"><div><dt>Now</dt><dd>${escape(now.title)}<span>${escape(now.org)}</span></dd></div><div><dt>Based in</dt><dd>${escape(overview.base)}<span>Malaysia</span></dd></div><div><dt>Focus</dt><dd>Idea to product<span>AI &amp; experience</span></dd></div></dl></div><figure class="reading-porthole"><div class="reading-porthole-marker" aria-hidden="true">00° / SURFACE</div><picture><source srcset="./assets/portfolio/surface-night.jpg" media="(prefers-color-scheme: dark)"><img src="./assets/portfolio/surface-day.jpg" alt="The ocean surface in my interactive portfolio" width="720" height="840" fetchpriority="high" decoding="async"></picture><figcaption><span>A little of my world</span><a href="./ocean.html">Take a dive ${icon('diagonal')}</a></figcaption></figure><p class="reading-hero-foot"><span>Real problems. Real users. Real products.</span><a href="#projects">Scroll to explore ${icon('arrow')}</a></p></section>`;

  const card=(entry,i,flagship=false)=>`<article id="${escape(entry.id)}" class="reading-project-card${flagship?' reading-project-card--flagship':''}" style="${accent(entry.id)}"><a class="reading-card-link" href="./projects/${entry.id}/index.html"><div class="reading-card-cover">${cover(entry,'./',flagship)}<span class="reading-card-open">${icon('diagonal')}<span class="sr-only">Read ${escape(entry.title)}</span></span></div><div class="reading-card-copy"><p class="reading-kicker">${icon(projectIcons[entry.id])}${escape(entry.tag)}</p><div class="reading-card-title"><h3>${escape(entry.title)}</h3><span class="reading-project-number">${pad(i+1)}</span></div><p>${escape(entry.summary)}</p><span class="reading-card-action">Read the story ${icon('arrow')}</span></div></a></article>`;
  const featured=projects.slice(0,4), experiments=projects.slice(4);
  const work=`<section id="projects" class="reading-section reading-section--work">${sectionHeading('02','Selected work','Ideas put into practice.','Enterprise AI and independent products. Each story shows the problem, my contribution, and what I learned.')}<div class="reading-flagship-grid">${featured.slice(0,2).map((entry,i)=>card(entry,i,true)).join('')}</div><div class="reading-project-grid">${featured.slice(2).map((entry,i)=>card(entry,i+2)).join('')}</div>${experiments.length?`<details class="reading-more-work"><summary><span>${icon('compass')}More experiments</span><span>Ocean World &amp; OpenClaw ${icon('arrow')}</span></summary><div class="reading-project-grid">${experiments.map((entry,i)=>card(entry,i+4)).join('')}</div></details>`:''}</section>`;

  const process=[
    {icon:'search',title:'Understand the problem',text:'I talk to users and examine how they work. I use their feedback and behavior to find the real problem.',example:'Rae',id:'rae'},
    {icon:'build',title:'Make the idea work',text:'I define the product, build prototypes, and do tests. I work with technical teams to prepare the product for real use.',example:'Rae Engage',id:'reengage'},
    {icon:'iterate',title:'Improve the experience',text:'I examine what happens after launch. Then I use the evidence to improve the product and help people use it.',example:'Rae Engage',id:'reengage'}
  ];
  const portrait=`<figure class="reading-portrait">${image('overview','./',{caption:false})}<figcaption><strong>Anshul Ramprasad</strong><span>Product manager. Builder. Diver.</span></figcaption></figure>`;
  const personalCopy=`<p>I became a certified diver at ten. I created this ocean portfolio to share the feeling of exploration.</p><p>I like a problem that needs a clear direction. I take ownership, learn quickly, and use the tools that help me make progress.</p>`;
  const introduction=`<section id="about" class="reading-section reading-introduction"><div class="reading-introduction-copy"><p class="reading-kicker">${icon('users')}A little about me</p><h2>A product person.<br>A builder at heart.</h2><div class="reading-prose">${personalCopy}</div>${links(overview,'./')}<a class="reading-text-link" href="#approach">How I work ${icon('arrow')}</a></div>${portrait}</section>`;
  const processMarkup=`<div class="reading-process"><ol>${process.map((step,i)=>`<li><span class="reading-process-number">${pad(i+1)}</span><div class="reading-process-copy"><span class="reading-process-icon">${icon(step.icon)}</span><h3>${step.title}</h3><p>${step.text}</p><a class="reading-text-link" href="./projects/${step.id}/index.html">See it in ${step.example} ${icon('arrow')}</a></div></li>`).join('')}</ol></div>`;
  const about=`<section id="approach" class="reading-section reading-section--deep reading-section--about">${sectionHeading('03','My approach','An idea is only the start.','The details of the experience make it useful.')}<div class="reading-about-layout"><div class="reading-approach-note"><p class="reading-kicker">What matters to me</p><h3>Built around real work.</h3><p>I use AI to explore ideas and build solutions. User conversations and product data help me decide what to improve.</p><p>The work continues after launch. The experience needs to fit how people actually work.</p><a class="reading-text-link" href="./projects/rae/index.html">Explore the Rae story ${icon('arrow')}</a></div>${processMarkup}</div></section>`;

  const experience=`<section id="experience" class="reading-section reading-section--deep reading-section--experience">${sectionHeading('04','Experience','Growing with the work.','My work at Twimbit grew from research and content into product ownership.')}<ol class="reading-roles">${content.experience.entries.map((entry,i)=>`<li id="${escape(entry.id)}" class="reading-role"><div class="reading-role-date"><span class="reading-timeline-dot">${icon(i===0?'briefcase':i===1?'file':'search')}</span><p class="reading-kicker">${escape(entry.tag)}</p><span>${i===0?'Current role':i===1?'Content & operations':'Research & analysis'}</span></div><div class="reading-role-copy"><h3>${escape(entry.title)}</h3><p>${escape(entry.summary)}</p>${(entry.body??[]).map(p=>`<p>${escape(p)}</p>`).join('')}${tags(entry.facts)}</div></li>`).join('')}</ol></section>`;

  const resumeSection=resume?`<section id="resume" class="reading-section reading-section--deep reading-section--resume">${sectionHeading('05','Résumé','The work, at a glance.')}<div class="reading-resume"><div class="reading-resume-content"><span class="reading-document-icon">${icon('file')}</span><h3>AI Product Manager</h3><p class="reading-resume-date">Updated ${escape(resume.issued)}</p><p>Product strategy, applied AI, and hands-on delivery. Download the PDF for the full record.</p>${links(resume,'./','reading-resume-links')}${resume.alternatives?.length?`<details class="reading-resume-variants"><summary><span>Looking for a specific role?</span>${icon('arrow')}</summary><p>Choose a résumé for the role.</p><ul>${resume.alternatives.map((link,i)=>`<li><a href="${escape(localURL(link.url,'./'))}" download><span><small>0${i+1} / PDF</small>${escape(link.label)}</span>${icon('download')}</a></li>`).join('')}</ul></details>`:''}</div><a class="reading-resume-preview" href="${escape(localURL(resumeLink.url,'./'))}" aria-label="Open the featured résumé PDF">${image('portfolio-resume','./',{caption:false})}<span>Open the full résumé ${icon('diagonal')}</span></a></div></section>`:'';
  const contact=`<section id="contact" class="reading-section reading-section--deep reading-contact"><div><h2>Have a problem<br>worth solving<span>?</span></h2><div class="reading-contact-copy"><p>Get in touch about a product role, an AI project, or an idea you want to make real.</p>${links(overview,'./','reading-contact-links')}</div></div></section>`;
  await write('profile.html',document({title:'Anshul Ramprasad · Forward deployed AI, product and engineering',description:overview.summary,route:'/profile.html',prefix:'./',main:dive.home,dive}));
  const alternate = {
    bodyClass:'folio',extraHead:'<meta name="robots" content="noindex,follow">',
    dive:{...dive,nav:dive.folioNav,ocean:''}
  };
  await write('folio.html',document({
    title:'Anshul Ramprasad · Selected work',description:overview.summary,route:'/profile.html',prefix:'./',
    ...alternate,main:dive.folio
  }));
  await renderPortfolioDirections({out,document,write,content,media,parts:{hero,introduction,work,about,experience,resume:resumeSection,contact,portrait,personalCopy,process:processMarkup},helpers:{escape,icon,links,cover,card,sectionHeading}});

  for(let index=0;index<projects.length;index++){
    const entry=projects[index];
    const route=`/projects/${entry.id}/`;
    const creativeWork={'@context':'https://schema.org','@type':'CreativeWork',name:entry.title,description:entry.summary,url:origin+route,creator:{'@id':person['@id'],'@type':'Person',name:person.name}};
    const info = {title:`${entry.title} · Anshul Ramprasad`, description:entry.summary,route,
      socialImage:media[entry.id]?.src,structured:[person,creativeWork],page:'project'};
    await write(`projects/${entry.id}/index.html`,document({...info,main:dive.project(index),dive}));
    await write(`folio/${entry.id}/index.html`,document({...info,...alternate,main:dive.project(index,'folio.html')}));
  }
  return {files:paths,routes:['/','/profile.html',...projects.map(entry=>`/projects/${entry.id}/`)]};
}
