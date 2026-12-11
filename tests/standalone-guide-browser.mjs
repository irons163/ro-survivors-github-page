import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createGuideServer } from '../server/guide-server.mjs';
import { townRealtimeFixture } from './fixtures/town-realtime.mjs';

const root=new URL('../',import.meta.url),results=new URL('../test-results/guide/',import.meta.url);await mkdir(results,{recursive:true});
const corpus=JSON.parse(await readFile(new URL('../server/guide-corpus.json',import.meta.url)));
const published=process.env.RO_GUIDE_PUBLISHED==='1';
const cachedAssets=published&&process.env.RO_GUIDE_CACHE_ASSETS==='1';
const live=published||process.env.RO_GUIDE_LIVE==='1';
const guide=live?null:createGuideServer({corpus,allowLocalhost:true,rateLimit:100});
if(guide)await new Promise(resolve=>guide.listen(0,'127.0.0.1',resolve));
const guideURL=live?JSON.parse(await readFile(new URL('../ro-survivors-frontend-2026-12-02/standalone-guide-config.json',import.meta.url))).serverUrl:`http://127.0.0.1:${guide.address().port}/`;
const bus=await townRealtimeFixture();
const server=spawn('python3',['serve_local.py','--no-browser','--port','0','--guide-server',guideURL],{cwd:fileURLToPath(root)});
const url=await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(Error('Server startup timeout')),10000);server.stdout.on('data',chunk=>{output+=chunk;const match=output.match(/http:\/\/127\.0\.0\.1:\d+\//);if(match){clearTimeout(timer);resolve(match[0]);}});server.once('error',reject);});
const gameURL=live?'https://irons163.github.io/ro-survivors-github-page/':url;
const main=await readFile(new URL('../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js',import.meta.url),'utf8');
const town=JSON.parse(await readFile(new URL('../ro-survivors-frontend-2026-12-02/standalone-town-config.json',import.meta.url),'utf8'));town.room+='-guide-'+crypto.randomUUID().slice(0,8);town.chatRelay.enabled=false;
const hook=`
window.__guideAborted=0;
const guideNativeFetch=window.fetch;
window.fetch=function(resource,options){if(String(resource).endsWith('/ask')&&options?.signal)options.signal.addEventListener('abort',()=>window.__guideAborted++,{once:true});return guideNativeFetch.apply(this,arguments);};
window.__guideTest={lobby:()=>ce,world:()=>W,
  make(){const c={...OI('swordsman'),id:crypto.randomUUID(),name:'問答測試角色',slot:0,job:'swordsman',look:{gender:'m',hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:1,jobLevel:1};io(c);window.__guideCharacter=c.id;window.dispatchEvent(new Event('ro-local-save-imported'));},
  update(){const c=st(window.__guideCharacter);c.level=19;c.jobLevel=12;io(c);},
  near(id){const npc=ce.npcs.find(value=>value.id===id);ce.player.x=npc.x+32;ce.player.y=npc.y+32;ce.movePath=null;},
  freeze(){W.god=true;W.spawn=()=>{};for(const weapon of W.weapons)weapon.timer=99999;},
  end(){if(W.story){W.story.destroy();W.story=null;}W.events.onGameOver(false);}
};`;
const report={liveBackend:live,publishedFrontend:published,candidateFrontend:live&&!published,assetSource:cachedAssets?'verified-local-cache':'network',errors:[],requests:[],answers:[],networkFailures:[]};let browser,releasePending;
try{
  const chrome=process.env.CHROME_PATH??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  browser=await chromium.launch({...(existsSync(chrome)?{executablePath:chrome}:{}),headless:true,args:['--enable-unsafe-swiftshader','--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets']});
  const context=await browser.newContext({viewport:{width:1280,height:900},locale:'zh-TW',serviceWorkers:'block'});await context.grantPermissions(['local-network-access']);
  await context.addInitScript(()=>localStorage.setItem('ro-survivors:settings',JSON.stringify({lang:'zh-TW',muted:true})));
  const page=await context.newPage();page.on('pageerror',error=>report.errors.push(error.message));
  if(cachedAssets){
    const manifest=await context.request.get(new URL('assets/manifest.json',gameURL).href);
    assert.equal(manifest.status(),200);assert.deepEqual(await manifest.body(),await readFile(new URL('../ro-survivors-frontend-2026-12-02/assets/manifest.json',import.meta.url)),'asset cache matches the published manifest');
    await page.route(gameURL+'assets/**',async route=>{const relative=route.request().url().slice(gameURL.length);const response=await route.fetch({url:new URL(relative,url).href});await route.fulfill({response});});
  }
  const publicPath=raw=>{try{const url=new URL(raw);return url.origin+url.pathname;}catch{return 'invalid URL';}};
  page.on('requestfailed',request=>report.networkFailures.push({url:publicPath(request.url()),error:request.failure()?.errorText}));
  page.on('response',response=>{if(response.status()>=400)report.networkFailures.push({url:publicPath(response.url()),status:response.status()});});
  page.on('request',request=>{if(request.url()===guideURL+'ask')report.requests.push(request.postDataJSON());});
  page.on('response',async response=>{if(response.url()===guideURL+'ask'&&response.ok()){try{const answer=await response.json();report.answers.push({status:answer.status,generation:answer.generation,model:answer.model,verified:answer.verified});}catch{}}});
  // Serve the candidate build under the real game origin while using the live
  // HTTPS API. Town remains on the isolated fixture; no live chat is touched.
  if(live&&!published)await page.route(gameURL+'**',async route=>{
    const relative=route.request().url().slice(gameURL.length);
    const response=await route.fetch({url:new URL(relative,url).href});await route.fulfill({response});
  });
  await page.route('**/build/main-B5fPZH1M.js',async route=>{
    if(published){const response=await route.fetch();assert.equal(response.status(),200);assert.equal(await response.text(),main,'public game entry matches this release');}
    await route.fulfill({contentType:'text/javascript',body:main+hook});
  });
  await page.route('**/vendor/supabase-client.js',route=>route.fulfill({contentType:'text/javascript',body:bus.vendorSource}));
  await page.route('**/standalone-town-config.json',route=>route.fulfill({json:town}));
  await page.route(gameURL,async route=>{const response=await route.fetch(published?{}:{url}),headers={...response.headers()};if(headers['content-security-policy'])headers['content-security-policy']=headers['content-security-policy'].replace("connect-src 'self'",`connect-src 'self' ${bus.address}`);await route.fulfill({response,headers});});
  // A slow external font must not gate the game readiness check. Public Pages
  // can keep optional requests open long after the playable DOM is available.
  await page.goto(gameURL,{waitUntil:'domcontentloaded',timeout:60000});await page.waitForFunction(()=>window.__guideTest&&!document.querySelector('#sp-play').disabled,null,{timeout:120000});
  assert.equal(await page.locator('#town-guide-launch').count(),0,'no guide on title screen');
  await page.locator('#sp-play').click();await page.locator('#charselect:not(.hidden)').waitFor();await page.evaluate(()=>window.__guideTest.make());
  assert.equal(await page.locator('#town-guide-launch').count(),0,'no guide at character selection');
  await page.locator('#btn-town').click();await page.locator('#south-gate-town[data-connection="online"]').waitFor({timeout:published?180000:60000});await page.locator('#loading').waitFor({state:'hidden'});
  await page.locator('#town-guide-launch').click();await page.locator('#town-guide-panel').waitFor({state:'visible'});
  const before=await page.evaluate(()=>localStorage.getItem('ro-survivors.characters.v1'));
  async function ask(question){await page.locator('#town-guide-question').fill(question);await page.locator('.guide-send').click();await page.locator('.guide-form[aria-busy]').waitFor({state:'detached'});return page.locator('.guide-librarian > p').last().textContent();}
  const firstLevel=await ask('我的等級是多少？');assert.match(firstLevel,/(?:Lv\s*1|1\s*級|等級.{0,4}1)/);
  assert.equal(await page.evaluate(()=>localStorage.getItem('ro-survivors.characters.v1')),before,'guide is read-only');
  assert.ok(!JSON.stringify(report.requests).includes('問答測試角色'),'player name never sent');
  await page.evaluate(()=>window.__guideTest.update());const updated=await ask('我的等級是多少？');assert.match(updated,/19/);assert.match(updated,/12/,'latest save read on next question');
  assert.match(await ask('精煉有什麼風險？'),/損毀|消失|毀損|破壞/);
  await page.locator('.guide-librarian details').last().locator('summary').click();
  assert.match(await page.locator('.guide-librarian details').last().textContent(),/裝備與精煉/);
  await page.screenshot({path:fileURLToPath(new URL('desktop.png',results)),animations:'disabled'});
  assert.match(await ask('修改精煉程式碼'),/不提供/);
  assert.match(await ask('今天天氣如何？'),/只能回答/);
  await page.locator('#town-guide-question').focus();await page.keyboard.press('Escape');assert.equal(await page.locator('#town-guide-panel').isVisible(),false);assert.equal(await page.locator('#town-guide-launch').evaluate(node=>node===document.activeElement),true);
  await page.setViewportSize({width:390,height:844});await page.locator('#town-guide-launch').click();await page.waitForTimeout(100);
  const bounds=await page.locator('#town-guide-panel').boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=391&&bounds.y>=0&&bounds.y+bounds.height<=844);
  await page.screenshot({path:fileURLToPath(new URL('mobile.png',results)),animations:'disabled'});
  await page.setViewportSize({width:844,height:390});await page.waitForTimeout(100);const landscape=await page.locator('#town-guide-panel').boundingBox();assert.ok(landscape.y>=0&&landscape.y+landscape.height<=391);await page.screenshot({path:fileURLToPath(new URL('landscape.png',results)),animations:'disabled'});
  await page.setViewportSize({width:1280,height:900});
  // Hold a real pending fetch while the player leaves town. Teardown must
  // abort it and must never render a late reply over the battle.
  const gate=new Promise(resolve=>{releasePending=resolve;});
  await page.route(guideURL+'ask',async route=>{await gate;await route.continue().catch(()=>{});});
  const waiting=page.waitForRequest(guideURL+'ask');
  await page.locator('#town-guide-question').fill('AGI 有什麼效果？');await page.locator('.guide-send').click();const pending=await waiting;
  await page.locator('#town-guide-close').click();
  // An actual south-gate special-dungeon launch destroys the town (same
  // lifecycle as solo/party departure), then settlement re-mounts one guide.
  await page.evaluate(()=>window.__guideTest.near('event'));await page.waitForTimeout(150);await page.locator('[data-town-service="event"]').click();await page.locator('#special-dungeons:not(.hidden)').waitFor();await page.locator('#sd-go').click();
  await page.waitForFunction(()=>window.__guideTest.world()?.southGateReturn,null,{timeout:60000});await page.evaluate(()=>window.__guideTest.freeze());
  assert.equal(await page.locator('#town-guide-launch').count(),0,'launcher removed in battle');assert.equal(await page.locator('#town-guide-panel').count(),0,'panel removed in battle');
  await page.waitForFunction(()=>window.__guideAborted>0,null,{timeout:10000});
  releasePending();await page.unroute(guideURL+'ask');report.abortedOnBattle=true;
  await page.screenshot({path:fileURLToPath(new URL('battle.png',results)),animations:'disabled'});
  await page.evaluate(()=>window.__guideTest.end());await page.locator('#gameover:not(.hidden)').waitFor();await page.locator('#btn-restart').click();await page.locator('#south-gate-town[data-connection="online"]').waitFor({timeout:60000});await page.locator('#loading').waitFor({state:'hidden'});
  assert.equal(await page.locator('#town-guide-launch').count(),1);assert.equal(await page.locator('#town-guide-panel').isVisible(),false);
  // Network failure has a recoverable retry, with no public chat fallback.
  await page.route(guideURL+'ask',route=>route.abort());await page.locator('#town-guide-launch').click();assert.match(await ask('AGI 有什麼效果？'),/連不上/);assert.equal(await page.getByRole('button',{name:'重試這個問題'}).count(),1);
  await page.unroute(guideURL+'ask');await page.getByRole('button',{name:'重試這個問題'}).click();await page.locator('.guide-form[aria-busy]').waitFor({state:'detached'});assert.match(await page.locator('.guide-librarian > p').last().textContent(),/0\.67/);
  await page.locator('#town-guide-close').click();await page.locator('#town-exit').click();await page.waitForFunction(()=>!document.querySelector('#south-gate-town'));assert.equal(await page.locator('#town-guide-launch').count(),0);
  if(process.env.RO_GUIDE_EXPECT_AI==='1'){const answered=report.answers.filter(answer=>answer.status==='answered');assert.ok(answered.length>=4);for(const answer of answered){assert.equal(answer.generation,'ai');assert.equal(answer.verified,true);assert.ok(answer.model);}}
  assert.deepEqual(report.errors,[]);report.ok=true;
}catch(error){report.ok=false;report.error=error.stack;console.error(error);for(const context of browser?.contexts()??[])for(const page of context.pages())await page.screenshot({path:fileURLToPath(new URL('failure.png',results))}).catch(()=>{});process.exitCode=1;}
finally{releasePending?.();await browser?.close();server.kill('SIGKILL');await bus.close();if(guide)await new Promise(resolve=>guide.close(resolve));await writeFile(new URL(published?'published-browser-report.json':live?'live-browser-report.json':'report.json',results),JSON.stringify(report,null,2));}
console.log(JSON.stringify({ok:report.ok,error:report.error,requests:report.requests.length,errors:report.errors},null,2));
