import assert from 'node:assert/strict';
import {mkdir, readFile, stat} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname, resolve, sep} from 'node:path';
import {devices, webkit} from 'playwright';
import {launchBrowser} from './browser.mjs';

const engine=process.env.PROJECT_GRID_BROWSER || 'chromium';
const root=resolve('dist');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{
  try {
    let file=resolve(root,'.'+new URL(req.url,'http://local').pathname);
    if(!file.startsWith(root+sep)&&file!==root) return res.writeHead(403).end();
    if((await stat(file)).isDirectory()) file=resolve(file,'index.html');
    res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'}).end(await readFile(file));
  } catch {res.writeHead(404).end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin='http://127.0.0.1:'+server.address().port;
const ids=['rae','reengage','sage','wattmana','ocean-world','rim-rush','openclaw'];
let browser;
try {
  browser=engine==='webkit'?await webkit.launch():await launchBrowser();
  for(const width of [320,375,390,430,1440]) {
    const context=await browser.newContext({...(engine==='webkit'&&width<500?devices['iPhone 15']:{}),viewport:{width,height:844},deviceScaleFactor:1,reducedMotion:'reduce'});
    try {
      await context.route('**/*',route=>route.request().url().startsWith(origin)&&route.request().method()==='GET'&&!/\/api\/|analytics|posthog/.test(route.request().url())?route.continue():route.abort());
      const page=await context.newPage();
      assert.equal((await page.goto(origin+'/#projects')).status(),200);
      await page.evaluate(()=>document.fonts.ready);
      for(const sky of ['day','night']) {
        if(sky==='night') await page.getByRole('switch',{name:'Night sky'}).click();
        // Daybreak starts in Day with no data attribute; toggling to Night sets it explicitly.
        await page.waitForFunction(sky=>(document.body.dataset.daybreakSky==='night'?'night':'day')===sky,sky);
        assert.equal(await page.getByRole('switch',{name:'Night sky'}).getAttribute('aria-checked'),String(sky==='night'));
        const cards=await page.locator('#projects .dv-find').evaluateAll(nodes=>{
          const box=el=>{const {left,top,right,bottom,width,height}=el.getBoundingClientRect();return {left,top,right,bottom,width,height};};
          const text=el=>{const range=document.createRange();range.selectNodeContents(el);return [...range.getClientRects()].filter(rect=>rect.width>0&&rect.height>0).map(rect=>({left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom}));};
          return nodes.map(link=>{
            const art=link.querySelector('.dv-find-art'),name=link.querySelector('.dv-find-name'),line=link.querySelector('.dv-find-line');
            return {id:link.parentElement.id.replace('file-',''),children:link.children.length,card:box(link),art:box(art),name:box(name),line:box(line),
              text:[...text(name.querySelector('span')||name),...text(line)],content:link.textContent.trim(),href:link.getAttribute('href')};
          });
        });
        assert.deepEqual(cards.map(c=>c.id),ids);
        for(const c of cards) {
          const detail=engine+' '+width+'px '+sky+' '+c.id+' '+JSON.stringify(c);
          assert.equal(c.children,3,detail);
          assert.doesNotMatch(c.content,/Learn more:/i,detail);
          assert.equal(c.href,'/projects/'+c.id+'/',detail);
          assert.ok(c.line.top>=c.name.bottom-1,detail);
          assert.ok(Math.abs(c.line.left-c.name.left)<=1,detail);
          for(const rect of [c.art,c.name,c.line,...c.text]) {
            assert.ok(rect.left>=c.card.left-1&&rect.right<=c.card.right+1&&rect.top>=c.card.top-1&&rect.bottom<=c.card.bottom+1,detail);
          }
          const horizontal=(width<=470&&!['rae','reengage'].includes(c.id))||c.id==='openclaw';
          if(horizontal) {
            assert.ok(c.name.left>=c.art.right-1&&c.line.left>=c.art.right-1,detail);
            assert.ok(c.art.top<c.line.bottom&&c.art.bottom>c.name.top,detail);
          } else {
            assert.ok(c.name.top>=c.art.bottom-1,detail);
          }
        }
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page overflow '+width);
        if(width===390||width===1440) {
          const folder='.taste-skill/ui-review';
          await mkdir(folder,{recursive:true});
          await page.locator('#projects .dv-grid').screenshot({path:folder+'/project-grid-'+engine+'-'+width+'-'+sky+'.png',animations:'disabled'});
        }
        console.log('All seven project cards passed: '+engine+' '+width+'px '+sky);
      }
      for(const id of ['rae','ocean-world']){
        for(const sky of ['night','day']) {
          await page.evaluate(sky=>sessionStorage.setItem('daybreak:sky',sky),sky);
          assert.equal((await page.goto(origin+'/projects/'+id+'/')).status(),200);
          await page.evaluate(async()=>{await document.fonts.ready;window.scrollTo(0,0);});
          assert.equal(await page.locator('body').getAttribute('data-daybreak-sky'),sky);
          const brief=page.locator('.case-brief'), table=brief.getByRole('table',{name:'TL;DR',exact:true});
          const expected=id==='rae'?5:4;
          assert.equal(await table.locator('th[scope="row"]').count(),expected);
          assert.equal(await table.locator('td').count(),expected);
          const layout=await brief.evaluate(section=>{
            function fits(cell) {
              const range=document.createRange();
              range.selectNodeContents(cell);
              const box=cell.getBoundingClientRect();
              return [...range.getClientRects()].every(rect=>rect.left>=box.left-1&&rect.right<=box.right+1);
            }
            const bounds=section.getBoundingClientRect(), table=section.querySelector('table'), rows=[...table.rows];
            const first=table.querySelector('th').getBoundingClientRect(), tableBounds=table.getBoundingClientRect();
            const title=section.querySelector('h2').getBoundingClientRect();
            const gallery=document.querySelector('.case-gallery').getBoundingClientRect(),deep=document.querySelector('#deep-dive').getBoundingClientRect();
            const styles=rows.flatMap(row=>[...row.cells].map(cell=>({family:getComputedStyle(cell).fontFamily,size:getComputedStyle(cell).fontSize,visibility:getComputedStyle(cell).visibility,opacity:getComputedStyle(cell).opacity})));
            const panel=getComputedStyle(section);
            return {
              fraction:first.width/tableBounds.width,
              consistent:styles.every(s=>s.family===styles[0].family&&s.size===styles[0].size&&s.visibility==='visible'&&Number(s.opacity)===1),
              titleVisible:scrollY<=1&&title.top>=0&&title.bottom<=innerHeight,
              panelBackground:panel.backgroundColor, panelVisible:panel.visibility==='visible'&&Number(panel.opacity)===1&&panel.display!=='none',
              width:innerWidth,documentWidth:document.documentElement.scrollWidth,
              briefFits:bounds.left>=0&&bounds.right<=innerWidth+1,
              ordered:bounds.bottom<=gallery.top&&gallery.top<deep.top,
              allTextFits:rows.every(row=>[...row.cells].every(fits)),
            };
          });
          const label=engine+' '+width+'px '+sky+' '+id+' '+JSON.stringify(layout);
          assert.ok(layout.fraction>=.23&&layout.fraction<=.41,label+' : label column width');
          assert.ok(layout.consistent,label+' : equal font family/size and fully visible text');
          assert.ok(layout.panelVisible&&layout.titleVisible,label+' : TL;DR visibly present on initial viewport');
          assert.notEqual(layout.panelBackground,'rgba(0, 0, 0, 0)',label+' : visibly grouped panel');
          assert.ok(layout.briefFits&&layout.allTextFits&&layout.documentWidth<=layout.width+1,label+' : no overflow');
          assert.ok(layout.ordered,label+' : TL;DR then gallery then deep dive');
          if(width<=430||width===1440) {
            const folder='.taste-skill/ui-review';
            await mkdir(folder,{recursive:true});
            await page.screenshot({path:folder+'/project-brief-viewport-'+engine+'-'+id+'-'+width+'-'+sky+'.png',animations:'disabled'});
            await brief.screenshot({path:folder+'/project-brief-'+engine+'-'+id+'-'+width+'-'+sky+'.png',animations:'disabled'});
          }
          console.log('Project summary passed: '+label);
        }
      }
    } finally {await context.close();}
  }
} finally {
  await browser?.close();
  await new Promise(done=>server.close(done));
}
