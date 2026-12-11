import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

// A first-time player: no local asset proxy, no route fulfilment, no bundled
// game hooks, no seeded character/cache and the real production AI API.
const game=process.env.RO_COLD_URL??'https://irons163.github.io/ro-survivors-github-page/';
const name=process.env.RO_COLD_REPORT??'public-cold-start';
const skipAI=process.env.RO_COLD_SKIP_AI==='1';
const mobile=process.env.RO_COLD_MOBILE==='1';
const questions=(process.env.RO_COLD_QUESTIONS??'精煉有什麼風險？').split('|').filter(Boolean).slice(0,5);
if(skipAI)assert.ok(['127.0.0.1','localhost'].includes(new URL(game).hostname),'AI may only be skipped in local development');
const folder=new URL('../test-results/cold-start/',import.meta.url);await mkdir(folder,{recursive:true});
const report={url:game,assetSource:'public-network',freshContext:true,serviceWorkers:'allow',requests:[],errors:[],phases:{}};
const started=Date.now(),requests=new Map();let browser,phase='startup';
const chrome=process.env.CHROME_PATH??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const timer=setInterval(()=>{
 const pending=[...requests.values()].filter(r=>!r.finished&&!r.failed);
 console.log(JSON.stringify({phase,elapsedMs:Date.now()-started,requests:requests.size,pending:pending.length,oldest:pending.slice(0,4).map(r=>r.path),rateLimited:[...requests.values()].filter(r=>r.status===429).length}));
},10000);
try{
 browser=await chromium.launch({...(existsSync(chrome)?{executablePath:chrome}:{}),headless:true,args:['--enable-unsafe-swiftshader']});
 const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,locale:'zh-TW',serviceWorkers:'allow'});
 report.viewport=mobile?'mobile':'desktop';
 // Only scope multiplayer Presence to a test room; assets, game modules and
 // answers still come from their unmodified public URLs. No live chat sent.
 await context.addInitScript(({room})=>{
   localStorage.setItem('ro-survivors:settings',JSON.stringify({lang:'zh-TW',muted:true}));
   const native=window.fetch.bind(window);
   window.fetch=async function(resource,options){const response=await native(resource,options);const url=new URL(typeof resource==='string'||resource instanceof URL?String(resource):resource.url,document.baseURI);
     if(url.pathname.endsWith('/standalone-town-config.json')){const config=await response.clone().json();config.room=room;config.chatRelay={...config.chatRelay,enabled:false};return new Response(JSON.stringify(config),{status:200,headers:{'Content-Type':'application/json'}});}
     return response;
   };
 },{room:'ro-cold-test-'+crypto.randomUUID()});
 const page=await context.newPage(),cdp=await context.newCDPSession(page);await cdp.send('Network.enable');
 cdp.on('Network.requestWillBeSent',event=>{const url=new URL(event.request.url);if(url.protocol==='https:'||url.protocol==='http:')requests.set(event.requestId,{path:url.origin+url.pathname,type:event.type,startMs:Date.now()-started});});
 cdp.on('Network.responseReceived',event=>{const row=requests.get(event.requestId);if(row)Object.assign(row,{status:event.response.status,protocol:event.response.protocol,fromDiskCache:event.response.fromDiskCache,fromServiceWorker:event.response.fromServiceWorker});});
 cdp.on('Network.loadingFinished',event=>{const row=requests.get(event.requestId);if(row)Object.assign(row,{finished:true,endMs:Date.now()-started,bytes:event.encodedDataLength});});
 cdp.on('Network.loadingFailed',event=>{const row=requests.get(event.requestId);if(row)Object.assign(row,{failed:event.errorText,endMs:Date.now()-started});});
 page.on('pageerror',error=>report.errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error')report.errors.push(message.text().slice(0,1800));});
 await page.goto(game,{waitUntil:'domcontentloaded',timeout:30000});
 await page.waitForFunction(()=>document.querySelector('#sp-town')&&!document.querySelector('#sp-town').disabled,null,{timeout:60000});report.phases.startupMs=Date.now()-started;
 phase='character';await page.locator('#sp-town').click();await page.locator('#charselect:not(.hidden)').waitFor();await page.locator('#btn-create').click();await page.locator('#cc-name').fill('冷啟動測試');await page.locator('#cc-ok').click();await page.locator('#charselect:not(.hidden)').waitFor();
 phase='town';const townStart=Date.now();await page.locator('#btn-play').click();await page.locator('#south-gate-town[data-connection="online"]').waitFor({timeout:60000});await page.locator('#loading').waitFor({state:'hidden'});report.phases.townMs=Date.now()-townStart;
 await page.locator('#town-guide-launch').click();
 if(!skipAI){phase='ai';const aiStart=Date.now();report.answers=[];
 for(const question of questions){const answer=page.waitForResponse(response=>response.url().endsWith('/game-guide/ask')&&response.request().method()==='POST',{timeout:30000});
 await page.locator('#town-guide-question').fill(question);await page.locator('.guide-send').click();const response=await answer;assert.equal(response.status(),200);const result=await response.json();assert.equal(result.status,'answered');assert.equal(result.generation,'ai');assert.equal(result.model,'gpt-6-luna');assert.equal(result.verified,true);assert.ok(result.sources.length);if(question==='數值')assert.match(result.answer,/[？?]/);if(question==='寶石')assert.match(result.answer,/寶石/);report.answer={status:result.status,model:result.model,verified:result.verified};report.answers.push({question,...report.answer,text:result.answer});
 await page.locator('.guide-form[aria-busy]').waitFor({state:'detached'});}
 report.phases.aiMs=Date.now()-aiStart;}
 await page.screenshot({path:fileURLToPath(new URL(name+'.png',folder)),animations:'disabled'});
 await page.locator('#town-guide-close').click();await page.locator('#town-exit').click();await page.waitForFunction(()=>!document.querySelector('#south-gate-town'));assert.equal(await page.locator('#town-guide-launch').count(),0);
 assert.deepEqual(report.errors,[]);report.ok=true;
}catch(error){report.ok=false;report.error=error.stack;console.error(error);for(const context of browser?.contexts()??[])for(const page of context.pages())await page.screenshot({path:fileURLToPath(new URL(name+'-failure.png',folder))}).catch(()=>{});process.exitCode=1;
}finally{clearInterval(timer);report.elapsedMs=Date.now()-started;report.requests=[...requests.values()];await writeFile(new URL(name+'.json',folder),JSON.stringify(report,null,2)+'\n');let closing;await Promise.race([browser?.close(),new Promise(resolve=>{closing=setTimeout(resolve,5000);})]);clearTimeout(closing);}
console.log(JSON.stringify({ok:report.ok,phases:report.phases,requests:report.requests.length,errors:report.errors,error:report.error},null,2));
process.exit(process.exitCode??0);
