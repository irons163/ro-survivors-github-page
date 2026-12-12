// World boss (phase two) in the real game against a local battle service whose
// world boss is always open: the special dungeon shows the shared pool, a world
// run reports hunt points, the queen burrows instead of dying, her phases follow
// the shared pool. A run ends five minutes after she arrives, with her burrowing
// away and a result screen; she also leaves when the event runs out; she becomes
// mortal once everyone has beaten her; and the others' happenings show in battle.
// node tests/world-boss-browser.mjs
import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createPartyServer } from "../server/party-server.mjs";
import { createWorldBoss } from "../server/world-boss.mjs";

const repo = fileURLToPath(new URL("../", import.meta.url));
const results = new URL("../test-results/", import.meta.url);
await mkdir(results, { recursive: true });
// A small pool, so one player's points (soft ceiling included) reach phase two.
// The service's clock can jump to the end of the event.
let shift = 0;
// Day-long back-to-back events, so a run never straddles a change of event by chance.
const boss = createWorldBoss({ times: "always", minutes: 1440, firstPool: 900, now: () => Date.now() + shift });
const service = createPartyServer({ worldBoss: boss });
const serviceUrl = await service.listen();
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0", "--party-server", serviceUrl + "/"], { cwd: repo });
const url = await new Promise((resolve, reject) => {
  let output = "";
  const timeout = setTimeout(() => reject(new Error("Local test server did not start")), 10000);
  server.stdout.on("data", data => {
    output += data;
    const match = output.match(/http:\/\/127\.0\.0\.1:\d+\//);
    if (match) { clearTimeout(timeout); resolve(match[0]); }
  });
  server.once("error", reject);
  server.once("exit", code => { if (code) reject(new Error(`Server exited: ${code}`)); });
});

const hook = `
window.__wbTest={st,io,OI,II,_e,An,Xe,
 make(job,id='wb-test'){const c={...OI(job),id,name:'世界王測試',slot:0,job,look:{gender:'m',hair:1,hairColor:0,cloth:0},
  record:II(),createdAt:Date.now(),level:50,jobLevel:50};if((_e(job).rank??1)===2)c.promotion=job;io(c);return st(id);},
 app:Es,getWorld:()=>W,close:cl,start:Zi,hideSplash:()=>Gt.hide(),openSpecialDungeons,
 run:(w,n)=>{for(let i=0;i<n;i++){w.state='playing';w.tick(.05);}},
 // Ticks without forcing the state, so a run that ended stays over.
 play:(w,n)=>{for(let i=0;i<n&&w.state!=='over';i++)w.tick(.05);},
 wbRun:()=>currentWorldBossRun(),armed:()=>worldBossRunArmed(),Nr,OT,cell:()=>dt/2,
 claimWorld:id=>worldBossClaim(id),mailbox:()=>guestMailbox.load(),account:()=>wa(),
 async armWorld(c){const endpoint=await worldBossServer(),pid=worldBossPlayerId(),job=c.promotion??c.job,
  view=await askWorldBoss(endpoint,{kind:'anon',id:pid,name:c.name,job});armWorldBossRun(createWorldBossRun({endpoint,pid,name:c.name,job,view}));},
 async battle(c){await Zi(c,undefined,{...An,bank:1},'ant_nest');const w=W;await w.world3d.whenReady();w.god=true;
  const [x,y]=w.walk.nearestWalkable(w.player.x+120,w.player.y+120);const maya=w.spawnBoss('maya',x,y);
  for(let i=0;i<2;i++){w.state='playing';w.tick(.05);}return {w,maya};},
 async waitOver(w){for(let i=0;i<200&&w.state!=='over';i++){for(let j=0;j<5&&w.state!=='over';j++)w.tick(.05);await new Promise(r=>setTimeout(r,20));}
  for(let i=0;i<100&&!document.querySelector('#wb-result')?.textContent.includes('#');i++)await new Promise(r=>setTimeout(r,50));}
};`;

const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
let browser;
try {
  browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}), headless: true, args: ["--enable-unsafe-swiftshader"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => { errors.push(error.message); console.error("Page error:", error.message); });
  const main = await readFile(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({ contentType: "text/javascript", body: main + hook }));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__wbTest && !document.querySelector("#sp-play").disabled, undefined, { timeout: 120000 });
  await page.evaluate(() => { window.__wbTest.app.ticker.stop(); window.__wbTest.hideSplash(); });

  // The single-player fountain plaza opens the Special Dungeon without a party
  // getter: Ant Nest Practice only, no world boss section and no service request.
  const fountain = await page.evaluate(async () => {
    const t = window.__wbTest, c = t.make("knight");
    const asked = [];const original = window.fetch;window.fetch = (url, ...rest) => { asked.push(String(url)); return original(url, ...rest); };
    t.openSpecialDungeons(c.id);
    document.querySelector('#sd-list .stg-card[data-stage="ant_nest"]').click();
    await new Promise(r => setTimeout(r, 600));
    window.fetch = original;
    const state = { world: !!document.querySelector("#sd-detail [data-world]"), mode: !!document.querySelector('#sd-detail [data-nest="world"]'),
      asked: asked.filter(url => url.includes("world-boss")).length };
    document.querySelector("#sd-close").click();
    return state;
  });
  if (fountain.world || fountain.mode || fountain.asked) throw Error("The fountain plaza offers the world boss: " + JSON.stringify(fountain));
  console.log("Fountain:", JSON.stringify(fountain));

  // At the south gate the panel shows the open event and picks the world boss mode by itself.
  // Practice still asks for a difficulty; the world boss starts straight away at
  // the standard difficulty and normal speed, whatever the player last picked.
  const panel = await page.evaluate(async () => {
    const t = window.__wbTest, c = t.make("knight");
    t.OT({ ...t.Nr(), count: 2, hp: 2, damage: 1.5, pace: 2, easy: 1, bank: 1 });
    const open = async () => {
      t.openSpecialDungeons(c.id, undefined, () => null);
      document.querySelector('#sd-list .stg-card[data-stage="ant_nest"]').click();
      for (let i = 0; i < 100 && !document.querySelector("#sd-detail .wb-head"); i++) await new Promise(r => setTimeout(r, 50));
    };
    await open();
    const world = document.querySelector('[data-nest="world"]');
    const state = { head: document.querySelector("#sd-detail .wb-head")?.textContent, enabled: !world.disabled, active: world.classList.contains("active") };
    document.querySelector('[data-nest="practice"]').click();
    document.querySelector("#sd-go").click();
    await new Promise(r => setTimeout(r, 50));
    state.practiceDialog = !!document.querySelector("#npc-text .diff");
    state.practiceArmed = t.armed();
    return state;
  });
  await page.keyboard.press("Escape");
  const entry = await page.evaluate(async () => {
    const t = window.__wbTest, c = t.st("wb-test");
    t.openSpecialDungeons(c.id, undefined, () => null);
    document.querySelector('#sd-list .stg-card[data-stage="ant_nest"]').click();
    for (let i = 0; i < 100 && !document.querySelector("#sd-detail .wb-head"); i++) await new Promise(r => setTimeout(r, 50));
    document.querySelector('[data-nest="world"]').click();
    const note = document.querySelector('#sd-detail [data-out="nest"]').textContent;
    document.querySelector("#sd-go").click();
    let w = null;
    for (let i = 0; i < 400 && !(w = t.getWorld())?.stageId?.startsWith("ant_nest"); i++) await new Promise(r => setTimeout(r, 50));
    const shown = document.querySelector("#npc-text .diff");
    const dialog = !!shown && shown.offsetParent !== null;
    await w?.world3d?.whenReady();
    const o = w?.difficulty ?? {};
    const state = { note, dialog, stage: w?.stageId, armed: t.armed(),
      difficulty: { count: o.count, hp: o.hp, damage: o.damage, speed: o.speed, events: o.events, easy: o.easy ?? 0, pace: o.pace ?? 1, bank: o.bank } };
    // The world layout: start in the middle chamber, a dense 30 s warm-up, the queen there at 0:30.
    const cell = t.cell(), at = ([x, y]) => ({ x: (x + .5) * cell, y: (y + .5) * cell });
    const start = at(w.script.start), mvp = at(w.script.mvpAt);
    state.layout = { start: w.script.start, mvpAt: w.script.mvpAt, bossAt: w.script.bosses[0].t,
      fromStart: Math.round(Math.hypot(w.player.x - start.x, w.player.y - start.y)),
      mapCentre: Math.round(Math.hypot(w.player.x - 150 * cell, w.player.y - 150 * cell) / cell) };
    w.god = true;
    t.run(w, 200);
    state.warmup = { ants: w.enemies.filter(e => !e.dead && !e.def.boss).length, eliteEvery: w.eliteEvery };
    w.time = 29.5; t.run(w, 20);
    const maya = w.bosses.find(b => b.def.id === "maya");
    state.queen = maya ? { at: Math.round(w.time), fromSpot: Math.round(Math.hypot(maya.x - mvp.x, maya.y - mvp.y)), scale: maya.def.scale, radius: maya.def.radius,
      fromPlayer: Math.round(Math.hypot(maya.x - w.player.x, maya.y - w.player.y)), hud: !!document.querySelector("#wb-hud") } : null;
    // Unlike a stage's final MVP, the queen does not stop the waves: ants keep coming to level on.
    t.run(w, 300);
    state.afterQueen = w.enemies.filter(e => !e.dead && !e.def.boss && !e.summonPower).length;
    t.close();
    return state;
  });
  if (!panel.head?.includes("蟻后出現中") || !panel.enabled || !panel.active || !panel.practiceDialog || panel.practiceArmed)
    throw Error("World boss panel: " + JSON.stringify(panel));
  const d = entry.difficulty;
  if (entry.dialog || entry.stage !== "ant_nest" || !entry.armed || !entry.note.includes("固定標準難度")
    || [d.count, d.hp, d.damage, d.speed, d.events, d.pace].some(v => v !== 1) || d.easy !== 0 || d.bank !== 1)
    throw Error("World boss entry did not start at the standard difficulty: " + JSON.stringify(entry));
  console.log("Panel:", JSON.stringify(panel));
  const L = entry.layout, Q = entry.queen;
  if (L.bossAt !== 30 || L.fromStart > 64 || L.mapCentre > 20 || !Q || Q.fromSpot > 120 || Q.scale !== 2 || Q.radius !== 72 || !Q.hud)
    throw Error("World layout: " + JSON.stringify({ L, Q }));
  // 10 s at full speed (5 a second) fills the field; elites every 15 s; waves go on after the queen.
  if (entry.warmup.ants < 35 || entry.warmup.eliteEvery !== 15 || entry.afterQueen < 15)
    throw Error("World warm-up: " + JSON.stringify({ warmup: entry.warmup, afterQueen: entry.afterQueen }));
  console.log("Entry:", JSON.stringify(entry));

  // The armed run belongs to the next Ant Nest battle.
  const fight = await page.evaluate(async () => {
    const t = window.__wbTest, c = t.st("wb-test");
    await t.armWorld(c);
    await t.start(c, undefined, { ...t.An, bank: 1 }, "ant_nest");
    const w = t.getWorld(); await w.world3d.whenReady(); w.god = true;
    const [x, y] = w.walk.nearestWalkable(w.player.x + 120, w.player.y + 120);
    const maya = w.spawnBoss("maya", x, y);
    t.run(w, 2);
    if (!document.querySelector("#wb-hud")) throw Error("World boss HUD did not mount");
    if (maya.hpFloor !== 1) throw Error("Maya can die in a world boss run");
    // Half her bar is 500 points; emptying it makes her burrow and come back for a bonus.
    maya.hp = maya.maxHp * .5; t.run(w, 2);
    maya.hp = 0; t.run(w, 2);
    const burrowed = { dead: maya.dead, full: maya.hp === maya.maxHp, hidden: maya.hiddenUntil > w.time };
    t.run(w, 60);
    // Wait for the answer with the shared pool, then for her brain to start phase two.
    const eggs = () => w.enemies.some(e => !e.dead && e.def.id === "ant_egg");
    for (let i = 0; i < 100 && !(document.querySelector("#wb-hud .wb-me")?.textContent.includes("#1") && maya.worldShare < .66 && eggs()); i++) { await new Promise(r => setTimeout(r, 50)); t.run(w, 41); }
    return { burrowed, hud: document.querySelector("#wb-hud").textContent, share: maya.worldShare, eggs: w.enemies.filter(e => !e.dead && e.def.id === "ant_egg").length };
  });
  const after = boss.view();
  // Half a bar (500), the other half and the burrow bonus (700): about 1200 points,
  // trimmed by the per-player reserve since the run is only seconds old. Beyond a
  // tenth of the pool they take only a quarter off it.
  if (fight.burrowed.dead || !fight.burrowed.full || !fight.burrowed.hidden) throw Error("Maya did not burrow: " + JSON.stringify(fight));
  const points = after.event.top[0]?.points ?? 0, taken = 900 - after.event.left, expected = 90 + (points - 90) * .25;
  if (points < 1000 || points > 1400 || after.event.top[0]?.name !== "世界王測試" || Math.abs(taken - expected) > 1) throw Error("Service pool: " + JSON.stringify(after.event));
  // Under 66% of the shared pool: phase two, so she lays eggs although her own bar is full.
  if (Math.abs(fight.share - after.event.share) > .05 || fight.share > .66 || fight.eggs < 1) throw Error("Phase did not follow the shared pool: " + JSON.stringify(fight));
  console.log("Fight:", JSON.stringify(fight));
  const burrowFeed = boss.view().event.feed.filter(entry => entry.type === "burrow").map(entry => entry.name);
  if (!burrowFeed.includes("世界王測試")) throw Error("The burrow did not reach the event feed: " + JSON.stringify(boss.view().event.feed));

  // Five minutes after she arrived the run is over: she burrows away, the last
  // points go out and the result screen shows this run's points and rank.
  const timeUp = await page.evaluate(async () => {
    const t = window.__wbTest, w = t.getWorld(), run = t.wbRun(), maya = w.bosses.find(b => b.def.id === "maya");
    const clock = { left: run.left(), mvp: w.mvpUntil - w.time };
    w.time += run.left() - .2;
    t.play(w, 10);
    const leaving = { hidden: maya.hiddenUntil > w.time, gone: maya.view.alpha < 1 };
    await t.waitOver(w);
    Object.assign(leaving, { removed: maya.removed, dead: maya.dead, meteors: !!w.meteorsOn });
    const result = document.querySelector("#wb-result")?.textContent ?? "";
    const state = { clock, leaving, over: w.state, ended: run.ended, title: document.querySelector("#go-title").textContent, result,
      visible: !document.querySelector("#gameover").classList.contains("hidden"), hud: !!document.querySelector("#wb-hud") };
    t.close();
    return state;
  });
  if (timeUp.clock.left < 240 || timeUp.clock.left > 300.01 || Math.abs(timeUp.clock.mvp - timeUp.clock.left - .5) > .1)
    throw Error("The run clock is not five minutes: " + JSON.stringify(timeUp.clock));
  if (!timeUp.leaving.hidden || !timeUp.leaving.removed || timeUp.leaving.dead || timeUp.leaving.meteors || timeUp.over !== "over" || timeUp.ended !== "time" || !timeUp.visible
    || timeUp.hud || timeUp.title !== "討伐結束" || !timeUp.result.includes("本場時間到") || !timeUp.result.includes("本場討伐點") || !timeUp.result.includes("#1"))
    throw Error("Five minutes did not end the run: " + JSON.stringify(timeUp));
  console.log("Time up:", JSON.stringify(timeUp));

  // The event runs out with the pool left: the queen burrows away mid-run and the
  // run ends. (With back-to-back test events the next one has already opened.)
  const escapedRun = await page.evaluate(async () => {
    const t = window.__wbTest, c = t.st("wb-test");
    await t.armWorld(c);
    const { w, maya } = await t.battle(c);
    window.__wbEscape = { w, maya };
    return { hud: !!document.querySelector("#wb-hud"), floor: maya.hpFloor };
  });
  if (!escapedRun.hud || escapedRun.floor !== 1) throw Error("Second world run did not start: " + JSON.stringify(escapedRun));
  shift = boss.view().event.endsAt - Date.now() + 1000;
  const escaped = await page.evaluate(async () => {
    const t = window.__wbTest, { w, maya } = window.__wbEscape, run = t.wbRun();
    for (let i = 0; i < 100 && !maya.removed; i++) { t.play(w, 41); await new Promise(r => setTimeout(r, 50)); }
    const removed = maya.removed, dead = maya.dead;
    await t.waitOver(w);
    const state = { removed, dead, over: w.state, ended: run.ended, title: document.querySelector("#go-title").textContent,
      result: document.querySelector("#wb-result")?.textContent ?? "" };
    t.close();
    return state;
  });
  if (!escaped.removed || escaped.dead || escaped.over !== "over" || escaped.ended !== "escaped" || escaped.title !== "討伐結束" || !escaped.result.includes("討伐時間結束"))
    throw Error("The queen did not leave when the event ran out: " + JSON.stringify(escaped));
  console.log("Escaped:", JSON.stringify(escaped));

  // A new event: everyone else finishes the pool. Their happenings show in the
  // battle's feed, her floor goes and she can be killed.
  await page.evaluate(async () => {
    const t = window.__wbTest, c = t.st("wb-test");
    await t.armWorld(c);
    window.__wbDefeat = await t.battle(c);
  });
  boss.report({ key: "anon:someone-else-burrows", name: "其他玩家", job: "wizard", run: "run-other-burrow", seq: 1, points: 10, burrows: 1 });
  boss.report({ key: "anon:someone-else-burrows", name: "其他玩家", job: "wizard", run: "run-other-burrow", seq: 2, points: 300, burrows: 1 });
  const feedLine = await page.evaluate(async () => {
    const t = window.__wbTest, { w } = window.__wbDefeat;
    for (let i = 0; i < 100 && !document.querySelector("#wb-hud .wb-feed li"); i++) { await new Promise(r => setTimeout(r, 50)); t.run(w, 41); }
    return document.querySelector("#wb-hud .wb-feed")?.textContent ?? "";
  });
  if (!feedLine.includes("其他玩家 讓蟻后鑽回地底")) throw Error("Others' burrows did not show in battle: " + feedLine);
  for (let i = 0; !boss.view().event.result && i < 10; i++)
    boss.report({ key: `anon:someone-else-00000${i}`, name: "其他玩家", job: "wizard", run: `run-other-0${i}`, seq: 1, points: 1000 });
  const end = await page.evaluate(async () => {
    const t = window.__wbTest, { w, maya } = window.__wbDefeat;
    for (let i = 0; i < 100 && maya.hpFloor; i++) { await new Promise(r => setTimeout(r, 50)); t.run(w, 41); }
    const floor = maya.hpFloor, hud = document.querySelector("#wb-hud").textContent;
    const feed = [...document.querySelectorAll("#wb-hud .wb-feed li")].map(li => li.textContent);
    t.close();
    return { floor, hud, feed, removed: !document.querySelector("#wb-hud") };
  });
  if (end.floor !== 0 || !end.hud.includes("全服已擊敗蟻后") || !end.removed || !end.feed.some(line => line.includes("最後一擊")))
    throw Error("Defeat did not reach the battle: " + JSON.stringify(end));
  console.log("End:", JSON.stringify(end));

  // A battle that is not at the standard difficulty (a resumed practice save, say)
  // does not take the armed run: it is practice, and nothing is reported.
  const custom = await page.evaluate(async () => {
    const t = window.__wbTest, c = t.st("wb-test");
    await t.armWorld(c);
    await t.start(c, undefined, { ...t.An, hp: 2, bank: 1 }, "ant_nest");
    const w = t.getWorld(); await w.world3d.whenReady(); w.god = true;
    const [x, y] = w.walk.nearestWalkable(w.player.x + 120, w.player.y + 120);
    const maya = w.spawnBoss("maya", x, y);
    t.run(w, 4);
    const state = { hud: !!document.querySelector("#wb-hud"), armed: t.armed(), floor: maya.hpFloor ?? 0, run: !!t.wbRun() };
    t.close();
    return state;
  });
  if (custom.hud || custom.armed || custom.floor || custom.run) throw Error("A non-standard battle became a world run: " + JSON.stringify(custom));
  // Practice keeps its two minutes of ants and its start in the widest chamber.
  const practice = await page.evaluate(async () => {
    const t = window.__wbTest, c = t.st("wb-test");
    await t.start(c, undefined, { ...t.An }, "ant_nest");
    const w = t.getWorld(), state = { start: w.script.start, bossAt: w.script.bosses[0].t, mvpAt: w.script.mvpAt ?? null };
    t.close();
    return state;
  });
  if (practice.bossAt !== 120 || practice.start.join() !== "234,241" || practice.mvpAt) throw Error("Practice layout changed: " + JSON.stringify(practice));
  console.log("Custom difficulty:", JSON.stringify(custom));

  // Results arrive as letters in the guest mailbox, once each, and count for the
  // achievements; no settlement dialog interrupts.
  const mail = await page.evaluate(async () => {
    const t = window.__wbTest;
    localStorage.removeItem("ro-survivors.mailbox.v1");
    await t.claimWorld("wb-test");
    const box = await t.mailbox(), record = t.account().worldBoss;
    await t.claimWorld("wb-test");
    return { letters: box.mail.map(letter => ({ key: letter.key, title: letter.title.zh, from: letter.from.zh, body: letter.body.zh, read: letter.read })),
      again: (await t.mailbox()).mail.length, events: record?.events ?? 0, claimed: record?.claimed?.length ?? 0,
      dialog: !document.querySelector("#npc-dialog")?.classList.contains("hidden") };
  });
  if (!mail.letters.length || mail.letters.some(letter => !letter.key.startsWith("world-boss:") || letter.title !== "世界王結算" || letter.from !== "蟻穴守衛" || !letter.body.includes("討伐點") || letter.read)
    || mail.again !== mail.letters.length || mail.claimed < mail.letters.length || mail.dialog)
    throw Error("Results did not arrive as letters: " + JSON.stringify(mail));
  console.log("Mail:", JSON.stringify({ letters: mail.letters.length, events: mail.events, first: mail.letters[0].body.split("\n").slice(0, 3) }));
  if (errors.length) throw Error("Page errors: " + errors.join(" | "));
  console.log("World boss: OK");
} finally {
  await browser?.close();
  server.kill();
  await service.close();
}
