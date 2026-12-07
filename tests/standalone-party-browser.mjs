import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {existsSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
import {createPartyServer} from "../server/party-server.mjs";

const root=new URL("../",import.meta.url),results=new URL("../test-results/party/",import.meta.url);
await mkdir(results,{recursive:true});
const battle=createPartyServer(),battleURL=await battle.listen();
const server=spawn("python3",["serve_local.py","--no-browser","--port","0","--party-server",battleURL],{cwd:fileURLToPath(root)});
const url=await new Promise((resolve,reject)=>{
  let output="";const timer=setTimeout(()=>reject(Error("Local game did not start")),10000);
  server.stdout.on("data",data=>{output+=data;const match=output.match(/http:\/\/127\.0\.0\.1:\d+\//);if(match){clearTimeout(timer);resolve(match[0]);}});server.once("error",reject);
});
const [main,clientSource]=await Promise.all([
  readFile(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8"),
  readFile(new URL("../ro-survivors-frontend-2026-12-02/standalone-party-client.js",import.meta.url),"utf8"),
]);
const town=JSON.parse(await readFile(new URL("../ro-survivors-frontend-2026-12-02/standalone-town-config.json",import.meta.url),"utf8"));town.room+="-party-test-"+crypto.randomUUID().slice(0,8);
const liveTown=process.argv.includes("--live-town");
const townFixture=`export async function createTownNetwork(options){
 let closed=false;
 queueMicrotask(()=>{options.onStatus('online');options.onCount(1);});
 return {get online(){return !closed;},sendMotion:async()=>true,sendLook:async()=>true,
  peer:()=>undefined,sendWhisper:async()=>({ok:false,reason:'missing'}),
  sendChat:async(text,channel)=>({ok:true,text,channel,messageId:crypto.randomUUID()}),sendEmote:async()=>true,resync(){},async close(){closed=true;}};
}`;
const hook=`
window.__partyTest={
 lobby:()=>ce,world:()=>W,launch:()=>standalonePartyLaunch,jobs:()=>[...Wt,...za].map(job=>job.id),mvpDuration:()=>tb,
 character:()=>st(window.__partyCharacter),
 make(name,job){const c={...OI(job),id:crypto.randomUUID(),name,slot:0,job,look:{gender:'m',hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:1,jobLevel:1};io(c);window.__partyCharacter=c.id;window.dispatchEvent(new Event('ro-local-save-imported'));},
 auto(){W.autoPick=true;W.autoChest=true;},
 choose(){const choice=W.hand?.level?.[0];if(choice){rf();W.choose(choice);}},
 end(win){W.events.onGameOver(win);}
};`;
const report={liveTown,errors:[],packetKinds:{},battleDestinations:[]};let browser;
async function person(name,job,mobile=false){
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,serviceWorkers:"block"});
  const page=await context.newPage();
  page.on("pageerror",error=>{report.errors.push(error.message);console.error(name,error.stack);});
  page.on("websocket",socket=>socket.on("framesent",frame=>{try{const packet=JSON.parse(frame.payload);if(packet.t==="run"){report.packetKinds[packet.d.k]=(report.packetKinds[packet.d.k]??0)+1;if(!report.battleDestinations.includes(socket.url()))report.battleDestinations.push(socket.url());}}catch{}}));
  await page.addInitScript(()=>{window.__partyErrors=[];});
  await page.route("**/build/main-B5fPZH1M.js",r=>r.fulfill({contentType:"text/javascript",body:main+hook}));
  await page.route("**/standalone-party-client.js",r=>r.fulfill({contentType:"text/javascript",body:clientSource.replace('case "error": onError(message.error);break;','case "error": window.__partyErrors.push(message.error);onError(message.error);break;')}));
  await page.route("**/standalone-town-config.json",r=>r.fulfill({json:town}));
  if(!liveTown)await page.route("**/standalone-town-network.js",r=>r.fulfill({contentType:"text/javascript",body:townFixture}));
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.__partyTest&&!document.querySelector("#sp-play").disabled,null,{timeout:120000});
  await page.locator("#sp-play").click();await page.locator("#charselect:not(.hidden)").waitFor();
  await page.evaluate(({name,job})=>window.__partyTest.make(name,job),{name,job});await page.locator("#btn-town").click();
  await page.locator('#south-gate-town[data-connection="online"]').waitFor({timeout:120000});
  await page.locator("#loading").waitFor({state:"hidden",timeout:120000});await page.locator("#town-party").waitFor();
  console.log(`${name}: town ready`);return{page,context,name};
}
async function openPartyUI(person){await person.page.locator("#town-party").click();await person.page.locator(".standalone-party").waitFor();}
async function hostOf(people){for(const person of people)if(await person.page.evaluate(()=>window.__partyTest.world().coop.isHost))return person;throw Error("No active host");}
try{
  const chrome=process.env.CHROME_PATH??"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  browser=await chromium.launch({...(existsSync(chrome)?{executablePath:chrome}:{}),headless:true,args:["--enable-unsafe-swiftshader","--disable-background-timer-throttling","--disable-renderer-backgrounding","--disable-backgrounding-occluded-windows"]});
  const a=await person("三人測試甲","swordsman"),b=await person("三人測試乙","mage"),c=await person("三人測試丙","acolyte",true),people=[a,b,c];
  report.jobCatalog=await a.page.evaluate(()=>window.__partyTest.jobs());
  await openPartyUI(a);await a.page.locator('[data-party-action="create"]').click();await a.page.locator("#party-current-code").waitFor();
  const code=await a.page.locator("#party-current-code").inputValue();report.roomCode=code;
  await a.page.screenshot({path:fileURLToPath(new URL("party-room-empty.png",results)),animations:"disabled"});
  await a.page.locator('[data-party-action="close"]').click();
  for(const person of [b,c]){
    await openPartyUI(person);
    if(person===b){
      await person.page.locator("#party-room-code").fill(code==="ZZZZZZ"?"YYYYYY":"ZZZZZZ");await person.page.locator('[data-party-action="join"]').click();
      await person.page.getByRole("alert").waitFor();await person.page.screenshot({path:fileURLToPath(new URL("party-room-error.png",results)),animations:"disabled"});
    }
    await person.page.locator("#party-room-code").fill(code);await person.page.locator('[data-party-action="join"]').click();await person.page.locator("#party-current-code").waitFor();
  }
  report.invalidRoomRecovery=true;
  const fourth=await fetch(battleURL+`/rooms/${code}/join`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({profile:{name:"第四人",look:{job:"archer",gender:"m",equip:{}}}})});
  assert.equal(fourth.status,409);assert.equal((await fourth.json()).error,"full");report.fourthRejected=true;
  await c.page.screenshot({path:fileURLToPath(new URL("party-room-mobile.png",results)),animations:"disabled"});
  await openPartyUI(a);await a.page.screenshot({path:fileURLToPath(new URL("party-room-desktop.png",results)),animations:"disabled"});
  for(const person of people){if(!await person.page.locator('[data-party-action="ready"]').isVisible())await openPartyUI(person);await person.page.locator('[data-party-action="ready"]').click();}
  await a.page.waitForFunction(()=>!document.querySelector('[data-party-action="start"]').disabled);
  await a.page.locator('[data-party-action="start"]').click();
  for(const person of people){await person.page.waitForFunction(()=>window.__partyTest.world()?.coop,null,{timeout:60000});await person.page.evaluate(()=>window.__partyTest.auto());}
  for(const person of people)await person.page.waitForFunction(()=>{const w=window.__partyTest.world();return w?.coop?.started&&w.coop.mates.size===2&&[...w.coop.mates.values()].every(m=>m.avatar.player);},null,{timeout:60000});
  report.threePlayersInCombat=true;console.log("Three real game clients entered the shared battle");
  await a.page.evaluate(()=>window.__partyTest.world().coop.link.say("三人隊伍聊天驗證"));
  for(const person of people)await person.page.getByText("三人隊伍聊天驗證",{exact:true}).first().waitFor();
  report.partyChatUsesBattleService=true;
  for(const person of people)await person.page.evaluate(()=>{const w=window.__partyTest.world();w.spawn=()=>{};for(const weapon of w.weapons)weapon.timer=99999;});
  let host=await hostOf(people);
  const bossId=await host.page.evaluate(()=>{const w=window.__partyTest.world(),id=w.script.bosses.at(-1).id;w.mvpUntil=w.time+window.__partyTest.mvpDuration();w.spawnBoss(id,w.player.x+320,w.player.y+160);return id;});
  await host.page.waitForFunction(id=>window.__partyTest.world().enemies.some(e=>e.def.id===id&&e.nid),bossId);
  const boss=await host.page.evaluate(id=>{const e=window.__partyTest.world().enemies.find(e=>e.def.id===id&&!e.dead);return{nid:e.nid,hp:e.hp};},bossId);
  for(const person of people)await person.page.waitForFunction(nid=>window.__partyTest.world().enemies.some(e=>e.nid===nid),boss.nid);
  const hitter=people.find(person=>person!==host);
  await hitter.page.evaluate(nid=>{const w=window.__partyTest.world();w.damageEnemy(w.enemies.find(e=>e.nid===nid),10,{final:true,part:"party regression",bossTaken:true});},boss.nid);
  for(const person of people)await person.page.waitForFunction(({nid,hp})=>window.__partyTest.world().enemies.some(e=>e.nid===nid&&e.hp<hp),boss);
  report.sharedMonstersAndReplicaDamage=true;
  const moverId=await a.page.evaluate(()=>window.__partyTest.world().coop.me),before=await a.page.evaluate(()=>window.__partyTest.world().player.x);
  await a.page.keyboard.down("ArrowRight");await a.page.waitForTimeout(350);await a.page.keyboard.up("ArrowRight");
  const pose=await a.page.evaluate(()=>({x:window.__partyTest.world().player.x,y:window.__partyTest.world().player.y}));assert.ok(Math.abs(pose.x-before)>20);
  for(const person of [b,c])await person.page.waitForFunction(({id,pose})=>{const mate=window.__partyTest.world().coop.mates.get(id);return mate&&Math.hypot(mate.avatar.x-pose.x,mate.avatar.y-pose.y)<8;},{id:moverId,pose});
  report.sharedMovement=true;
  report.mobileBattleGeometry=await c.page.evaluate(()=>{
    const rect=id=>{const r=document.getElementById(id).getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom};};
    const input=document.querySelector("#run-chat input"),style=getComputedStyle(input);
    return{chat:rect("run-chat"),skills:rect("skillbar"),inputHeight:input.getBoundingClientRect().height,focusRule:[...document.styleSheets].filter(s=>s.href?.endsWith("standalone-party.css")).some(s=>[...s.cssRules].some(r=>r.selectorText?.includes(":focus-visible")))};
  });
  assert.ok(report.mobileBattleGeometry.chat.bottom<=report.mobileBattleGeometry.skills.y,"chat must clear the skill bar");
  assert.ok(report.mobileBattleGeometry.inputHeight>=42);
  assert.equal(report.mobileBattleGeometry.focusRule,true);
  await a.page.screenshot({path:fileURLToPath(new URL("party-combat-desktop.png",results)),animations:"disabled"});
  await c.page.screenshot({path:fileURLToPath(new URL("party-combat-mobile.png",results)),animations:"disabled"});
  // Remove fixture threats through the real host kill path before testing rescue.
  host=await hostOf(people);await host.page.evaluate(()=>{const w=window.__partyTest.world();for(const e of [...w.enemies])if(!e.dead){e.hp=0;w.killEnemy(e);}for(const p of w.pickups)p.dead=true;});
  for(const person of people)await person.page.evaluate(()=>{window.__partyTest.world().autoPick=false;});
  await host.page.evaluate(()=>{const w=window.__partyTest.world();w.gainExp((w.expNext-w.exp+0.1)/w.coop.expMult(w.stats.expMult));});
  for(const person of people)await person.page.waitForFunction(()=>window.__partyTest.world().state==="levelup");
  for(const person of people){await person.page.evaluate(()=>window.__partyTest.choose());await person.page.waitForTimeout(100);}
  for(const person of people)await person.page.waitForFunction(()=>window.__partyTest.world().state==="playing");
  report.coordinatedLevelChoices=true;
  await c.page.evaluate(()=>{const w=window.__partyTest.world();w.hurtPlayer(w.stats.maxHp*10,undefined,true);});
  await c.page.waitForFunction(()=>window.__partyTest.world().player.dead);
  const down=await c.page.evaluate(()=>({x:window.__partyTest.world().player.x,y:window.__partyTest.world().player.y}));
  for(const person of [a,b])await person.page.evaluate(pos=>{const w=window.__partyTest.world();w.player.x=pos.x;w.player.y=pos.y;},down);
  await c.page.waitForFunction(()=>{const w=window.__partyTest.world();return !w.player.dead&&w.hp>0;},null,{timeout:12000});report.revive=true;
  host=await hostOf(people);const previousHost=host,others=people.filter(person=>person!==host);
  await previousHost.context.setOffline(true);
  await previousHost.page.waitForFunction(()=>window.__partyTest.world().state==="partywait");
  await others[0].page.waitForFunction(()=>window.__partyTest.world().coop.isHost,null,{timeout:15000});
  await previousHost.context.setOffline(false);
  await previousHost.page.waitForFunction(()=>{const w=window.__partyTest.world();return w.standaloneParty.client.online&&w.coop.mates.size===2&&!w.coop.isHost&&w.state==="playing";},null,{timeout:20000});
  report.hostHandoffAndReconnect=true;console.log("Host handoff and original-slot reconnect passed");
  host=await hostOf(people);
  const inventories=await Promise.all(people.map(person=>person.page.evaluate(()=>window.__partyTest.character().inventory.length)));
  const roll=await host.page.evaluate(()=>{const coop=window.__partyTest.world().coop,id=coop.nextRoll;coop.lootRoll("loot",1101,0);return id;});
  for(const person of people)await person.page.waitForFunction(id=>window.__partyTest.world().coop.rollItems.has(id),roll);
  for(const person of people)await person.page.evaluate(({id,choice})=>window.__partyTest.world().coop.pickRoll(id,choice),{id:roll,choice:person===a?"need":"pass"});
  await a.page.waitForFunction(()=>window.__partyTest.world().runLoot.some(item=>item.id===1101));
  for(const person of people){
    await person.page.waitForFunction(id=>!window.__partyTest.world().coop.rollItems.has(id),roll);
    const collect=person.page.locator("#drop-reveal:not(.hidden) .dr-get");
    if(await collect.isVisible())await collect.click();
    await person.page.waitForFunction(()=>{const w=window.__partyTest.world();return !w.coop.choosing.size&&!w.coop.viewing.size&&["playing","partywait"].includes(w.state);});
  }
  for(const person of people)await person.page.waitForFunction(()=>window.__partyTest.world().state==="playing");
  report.lootAssignedToSingleWinner=true;
  await host.page.evaluate(()=>window.__partyTest.end(true));
  for(const person of people)await person.page.locator("#gameover:not(.hidden)").waitFor();
  for(const person of people)await person.page.evaluate(()=>{const w=window.__partyTest.world();w.coop.onData(w.coop.host,{k:"over",win:true});});
  for(const [index,person]of people.entries()){
    const saved=await person.page.evaluate(()=>window.__partyTest.character());
    assert.equal(saved.record.runs,1,"settlement is applied once");assert.equal(saved.inventory.length,inventories[index]+(person===a?1:0));
    assert.deepEqual(await person.page.evaluate(()=>window.__partyErrors),[]);
  }
  report.localSettlementOnce=true;
  for(const person of people){await person.page.locator("#btn-restart").click();await person.page.locator('#south-gate-town[data-connection="online"]').waitFor({timeout:60000});}
  report.returnToTown=true;
  assert.deepEqual(report.battleDestinations,[battleURL.replace(/^http/,"ws")+"/socket"]);
  assert.deepEqual(report.errors,[]);report.ok=true;
}catch(error){
  report.ok=false;report.error=error.stack;console.error(error);
  report.debug=[];
  for(const [index,context]of (browser?.contexts()??[]).entries())for(const page of context.pages()){
    report.debug.push(await page.evaluate(()=>{const t=window.__partyTest,w=t?.world();return{partyErrors:window.__partyErrors,text:document.body.innerText.slice(-1800),world:w?{state:w.state,me:w.coop?.me,host:w.coop?.host,started:w.coop?.started,mates:w.coop?.mates.size}:null};}).catch(()=>null));
    await page.screenshot({path:fileURLToPath(new URL(`failure-${index}.png`,results))}).catch(()=>{});
  }
  process.exitCode=1;
}finally{
  let timer;await Promise.race([browser?.close(),new Promise(resolve=>{timer=setTimeout(resolve,10000);})]);clearTimeout(timer);server.kill("SIGKILL");await battle.close();
  await writeFile(new URL("report.json",results),JSON.stringify(report,null,2));
}
console.log(JSON.stringify(report,null,2));process.exit(process.exitCode??0);
