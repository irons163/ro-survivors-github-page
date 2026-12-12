// The world boss as a party of two at the south gate, against a local battle
// service whose world boss is always open. The leader sets the hunt as the party's
// trip at the Special Dungeon (a member cannot); both start mid-map with Maya at
// 0:20 at the fixed standard difficulty. Each player scores only the damage they
// dealt, under their own player id; the host decides her burrows (the party
// shares the bonus) and the end of the run, and both get their own result.
//
//   node tests/world-boss-party-browser.mjs
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {readFile,mkdir} from "node:fs/promises";
import {existsSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
import {createPartyServer} from "../server/party-server.mjs";
import {createWorldBoss} from "../server/world-boss.mjs";
import {createTownChatRelay} from "../server/town-chat-relay.mjs";
import {createChatIdentity} from "../ro-survivors-frontend-2026-12-02/standalone-town-chat-protocol.js";
import {townRealtimeFixture} from "./fixtures/town-realtime.mjs";

const root=new URL("../",import.meta.url),results=new URL("../test-results/world-boss-party/",import.meta.url);
await mkdir(results,{recursive:true});
// 20,000 points: seven outside players take it into phase two while the party waits.
const boss=createWorldBoss({times:"always",minutes:1440,firstPool:20000});
const battle=createPartyServer({worldBoss:boss}),battleURL=await battle.listen();
const server=spawn("python3",["serve_local.py","--no-browser","--port","0","--party-server",battleURL+"/"],{cwd:fileURLToPath(root)});
const url=await new Promise((resolve,reject)=>{
  let output="";const timer=setTimeout(()=>reject(Error("Local game did not start")),10000);
  server.stdout.on("data",data=>{output+=data;const match=output.match(/http:\/\/127\.0\.0\.1:\d+\//);if(match){clearTimeout(timer);resolve(match[0]);}});server.once("error",reject);
});
const main=await readFile(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");
const town=JSON.parse(await readFile(new URL("../ro-survivors-frontend-2026-12-02/standalone-town-config.json",import.meta.url),"utf8"));town.room+="-world-boss-test-"+crypto.randomUUID().slice(0,8);
const townBus=await townRealtimeFixture();
const relayIdentity=await createChatIdentity();town.chatRelay={enabled:true,publicKey:relayIdentity.publicKey};
const chatRelay=await createTownChatRelay({config:town,identity:relayIdentity,heartbeatMs:100,clientFactory:townBus.clientFactory});
const hook=`
window.__wbParty={
 world:()=>W,run:()=>currentWorldBossRun(),
 make(name,job){const c={...OI(job),id:crypto.randomUUID(),name,slot:0,job,look:{gender:'f',hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:50,jobLevel:50};io(c);window.dispatchEvent(new Event('ro-local-save-imported'));return c.id;},
 talk(id){const npc=ce?.npcs?.find(n=>n.id===id);if(!npc)return false;npc.onTalk();return true;},
 // Fixture players take no hits, so nobody falls and ends the run early.
 guard(){W.autoPick=true;W.autoChest=true;W.hurtPlayer=()=>{};},
 maya:()=>W?.bosses?.find(b=>b.def.id==="maya"&&!b.removed)??null,
 account:()=>wa().worldBoss,unlocked:()=>Ga.filter(a=>a.cat==="world"&&Nc(a,wa())).map(a=>a.id),
};`;
const report={errors:[]};let browser;
async function person(name){
  const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:"block"});
  await context.grantPermissions(["local-network-access"]);
  const page=await context.newPage();
  page.on("pageerror",error=>{report.errors.push(error.message);console.error(name,error.stack);});
  await page.route("**/build/main-B5fPZH1M.js",r=>r.fulfill({contentType:"text/javascript",body:main+hook}));
  await page.route("**/standalone-town-config.json",r=>r.fulfill({json:town}));
  await page.route("**/vendor/supabase-client.js",r=>r.fulfill({contentType:"text/javascript",body:townBus.vendorSource}));
  await page.route(url,async route=>{const response=await route.fetch();const headers={...response.headers()};headers['content-security-policy']=headers['content-security-policy'].replace("connect-src 'self'",`connect-src 'self' ${townBus.address}`);await route.fulfill({response,headers});});
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.__wbParty&&!document.querySelector("#sp-play").disabled,null,{timeout:120000});
  await page.locator("#sp-play").click();await page.locator("#charselect:not(.hidden)").waitFor();
  return {page,context,name};
}
async function enterTown(person){
  await person.page.evaluate(name=>window.__wbParty.make(name,"knight"),person.name);
  await person.page.locator("#btn-town").click();
  await person.page.locator('#south-gate-town[data-connection="online"]').waitFor({timeout:20000});
  await person.page.locator("#loading").waitFor({state:"hidden",timeout:120000});await person.page.locator("#town-party").waitFor();
}
async function openPartyUI(person){if(!await person.page.locator(".standalone-party").isVisible())await person.page.locator("#town-party").click();await person.page.locator(".standalone-party").waitFor();}
// Talks to the Special Dungeon NPC, picks Ant Nest in world boss mode and presses Enter.
async function enterWorldBoss(person){
  await person.page.evaluate(()=>window.__wbParty.talk("event"));
  await person.page.locator('#sd-list .stg-card[data-stage="ant_nest"]').click();
  await person.page.locator("#sd-detail .wb-head").waitFor({timeout:15000});
  const note=await person.page.locator('#sd-detail [data-out="nest"]').textContent();
  await person.page.locator('[data-nest="world"]').click();
  await person.page.locator("#sd-go").click();
  return note;
}
const run=(person,fn,arg)=>person.page.evaluate(fn,arg);
try{
  const chrome=process.env.CHROME_PATH??"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  browser=await chromium.launch({...(existsSync(chrome)?{executablePath:chrome}:{}),headless:true,args:["--enable-unsafe-swiftshader","--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets","--disable-background-timer-throttling","--disable-renderer-backgrounding","--disable-backgrounding-occluded-windows"]});
  const leader=await person("蟻穴隊長"),member=await person("蟻穴隊員");
  for(const p of [leader,member])await enterTown(p);
  // The south gate subscribes to the world boss stream: the ticker shows the open
  // event, and a phase change by other players arrives as a chat line at once.
  for(const p of [leader,member])await p.page.locator("#town-wb-ticker:not([hidden])").filter({hasText:"世界王蟻后出現中"}).waitFor({timeout:20000});
  report.ticker=await member.page.locator("#town-wb-ticker").textContent();
  for(let i=0;i<7;i++)boss.report({key:`anon:outside-${String(i).padStart(14,"0")}`,name:`外部${i}`,job:"wizard",run:`run-outside-${i}`,seq:1,points:1000});
  for(const p of [leader,member])await p.page.waitForFunction(()=>document.body.innerText.includes("全服蟻后進入產卵期"),null,{timeout:10000});
  await member.page.locator("#town-wb-ticker").filter({hasText:/ 6\d%/}).waitFor({timeout:12000});
  report.tickerAfter=await member.page.locator("#town-wb-ticker").textContent();
  await member.page.screenshot({path:fileURLToPath(new URL("south-gate-ticker.png",results))});
  await openPartyUI(leader);await leader.page.locator('[data-party-action="create"]').click();await leader.page.locator(".party-members").waitFor();
  const code=await leader.page.locator("#party-current-code").inputValue();
  await openPartyUI(member);
  if(!await member.page.locator('.party-more').evaluate(node=>node.open))await member.page.locator('.party-more summary').click();
  await member.page.locator("#party-room-code").fill(code);await member.page.locator('[data-party-action="join"]').click();await member.page.locator(".party-members").waitFor();
  await leader.page.waitForFunction(()=>document.querySelectorAll(".party-members li").length>=2,null,{timeout:15000});
  for(const p of [leader,member])await p.page.keyboard.press("Escape");

  // A member cannot set the trip; the leader's Enter makes the hunt the party's trip.
  await enterWorldBoss(member);
  report.memberSays=await member.page.locator("#npc-text").textContent();
  assert.match(report.memberSays,/由隊長在特殊副本設定世界王討伐/);
  await member.page.keyboard.press("Escape");
  if(await member.page.locator("#sd-close").isVisible())await member.page.locator("#sd-close").click();
  await member.page.locator("#special-dungeons").waitFor({state:"hidden"});
  report.leaderNote=await enterWorldBoss(leader);
  assert.match(report.leaderNote,/組隊時：由隊長按「進入」/);
  for(const p of [leader,member]){
    await p.page.waitForFunction(()=>document.querySelector('.standalone-party .party-trip-text')?.textContent.includes("世界王討伐：蟻后"),null,{timeout:15000});
  }
  report.trip=await member.page.locator('.standalone-party .party-trip-text').textContent();
  for(const p of [leader,member]){
    if(!await p.page.locator('[data-party-action="ready"]').isVisible())await openPartyUI(p);
    await p.page.locator('[data-party-action="ready"]').click();
  }
  try{await leader.page.waitForFunction(()=>!document.querySelector('[data-party-action="start"]')?.disabled,null,{timeout:15000});}
  catch(error){report.partyDebug=await Promise.all([leader,member].map(p=>p.page.evaluate(()=>({text:document.querySelector(".standalone-party")?.innerText,buttons:[...document.querySelectorAll("[data-party-action]")].map(b=>`${b.dataset.partyAction}:${b.disabled}`)}))));throw error;}
  await leader.page.locator('[data-party-action="start"]').click();
  for(const p of [leader,member]){
    await p.page.waitForFunction(()=>{const w=window.__wbParty.world();return w?.coop?.started&&w.stageId==="ant_nest";},null,{timeout:90000});
    await run(p,async()=>{const w=window.__wbParty.world();await w.world3d.whenReady();window.__wbParty.guard();});
  }
  const hostFirst=await run(leader,()=>window.__wbParty.world().coop.isHost);
  const [host,mate]=hostFirst?[leader,member]:[member,leader];
  report.layout=await Promise.all([host,mate].map(p=>run(p,()=>{const w=window.__wbParty.world(),o=w.difficulty;
    return{world:o.world,start:w.script.start,bossAt:w.script.bosses[0].t,standard:[o.count,o.hp,o.damage,o.speed,o.events,o.pace??1].every(v=>v===1)};})));
  for(const layout of report.layout)assert.deepEqual(layout,{world:1,start:[150,136],bossAt:30,standard:true},"world layout on both: "+JSON.stringify(report.layout));

  // Maya arrives at 0:20 on the host; the member's copy follows over the network.
  await run(host,()=>{const w=window.__wbParty.world();w.time=Math.max(w.time,19.5);});
  for(const p of [host,mate])await p.page.waitForFunction(()=>!!window.__wbParty.maya()&&!!window.__wbParty.run()&&!!document.querySelector("#wb-hud"),null,{timeout:20000});
  report.copies=await Promise.all([host,mate].map(p=>run(p,()=>{const m=window.__wbParty.maya();return{floor:m.hpFloor,scale:m.def.scale,maxHp:Math.round(m.maxHp)};})));
  for(const copy of report.copies)assert.equal(copy.floor,1,"every copy keeps her alive: "+JSON.stringify(report.copies));

  // Each player's own damage: the host takes 30% of her bar, the member 20%.
  await run(host,()=>{const m=window.__wbParty.maya();m.hp-=m.maxHp*.3;});
  await run(mate,()=>{const m=window.__wbParty.maya();m.hp-=m.maxHp*.2;});
  const name={[host.name]:"host",[mate.name]:"mate"};
  const points=()=>Object.fromEntries((boss.view().event.top??[]).map(row=>[name[row.name],row.points]));
  for(let i=0;i<80&&!(points().host>=290&&points().mate>=190);i++)await new Promise(r=>setTimeout(r,250));
  report.points=points();
  assert.ok(Math.abs(report.points.host-300)<=15&&Math.abs(report.points.mate-200)<=15,"each scores their own damage: "+JSON.stringify(report.points));

  // The host empties her bar: she burrows and comes back full on both copies, and
  // each of the two gets half of the burrow bonus.
  const before=await Promise.all([host,mate].map(p=>run(p,()=>window.__wbParty.run().earned)));
  // Emptying it is also the host's own damage: what was left of her bar.
  const rest=await run(host,()=>{const m=window.__wbParty.maya();return (m.hp-1)/m.maxHp*1000;});
  await run(host,()=>{const m=window.__wbParty.maya();m.hp=0;});
  await mate.page.waitForFunction(()=>{const m=window.__wbParty.maya();return m&&m.hp>m.maxHp*.9;},null,{timeout:15000});
  await new Promise(r=>setTimeout(r,500));
  const after=await Promise.all([host,mate].map(p=>run(p,()=>window.__wbParty.run().earned)));
  report.burrowBonus=[Math.round(after[0]-before[0]-rest),Math.round(after[1]-before[1])];
  assert.ok(report.burrowBonus.every(bonus=>Math.abs(bonus-100)<=5),"the party shares the burrow bonus: "+JSON.stringify({bonus:report.burrowBonus,rest}));
  for(let i=0;i<40&&!boss.view().event.feed.some(e=>e.type==="burrow");i++)await new Promise(r=>setTimeout(r,250));
  report.feed=boss.view().event.feed.map(e=>`${e.type}:${e.name??""}`);
  assert.ok(report.feed.includes(`burrow:${host.name}`),"the host's burrow reaches the feed: "+JSON.stringify(report.feed));

  // Five minutes after she arrived the host makes her leave; both get their result.
  await run(host,()=>{const w=window.__wbParty.world(),r=window.__wbParty.run();w.time+=r.left()-.2;});
  for(const p of [host,mate])await p.page.waitForFunction(()=>window.__wbParty.world()?.state==="over"&&document.querySelector("#wb-result")?.textContent.includes("#"),null,{timeout:30000});
  report.results=await Promise.all([host,mate].map(p=>run(p,()=>({ended:window.__wbParty.run().ended,victory:document.body.innerText.includes("勝利！"),title:document.querySelector("#go-title").textContent,result:document.querySelector("#wb-result").textContent,hud:!!document.querySelector("#wb-hud")}))));
  for(const result of report.results){
    assert.equal(result.ended,"time");assert.equal(result.victory,false,"no victory loot countdown when she leaves");assert.equal(result.title,"討伐結束");assert.equal(result.hud,false);
    assert.match(result.result,/本場時間到/);assert.match(result.result,/#\d+ \/ 9/);
  }
  await mate.page.screenshot({path:fileURLToPath(new URL("member-result.png",results))});

  // Everyone else beats her; back at the south gate each player claims their result
  // once: the host (900 points) took part and gets two achievements, the member
  // (300) sees it did not count as taking part.
  for(let i=0;!boss.view().event.result&&i<40;i++)boss.report({key:`anon:finisher-${String(i).padStart(14,"0")}`,name:`收尾${i}`,job:"wizard",run:`run-finish-${i}`,seq:1,points:1000});
  assert.equal(boss.view().event.result,"defeated");
  for(const p of [host,mate])await p.page.locator("#btn-restart").click();
  // The result arrives as a letter in the guest mailbox (read from the south gate postman), not a dialog.
  const letter=()=>{try{return JSON.parse(localStorage.getItem("ro-survivors.mailbox.v1")??"{}").mail?.find(m=>m.key?.startsWith("world-boss:"))?.body?.zh??"";}catch{return "";}};
  for(const p of [host,mate])await p.page.waitForFunction(`(${letter})().length>0`,null,{timeout:90000});
  report.settlement=await Promise.all([host,mate].map(p=>run(p,new Function(`return {text:(${letter})(),record:window.__wbParty.account(),unlocked:window.__wbParty.unlocked(),dialog:!document.querySelector("#npc-dialog")?.classList.contains("hidden"),alert:!!document.querySelector('[data-town-service="postman"] .npc-alert')};`))));
  const [hostSettled,mateSettled]=report.settlement;
  for(const settled of report.settlement)assert.equal(settled.dialog,false,"no settlement dialog");
  assert.equal(hostSettled.alert,true,"the postman shows the new letter");
  // Her refill and the shares are fractions: the total may round down to 899.
  assert.match(hostSettled.text,/結果：全服擊敗/);
  assert.match(hostSettled.text,/討伐點：(899|900)/);
  assert.match(hostSettled.text,/新成就：蟻穴遠征 · 女王倒下/);
  assert.deepEqual(hostSettled.unlocked,["wb_join","wb_win"]);
  assert.equal(hostSettled.record.events,1);
  assert.match(mateSettled.text,/討伐點：300\n[\s\S]*未滿 500 點，不算參與/);
  assert.deepEqual(mateSettled.unlocked,[]);
  assert.equal(mateSettled.record.claimed.length,1);
  await host.page.screenshot({path:fileURLToPath(new URL("host-settlement.png",results))});
  assert.deepEqual(report.errors,[]);report.ok=true;
  console.log(JSON.stringify(report,null,1));
  console.log("World boss party: OK");
}catch(error){
  console.error(JSON.stringify(report,null,1));
  throw error;
}finally{
  await browser?.close();server.kill();await battle.close();await chatRelay?.close?.();await townBus?.close?.();
}
