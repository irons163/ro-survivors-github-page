import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { createReadStream, existsSync } from "node:fs";
import { readFile, readdir, mkdtemp, mkdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { chromium } from "playwright";
import { stagePages, buildQaPages, QA_REPOSITORY } from "../scripts/stage-qa.mjs";

const repo=fileURLToPath(new URL("../",import.meta.url));
const gameRoot=path.join(repo,"ro-survivors-frontend-2026-12-02");
const temp=await mkdtemp(path.join(tmpdir(),"ro-qa-pages-")),output=path.join(temp,"site");
const bundleRelative="build/main-B5fPZH1M.js";
const original=await readFile(path.join(gameRoot,bundleRelative),"utf8");
const digest=body=>createHash("sha256").update(body).digest("hex");
const hook=`
window.__qaPagesVerify={
 app:Es,world:()=>W,
 ready(){Es.ticker.stop();Gt.hide();},
 make(id){const job='swordsman',c={...OI(job),id,name:'QA boundary',slot:0,job,look:{gender:'m',hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:60,jobLevel:50};io(c);return st(id);},
 character:st,
 makeRoster(){
   ["ninja","crusader","gunslinger","ninja","priest","knight","assassin","wizard"].forEach((job,slot)=>{
     const look={gender:slot%2?"f":"m",hair:slot+1,hairColor:slot%3,cloth:0};
     io({...OI(job),id:"qa-slot-"+slot,name:"Slot "+slot,slot,job,look,record:II(),createdAt:Date.now(),level:30,jobLevel:20});
   });
 },
 appearances:()=>Tn().map(({id,job,look,level,slot})=>({id,job,look,level,slot})),
 async start(id){await Zi(st(id),undefined,{...An,bank:1,pace:3},'prontera');await W.world3d.whenReady();},
 frame(){const w=W,advance=w.advance;let elapsed;w.advance=(value,pace=1)=>{elapsed=value*pace;};try{Es.ticker.update(Es.ticker.lastTime+50);}finally{w.advance=advance;}return elapsed;}
};`;
const mime={".js":"text/javascript",".mjs":"text/javascript",".html":"text/html",".css":"text/css",".json":"application/json",".png":"image/png",".jpg":"image/jpeg",".webp":"image/webp",".svg":"image/svg+xml",".wasm":"application/wasm",".ogg":"audio/ogg",".mp3":"audio/mpeg"};
let browser,server,external;
let holdMotion;
const requests=new Map();
try{
  await stagePages({output,repository:QA_REPOSITORY,branch:"dev",qa:true});
  assert.equal(await readFile(path.join(output,"index.html"),"utf8"),await readFile(path.join(gameRoot,"index.html"),"utf8"));
  assert.equal(digest(await readFile(path.join(output,bundleRelative))),digest(original));
  const produced=await readdir(path.join(output,"qa"));
  const productionGame=await readFile(path.join(output,"qa",produced.find(name=>name.startsWith("game-"))),"utf8");
  assert.match(productionGame,/__RO_QA__/);
  assert.doesNotMatch(productionGame,/__qaPagesVerify/);
  assert.doesNotMatch(productionGame,/\.\/browserAll-[\w-]+\.js/, "QA must not preload bundled renderers separately");
  const prefix="/ro-survivors-github-page/";
  server=createServer(async(req,res)=>{
    try{
      const parsed=new URL(req.url,"http://local");
      let pathname=decodeURIComponent(parsed.pathname);
      if(!pathname.startsWith(prefix)){res.writeHead(404).end();return;}
      requests.set(pathname,(requests.get(pathname)??0)+1);
      if (holdMotion && pathname.startsWith(prefix+"assets/packs/entry-pose-")) await holdMotion;
      if(pathname===prefix+"qa/worker-upgrade.html"){
        res.writeHead(200,{"Content-Type":"text/html"}).end("<!doctype html><title>Legacy QA worker fixture</title>");return;
      }
      if(pathname===prefix+"qa/network-only-sw.js"&&!parsed.searchParams.has("v")){
        res.writeHead(200,{"Content-Type":"text/javascript"}).end("self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));");return;
      }
      if(pathname===prefix+"assets/__qa_limit__"){
        res.writeHead(429,{"Retry-After":"60"}).end("rate limited fixture");return;
      }
      if(pathname.startsWith(prefix+"assets/__qa_probe__")){
        res.writeHead(200,{"Content-Type":"application/json"}).end('{"cached":true}');return;
      }
      const file=path.resolve(output,pathname.slice(prefix.length));
      if(file!==output&&!file.startsWith(output+path.sep)){res.writeHead(403).end();return;}
      const info=await stat(file);
      if(info.isDirectory()){
        if(!pathname.endsWith("/")){res.writeHead(301,{Location:pathname+"/"}).end();return;}
        pathname+="index.html";
      }
      const target=path.resolve(output,pathname.slice(prefix.length));
      const metadata=await stat(target);
      res.writeHead(200,{"Content-Type":mime[path.extname(target)]??"application/octet-stream","Content-Length":metadata.size,"Cache-Control":"no-store"});
      if(req.method==="HEAD")res.end();else createReadStream(target).pipe(res);
    }catch{res.writeHead(404).end();}
  });
  server.listen(0,"127.0.0.1");await once(server,"listening");
  const url=`http://127.0.0.1:${server.address().port}${prefix}`;
  const chrome=process.env.CHROME_PATH??"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  browser=await chromium.launch({...(existsSync(chrome)?{executablePath:chrome}:{}),headless:true,args:["--enable-unsafe-swiftshader"]});
  // Test the real production artifact first, without app inspection hooks. An
  // enabled retry button alone does not prove that the game actually loaded.
  const production=await browser.newContext({viewport:{width:1280,height:900}});
  try{
    const page=await production.newPage();
    const bootErrors=[];
    page.on("pageerror",error=>bootErrors.push(error.message));
    page.on("console",message=>{if(message.type()==="error")bootErrors.push(message.text().slice(0,1200));});
    await page.goto(new URL("qa/worker-upgrade.html",url).href);
    await page.evaluate(async()=>{await navigator.serviceWorker.register("network-only-sw.js",{scope:"./"});});
    await page.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith("/qa/network-only-sw.js"));
    await page.goto(new URL("qa/",url).href,{waitUntil:"domcontentloaded"});
    try{await page.waitForFunction(()=>window.__RO_QA__?.attached&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});}
    catch(error){console.error('Production boot failed',JSON.stringify({requestCount:[...requests.values()].reduce((a,b)=>a+b,0),lastRequests:[...requests].slice(-12),errors:bootErrors,body:(await page.locator('body').innerText()).slice(-1600)}));throw error;}
    assert.ok(await page.evaluate(()=>new URL(navigator.serviceWorker.controller.scriptURL).searchParams.has("v")),"old QA worker must be upgraded before loading assets");
    await page.locator("#sp-play").click();
    await page.locator("#charselect").waitFor({state:"visible",timeout:30000});
    const assets=()=>[...requests].filter(([key])=>key.startsWith(prefix+"assets/")).reduce((sum,[,count])=>sum+count,0);
    const coldAssets=assets();
    const probe=new URL("assets/__qa_probe__cached",url).href;
    await page.evaluate(async target=>{await Promise.all(Array.from({length:20},()=>fetch(target).then(r=>r.json())));},probe);
    assert.equal(requests.get(prefix+"assets/__qa_probe__cached"),1,"duplicate misses must share one network request");
    await page.evaluate(target=>fetch(target),probe);
    assert.equal(requests.get(prefix+"assets/__qa_probe__cached"),1,"cached assets must not hit the server again");
    const plazaImages = ["t0.png","t1.png","t100.png"].map(file=>"assets/maps/prontera_plaza/models/"+file);
    const lengths = await page.evaluate(async list => Promise.all(list.map(async file => {
      const response = await fetch(new URL(file, document.baseURI));
      return (await response.arrayBuffer()).byteLength;
    })), plazaImages);
    for (const [i,file] of plazaImages.entries()) {
      assert.equal(lengths[i], (await stat(path.join(gameRoot,file))).size);
      assert.equal(requests.get(prefix+file) ?? 0, 0, "QA reads small textures from the shared pack");
    }
    assert.ok([...requests.keys()].some(name=>name.startsWith(prefix+"qa/map-prontera_plaza-")));
    const parts = ["body_swordsman_m.json","body_swordsman_m.png","body_swordsman_m.pal.png"];
    const partLengths = await page.evaluate(async files=>Promise.all(files.map(async file=>
      (await (await fetch("assets/parts/"+file)).arrayBuffer()).byteLength)), parts);
    for(const [i,file] of parts.entries()) {
      assert.equal(partLengths[i],(await stat(path.join(gameRoot,"assets/parts",file))).size);
      assert.equal(requests.get(prefix+"assets/parts/"+file) ?? 0,0);
    }
    assert.equal([...requests.keys()].filter(name=>name.startsWith(prefix+"qa/asset-pack-parts-")).length,1);
    const beforeReload=assets();
    await page.reload({waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>window.__RO_QA__?.attached&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
    await page.locator("#sp-play").click();await page.locator("#charselect").waitFor({state:"visible"});
    const repeatAssets=assets()-beforeReload;
    assert.ok(repeatAssets<=Math.max(6,coldAssets*.2),`warm reload fetched ${repeatAssets} assets after ${coldAssets} on cold load`);
    await page.evaluate(()=>localStorage.setItem("rate-limit-save-probe","preserve"));
    assert.equal(await page.evaluate(async target=>(await fetch(target)).status,new URL("assets/__qa_limit__",url).href),429);
    await page.locator("#qa-network").waitFor({state:"visible"});
    assert.match(await page.locator("#qa-network").innerText(),/限流/);
    assert.equal(await page.locator("#qa-retry").isDisabled(),true);
    await page.locator("#ro-qa-panel summary").click();await page.waitForTimeout(1100);
    assert.equal(await page.locator("#qa-retry").isVisible(),false,"countdown must not keep reopening a collapsed panel");
    await page.locator("#ro-qa-panel summary").click();
    const beforeCooldown=[...requests.values()].reduce((a,b)=>a+b,0);
    const statuses=await page.evaluate(async base=>Promise.all(Array.from({length:12},(_,i)=>fetch(new URL(`assets/__qa_probe__blocked-${i}`,base)).then(r=>r.status))),url);
    assert.ok(statuses.every(status=>status===429));
    assert.equal([...requests.values()].reduce((a,b)=>a+b,0),beforeCooldown,"cooldown must stop queued network requests");
    assert.equal(await page.evaluate(async target=>(await fetch(target)).status,probe),200,"cached assets remain available during cooldown");
    assert.equal(await page.evaluate(()=>localStorage.getItem("rate-limit-save-probe")),"preserve");
    await mkdir(path.join(repo,"test-results"),{recursive:true});
    await page.screenshot({path:path.join(repo,"test-results/qa-pages-rate-limit.png")});
    const beforeLimitedReload=assets();
    await page.reload({waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>window.__RO_QA_RATE_UNTIL__>Date.now());
    await page.locator("#qa-network").waitFor({state:"visible"});
    assert.equal(await page.evaluate(()=>localStorage.getItem("rate-limit-save-probe")),"preserve");
    assert.equal(assets(),beforeLimitedReload,"manual refresh during cooldown must not start another asset burst");
    console.log(`Production QA: character selection works; cold assets=${coldAssets}, reload assets=${repeatAssets}; duplicate cache miss=1 request; cooldown adds no network requests.`);
  }finally{await production.close();}
  // Inspection seams are added only after the production artifact passed its
  // real UI and request-volume checks, in a new isolated browser context.
  await buildQaPages({gameRoot,output:path.join(output,"qa"),repository:QA_REPOSITORY,testHook:hook});
  // Reproduce a returning player with eight occupied slots on the real QA worker.
  // Hold selected-character motion until every slot has painted actual pixels.
  const returning = await browser.newContext({viewport:{width:1600,height:950},locale:"zh-TW"});
  let releaseMotion;
  holdMotion = new Promise(resolve => { releaseMotion=resolve; });
  try {
    await returning.route(/^https?:\/\/(?!127\.0\.0\.1(?::|\/))/,route=>route.abort("blockedbyclient"));
    const page=await returning.newPage(), failures=[];
    page.on("pageerror",error=>failures.push(error.message));
    const ready=()=>page.waitForFunction(()=>window.__qaPagesVerify&&!document.querySelector("#sp-play").disabled,null,{timeout:90000});
    const count = pattern => [...requests].reduce((n,[path,total])=>n+(pattern.test(path)?total:0),0);
    const fullParts=/\/assets\/parts\/|\/qa\/asset-pack-parts-/;
    const originalParts=count(fullParts);
    await page.goto(new URL("qa/",url).href,{waitUntil:"domcontentloaded"});
    await ready();
    assert.equal(count(/\/entry-roster-/),0);
    const saved=await page.evaluate(()=>{
      window.__qaPagesVerify.makeRoster();
      return window.__qaPagesVerify.appearances();
    });
    assert.equal(saved.length,8);
    await page.reload({waitUntil:"domcontentloaded"});
    await ready();
    await page.locator("#sp-play").click();
    await page.waitForFunction(()=>{
      const slots=[...document.querySelectorAll("#slots canvas")];
      return slots.length===8 && slots.every(c=>c.dataset.pose==="idle" &&
        c.getContext("2d").getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3 && v>0));
    },null,{timeout:20000});
    assert.equal(count(/\/entry-roster-/),1);
    await page.locator("#slots .slot").nth(1).click();
    releaseMotion();
    await page.waitForFunction(()=>["ready","walk"].includes(document.querySelector('#slots [data-i="1"] canvas')?.dataset.pose));
    assert.equal(await page.locator('#slots canvas[data-pose="idle"]').count(),7);
    assert.deepEqual(await page.evaluate(()=>window.__qaPagesVerify.appearances()),saved);
    assert.equal(count(fullParts),originalParts,"character selection fetched a full combat part");
    assert.deepEqual(failures,[]);
    console.log("QA selection: eight occupied slots visible before motion, selection changed safely, no full character parts.");
  } finally { releaseMotion(); holdMotion=null; await returning.close(); }
  const context=await browser.newContext({viewport:{width:1280,height:900}});
  // No live backend calls are needed to test either entry.
  await context.route(/^https?:\/\/(?!127\.0\.0\.1(?::|\/))/,route=>route.abort("blockedbyclient"));
  const normal=await context.newPage();
  await normal.route(new URL(bundleRelative,url).href,route=>route.fulfill({contentType:"text/javascript",body:original+hook}));
  await normal.goto(url,{waitUntil:"domcontentloaded"});
  await normal.waitForFunction(()=>window.__qaPagesVerify&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
  await normal.evaluate(()=>{
    const t=window.__qaPagesVerify;t.ready();t.make("normal-qa-boundary-character");
    localStorage.setItem("qa-boundary-marker","normal");
    sessionStorage.setItem("qa-boundary-session","normal");
  });
  // Progress lives in IndexedDB. Read what reached the disk, not the in-memory copy.
  const readNormalSaves=()=>normal.evaluate(()=>new Promise((resolve,reject)=>{
    const open=indexedDB.open("ro-survivors.progress.v1");
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result,store=db.transaction("progress").objectStore("progress"),keys=store.getAllKeys(),values=store.getAll();
      values.onsuccess=()=>{db.close();resolve(Object.fromEntries(keys.result.map((key,i)=>[key,values.result[i]])
        .filter(([,value])=>String(value).includes("normal-qa-boundary-character"))));};
      values.onerror=()=>reject(values.error);
    };
  }));
  let normalSaves={};
  for(let i=0;i<50&&!Object.keys(normalSaves).length;i++){normalSaves=await readNormalSaves();await normal.waitForTimeout(100);}
  assert.ok(Object.keys(normalSaves).length);
  await normal.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith("/sw.js"),undefined,{timeout:60000});
  await normal.evaluate(async()=>{const cache=await caches.open("ro-normal-qa-preserve");await cache.put("qa-boundary-sentinel",new Response("normal cache"));});

  const qa=await context.newPage(),errors=[];
  qa.on("pageerror",error=>errors.push(error.message));
  qa.on("console",message=>{if(message.type()==="error")console.error("QA console:",message.text().slice(0,900));});
  await qa.goto(new URL("qa/",url).href,{waitUntil:"domcontentloaded"});
  try{
    await qa.waitForFunction(()=>window.__RO_QA__?.attached&&window.__qaPagesVerify?.app?.ticker&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
  }catch(error){console.error("QA boot:",await qa.locator("body").innerText(),errors);throw error;}
  assert.equal(await qa.locator("#qa-lock-hp").isChecked(),false);
  assert.equal(await qa.locator("#qa-speed").isChecked(),false);
  await mkdir(path.join(repo,"test-results"),{recursive:true});
  await qa.screenshot({path:path.join(repo,"test-results/qa-pages-entry-desktop.png")});
  await qa.setViewportSize({width:390,height:844});await qa.waitForTimeout(400);
  await qa.screenshot({path:path.join(repo,"test-results/qa-pages-entry-mobile.png")});
  await qa.setViewportSize({width:1280,height:900});
  assert.equal(await qa.evaluate(()=>new URL(navigator.serviceWorker.controller.scriptURL).pathname.endsWith("/qa/network-only-sw.js")),true);
  assert.equal(await normal.evaluate(()=>new URL(navigator.serviceWorker.controller.scriptURL).pathname.endsWith("/qa/network-only-sw.js")),false);
  // Use the deployed workers and real module. A corrupt QA hit must not make
  // the first offline battle miss the normal worker's verified copy.
  const wasmURL = new URL("build/collision.wasm", url).href;
  const validWasm = async target => WebAssembly.validate(await (await fetch(target)).arrayBuffer());
  assert.ok(await normal.evaluate(validWasm, wasmURL));
  const { shell, qaShell } = await qa.evaluate(async target => {
    const shell = (await caches.keys()).find(name => name.startsWith("ro-shell-"));
    const scope = (await navigator.serviceWorker.ready).scope;
    const name = "qa-pages:" + scope + ":" + shell;
    if (!shell || !(await caches.has(name))) throw Error("Missing versioned shell caches");
    await (await caches.open(name)).put(target, new Response("truncated"));
    return { shell, qaShell: name };
  }, wasmURL);
  const wasmRequests = requests.get(prefix + "build/collision.wasm");
  await context.setOffline(true);
  try {
    assert.ok(await qa.evaluate(validWasm, wasmURL));
    assert.equal(await qa.evaluate(async ([target, cacheName]) =>
      !!await caches.match(target, { cacheName }), [wasmURL, qaShell]), false);
    const normalBytes = await normal.evaluate(async ([target, cacheName]) => {
      const hit = await caches.match(target, { cacheName, ignoreVary: true });
      return hit && Array.from(new Uint8Array(await hit.arrayBuffer()));
    }, [wasmURL, shell]);
    assert.deepEqual(Buffer.from(normalBytes), await readFile(path.join(gameRoot, "build/collision.wasm")));
    assert.ok(await normal.evaluate(async target =>
      WebAssembly.validate(await (await fetch(target, { cache: "reload" })).arrayBuffer()), wasmURL));
    assert.equal(requests.get(prefix + "build/collision.wasm"), wasmRequests);
  } finally {
    await context.setOffline(false);
  }
  assert.equal(await qa.evaluate(()=>localStorage.getItem("qa-boundary-marker")),null);
  assert.equal(await qa.evaluate(()=>sessionStorage.getItem("qa-boundary-session")),null);
  assert.equal(await qa.evaluate(()=>window.__qaPagesVerify.character("normal-qa-boundary-character")),undefined);
  assert.equal(requests.get(prefix+"assets/maps/prt_fild08/map.json") ?? 0, 0);
  const history = (page, content) => page.evaluate(async value => {
    const {saveHistory} = await import(new URL("save-history.js", document.baseURI).href);
    return (await saveHistory(value && {content:value,reason:"manual",savedAt:new Date().toISOString()})).map(row=>row.content);
  }, content);
  assert.deepEqual(await history(normal, "normal-copy"), ["normal-copy"]);
  assert.deepEqual(await history(qa, "qa-copy"), ["qa-copy"]);
  await qa.evaluate(async()=>{
    const t=window.__qaPagesVerify;t.ready();t.make("pages-qa-character");
    localStorage.setItem("qa-boundary-marker","qa");
    sessionStorage.setItem("qa-boundary-session","qa");
    await t.start("pages-qa-character");
  });
  assert.ok(requests.get(prefix+"assets/maps/prt_fild08/map.json") > 0);
  assert.equal(requests.get(prefix+"qa/assets/maps/prt_fild08/map.json") ?? 0, 0);
  assert.ok([...requests.keys()].some(file=>file.startsWith(prefix+"assets/packs/entry-prt_fild08-")));
  await qa.locator("#qa-lock-hp").check();await qa.locator("#qa-speed").check();
  const locked=await qa.evaluate(()=>{const t=window.__qaPagesVerify,w=t.world(),before=w.hp;w.hurtPlayer(10,undefined,true);return {lost:before-w.hp,elapsed:t.frame()};});
  assert.equal(locked.lost,0);assert.ok(Math.abs(locked.elapsed-.25)<1e-8);
  await qa.locator("#qa-lock-hp").uncheck();await qa.locator("#qa-speed").uncheck();
  const native=await qa.evaluate(()=>{const t=window.__qaPagesVerify,w=t.world(),before=w.hp;w.hurtPlayer(10,undefined,true);return {lost:before-w.hp,elapsed:t.frame()};});
  assert.equal(native.lost,10);assert.ok(Math.abs(native.elapsed-.15)<1e-8);
  assert.equal(await normal.evaluate(()=>localStorage.getItem("qa-boundary-marker")),"normal");
  assert.equal(await normal.evaluate(()=>sessionStorage.getItem("qa-boundary-session")),"normal");
  assert.deepEqual(await readNormalSaves(),normalSaves);
  assert.equal(await normal.evaluate(async()=>await (await (await caches.open("ro-normal-qa-preserve")).match("qa-boundary-sentinel")).text()),"normal cache");
  assert.equal(await normal.evaluate(()=>typeof window.__RO_QA__),"undefined");

  // CSP blocks an actual second origin, without probing the real backend.
  let hits=0;
  external=createServer((_req,res)=>{hits++;res.end("external");});external.listen(0,"127.0.0.1");await once(external,"listening");
  const externalUrl=`http://127.0.0.1:${external.address().port}/`;
  assert.equal(await qa.evaluate(async target=>{try{await fetch(target);return "allowed";}catch{return "blocked";}},externalUrl),"blocked");
  assert.equal(hits,0);

  // Let the real render loop upload textures before visual verification. The
  // deterministic timing assertions above intentionally stopped that loop.
  await qa.locator("#qa-lock-hp").check();
  await qa.locator("#qa-speed").check();
  await qa.evaluate(()=>window.__qaPagesVerify.app.ticker.start());
  await qa.setViewportSize({width:390,height:844});
  await qa.waitForTimeout(600);
  assert.equal(await qa.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await qa.evaluate(()=>{
    const host=document.querySelector("#ro-qa-panel"),panel=host.getBoundingClientRect();
    return ["skillbar","runitems"].every(id=>{
      const control=document.getElementById(id),rect=control.getBoundingClientRect();
      const clear=panel.bottom<=rect.top||panel.top>=rect.bottom||panel.right<=rect.left||panel.left>=rect.right;
      const target=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
      return clear&&target!==host;
    });
  }),true,"expanded mobile QA panel must not cover or intercept game controls");
  await qa.locator("#ro-qa-panel summary").click();
  assert.equal(await qa.locator("#qa-lock-hp").isVisible(),false);
  await qa.locator("#ro-qa-panel summary").click();
  assert.equal(await qa.locator("#qa-lock-hp").isVisible(),true);
  await mkdir(path.join(repo,"test-results"),{recursive:true});
  await qa.screenshot({path:path.join(repo,"test-results/qa-pages-mobile.png")});
  await qa.setViewportSize({width:1280,height:900});
  await qa.waitForTimeout(600);
  await qa.screenshot({path:path.join(repo,"test-results/qa-pages-desktop.png")});
  await qa.waitForFunction(()=>window.__qaPagesVerify.world().enemies.some(row=>!row.dead&&!row.removed),undefined,{timeout:60000});
  const dealt=()=>qa.evaluate(()=>{const w=window.__qaPagesVerify.world(),enemy=w.enemies.find(row=>!row.dead&&!row.removed);enemy.hp=1e9;w.damageEnemy(enemy,1000,{final:true});return 1e9-enemy.hp;});
  const plain=await dealt();
  await qa.locator("#qa-power").selectOption("50");
  assert.ok(await dealt()>plain*30,"the damage multiplier reaches enemies");
  await qa.locator("#qa-power").selectOption("1");
  await qa.reload({waitUntil:"domcontentloaded"});
  await qa.waitForFunction(()=>window.__RO_QA__?.attached&&window.__qaPagesVerify,undefined,{timeout:120000});
  assert.equal(await qa.evaluate(()=>localStorage.getItem("qa-boundary-marker")),"qa");
  assert.ok(await qa.evaluate(()=>window.__qaPagesVerify.character("pages-qa-character")));
  assert.equal(await qa.locator("#qa-speed").isChecked(),false);
  // One click makes a geared, max-level character for trying the hard content.
  await qa.locator("#qa-job").selectOption("knight");
  await qa.evaluate(()=>{window.__qaBeforeReload=true;});
  await qa.locator("#qa-character").click();
  await qa.waitForFunction(()=>!window.__qaBeforeReload&&window.__RO_QA__?.attached&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
  await qa.locator("#sp-play").click();
  try{await qa.locator("#charselect").filter({hasText:/QA\d/}).waitFor({timeout:60000});}
  catch(error){console.error("Character select did not open",await qa.evaluate(()=>JSON.stringify({
    text:document.body.innerText.slice(0,900),shown:[...document.querySelectorAll("body > div")].filter(node=>node.offsetParent!==null||getComputedStyle(node).position==="fixed"&&!node.classList.contains("hidden")).map(node=>node.id+"."+node.className),
    made:window.__RO_QA__.characters().map(row=>[row.id,row.slot,row.job,row.advancedJob]),play:document.querySelector("#sp-play")?.outerHTML})),errors);throw error;}
  await qa.screenshot({path:path.join(repo,"test-results/qa-pages-character.png")});
  const made=await qa.evaluate(()=>window.__RO_QA__.characters().find(row=>row.id.startsWith("qa-")));
  assert.equal(made.level,99);
  assert.equal(made.advancedJob,"lord_knight");
  assert.ok(made.talents["advanced_spiral.mastery"]>0,"Spiral Pierce is learned: "+JSON.stringify(made.talents));
  assert.ok(Object.keys(made.equipped).length>=5,"test character wears gear: "+JSON.stringify(made.equipped));
  assert.ok(Object.keys(made.talents).length>0,"test character has talents");
  const worn=await qa.evaluate(()=>window.__RO_QA__.gear());
  const wearing=worn.filter(item=>Object.values(made.equipped).includes(item.uid));
  assert.ok(wearing.every(item=>item.refine===10&&item.quality===5)&&wearing.some(item=>item.cards.some(Boolean)),"gear is relic, refined and carded: "+JSON.stringify(wearing));
  const inserted=wearing.flatMap(item=>item.monsters);
  assert.ok(wearing.every(item=>item.cards.every(Boolean)),"every socket has a card: "+JSON.stringify(wearing.map(item=>item.cards)));
  assert.equal(new Set(inserted).size,inserted.length,"no card is worn twice: "+inserted);
  console.log("GEAR",JSON.stringify(wearing.map(item=>[item.name,item.cardNames,item.jewels??[]])));
  await qa.reload({waitUntil:"domcontentloaded"});
  await qa.waitForFunction(()=>window.__RO_QA__?.attached,undefined,{timeout:120000});
  qa.once("dialog",dialog=>dialog.accept());
  await qa.evaluate(()=>{window.__qaBeforeReset=true;});
  await qa.locator("#qa-reset").click();
  await qa.waitForFunction(()=>!window.__qaBeforeReset&&window.__RO_QA__?.attached&&window.__qaPagesVerify&&localStorage.getItem("qa-boundary-marker")===null,undefined,{timeout:120000});
  assert.equal(await qa.evaluate(()=>window.__qaPagesVerify.character("pages-qa-character")),undefined);
  assert.deepEqual(await history(qa), []);
  assert.deepEqual(await history(normal), ["normal-copy"]);
  assert.equal(await normal.evaluate(()=>localStorage.getItem("qa-boundary-marker")),"normal");
  assert.deepEqual(await readNormalSaves(),normalSaves);
  assert.equal(await qa.locator("#qa-normal").getAttribute("href"),url);
  await qa.locator("#qa-normal").click();
  await qa.waitForURL(url);
  assert.equal(await qa.evaluate(()=>typeof window.__RO_QA__),"undefined");
  assert.equal(digest(await readFile(path.join(gameRoot,bundleRelative))),digest(original));
  assert.deepEqual(errors,[]);
  await context.close();
  console.log("Pages QA passed: production staging, real HP/speed toggles, separate persistent saves and reset, preserved normal worker/cache/character, scoped QA worker, blocked external connections, mobile/desktop, unchanged normal source.");
}finally{
  await browser?.close();
  if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  if(external){external.closeAllConnections();await new Promise(resolve=>external.close(resolve));}
  await rm(temp,{recursive:true,force:true});
}
