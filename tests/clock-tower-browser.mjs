import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

await mkdir("test-results", {recursive:true});
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], {
  cwd: fileURLToPath(new URL("../", import.meta.url)),
});
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Local server did not start")), 10000);
    server.stdout.on("data", chunk => {
      const url = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];
      if (url) { clearTimeout(timer); resolve(url); }
    });
    server.once("error", error => { clearTimeout(timer); reject(error); });
  });
  const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  browser = await chromium.launch({
    ...(existsSync(chrome) ? { executablePath: chrome } : {}),
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 }, locale: "zh-TW", serviceWorkers: "block",
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", msg => {
    if (msg.type()==="error" && /shader|program_link/i.test(msg.text())) errors.push(msg.text());
  });
  page.on("response", response => {
    const path = new URL(response.url()).pathname;
    if (response.status() >= 400 && path.includes("/assets/")) errors.push(path);
  });
  const source = await readFile(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({
    contentType: "text/javascript", body: source + `
      window.clockTest = { We, EG, Ff, PARTY_STAGES, d, OI, II, io, st, Zi, An, cl, hide:()=>Gt.hide(),
        world:()=>W, qi, Ae, YG, H };
    `,
  }));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.clockTest && document.querySelector("#sp-play")?.disabled === false, null, { timeout: 120000 });
  const setup = await page.evaluate(async () => {
    const t = window.clockTest;
    t.hide();
    const char = { ...t.OI("knight"), id:"clock-test", slot:0, name:"測試角色", job:"knight", level:60, jobLevel:51, glastRescued:true, advancedJob:"lord_knight",
      promotion:"knight", look:{gender:"m",hair:1,hairColor:0,cloth:0}, record:t.II(), createdAt:Date.now(), mvpsDefeated:["baphomet","dark_lord"] };
    t.io(char);
    const index = t.We.findIndex(stage => stage.id === "clock_tower");
    const stage = t.We[index];
    const gates = [[["dark_lord"],999],[["doppelganger"],519],[["doppelganger"],520]]
      .map(([mvpsDefeated, gs]) => t.Ff({ ...char, mvpsDefeated }, gs).includes(index));
    t.EG(t.st(char.id), () => {});
    const card = document.querySelector('#stg-list [data-i="' + index + '"]');
    const previous = t.We[card.previousElementSibling.dataset.i].id;
    card.click();
    document.querySelector("#stg-list .sel").scrollIntoView({block:"center"});
    const banner = new Image();
    banner.src = "assets/stages/clock_tower.jpg";
    await banner.decode();
    for (const id of [...stage.monsters, ...stage.minis.map(m=>m.id), stage.mvp.id]) {
      if (!t.qi[id]?.length || t.qi[id].some(entry => !t.Ae[entry.id])) throw Error("Missing gear for " + id);
    }
    return { gates, previous,
      solo:!t.PARTY_STAGES.includes(stage.id), name:stage.name,
      record:t.We[t.YG({mvpsDefeated:["doppelganger","timeholder"]})-1].id,
      detail:document.querySelector("#stg-detail").textContent };
  });
  assert.deepEqual(setup.gates, [false, false, true]);
  assert.equal(setup.previous, "geffen_dungeon");
  assert.equal(setup.record, "clock_tower");
  assert.equal(setup.name, "艾爾帕蘭鐘塔");
  assert.ok(setup.solo);
  for (const text of ["T4 · Lv 60–64", "死靈", "憤怒古鐘魔", "鐘塔守護者", "時間支配者"]) {
    assert.ok(setup.detail.includes(text), setup.detail);
  }
  await page.screenshot({path:"test-results/clock-tower-picker.png"});
  const start = await page.evaluate(async () => {
    const t = window.clockTest;
    document.querySelector("#stg-close").click();
    t.enter = async save => {
      await t.Zi(t.st("clock-test"), save, { ...t.An, bank:1, bossUp:1 }, "clock_tower");
      const w = t.world();
      await w.world3d.whenReady();
      w.god = true;
      w.events.onDrop = () => { w.state = "playing"; };
      w.walk.updateFlow(w.player.x, w.player.y);
      return w;
    };
    const music = t.H.music, tracks = [];
    t.H.music = function(id,...args) { tracks.push(id); return music.call(this,id,...args); };
    const w = await t.enter();
    t.H.music = music;
    const {x,y} = w.player;
    return {map:w.map.name, music:tracks.includes("clock_tower"), position:[x,y],
      tier:w.itemTier(), level:w.itemLevel(), cap:w.charExp.jobCap, open:w.spawnable(x,y),
      minimap:new URL(w.map.minimap, location.href).pathname.split("/").slice(-2).join("/")};
  });
  assert.deepEqual(start,{map:"c_tower2", music:true, position:[3440,2192],
    tier:4, level:64, cap:100, open:true, minimap:"c_tower2/minimap.png"});
  await page.waitForFunction(()=>document.querySelector("#minimap-coords").textContent === "(86, 53)");
  assert.equal(await page.locator("#minimap-name").textContent(), "艾爾帕蘭鐘塔");
  // At 1x the shaft is light gray and the east hall is dark. At 2x
  // the viewport moves east with the player, centering on the floor.
  const checkMap = async zoomed => {
    await page.waitForFunction(zoom => {
      const canvas = document.querySelector("#minimap canvas");
      const ctx = canvas.getContext("2d");
      const gray = x => ctx.getImageData(x*canvas.width,canvas.height/2,1,1).data[0];
      return zoom ? gray(.5)<90 && gray(.12)>145 : gray(.5)>145 && gray(.75)<90;
    },zoomed,{timeout:6000});
  };
  await checkMap(false);
  await page.screenshot({path:"test-results/clock-tower.png"});
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.locator("#minimap .ro-title").evaluate(title =>
    [title,...title.children].every(node=>node.scrollWidth<=node.clientWidth)));
  await page.locator('#minimap [data-zoom="in"]').click();
  await checkMap(true);
  await page.screenshot({path:"test-results/clock-tower-mobile.png"});
  await page.locator('#minimap [data-zoom="out"]').click();
  await checkMap(false);
  await page.setViewportSize({width:1280,height:900});
  const combat = await page.evaluate(async () => {
    const t = window.clockTest, w = t.world(), monsters = new Set(), bosses = [];
    const advance = until => {
      while (w.time < until) {
        if (w.state !== "playing") throw Error("Battle stopped at " + w.time + " " + w.state);
        w.tick(.05);
        if (Math.floor(w.time * 20) % 50 === 0) {
          for (const mob of w.enemies) {
            if (mob.dead || mob.removed) continue;
            if (!w.spawnable(mob.x,mob.y)) throw Error(mob.def.id + " left the hall");
            if (!mob.def.boss) monsters.add(mob.def.id);
          }
        }
      }
    };
    for (const time of [180,360,540]) {
      advance(time - .15);
      if (w.bosses.length) throw Error("Early boss");
      advance(time + .2);
      const boss = w.bosses[0];
      if (!boss || !w.spawnable(boss.x,boss.y)) throw Error("Unreachable boss at " + time);
      bosses.push(boss.def.id);
      if (time === 540) break;
      if (time === 360) {
        const summon = w.bossBrains.get(boss).skills.find(skill => skill.name === "Alarma general");
        const count = w.enemies.length;
        summon.run(w,boss);
        const adds = w.enemies.slice(count);
        if (adds.length !== 4 || adds.some(e=>e.def.id !== "alarm" || !w.spawnable(e.x,e.y))) {
          throw Error("Expected four reachable Alarms");
        }
      }
      w.damageEnemy(boss,boss.maxHp*2,{src:"bash",final:true});
      if (!boss.tierFury || boss.hp !== Math.floor(boss.maxHp/2)) throw Error("Missing T4 fury");
      advance(time + 12);
      w.forceKill(boss);
    }
    const boss = w.bosses[0], skills = w.bossBrains.get(boss).skills;
    const midnight = skills.find(skill => skill.name === "Medianoche");
    const hits = [], home = {x:w.player.x, y:w.player.y};
    const hurt = w.hurtPlayer;
    w.hurtPlayer = (damage, source) => { if (source === boss) hits.push(damage); };
    const cast = () => midnight.run(w,boss,{aim:()=>w.player});
    const resolve = () => { for (let i=0;i<40;i++) w.updateFxList(50); };
    cast();
    w.player.x += Math.cos(Math.PI/12)*170;
    w.player.y += Math.sin(Math.PI/12)*170;
    resolve();
    if (hits.length) throw Error("The gap between two hour marks should be safe");
    Object.assign(w.player,home);
    cast();
    resolve();
    if (hits.length !== 1) throw Error("Midnight should hit only once in the centre");
    w.hurtPlayer = hurt;
    const snapshot = JSON.parse(JSON.stringify(w.snapshot()));
    t.cl();
    const resumed = await t.enter(snapshot);
    const restored = resumed.bosses[0];
    if (restored?.def.id !== "timeholder" || !resumed.spawnable(restored.x,restored.y)) throw Error("MVP did not resume");
    resumed.state="paused";
    return {monsters:[...monsters].sort(),bosses,skills:skills.map(skill=>t.d(skill.name)),deadline:resumed.mvpUntil};
  });
  assert.deepEqual(combat.monsters, ["alarm","clock","elder","punk","rideword"]);
  assert.deepEqual(combat.bosses, ["angry_clock","c_tower_manager","timeholder"]);
  assert.deepEqual(combat.skills, ["鐘擺連擊","時空跳躍","整點鐘聲","午夜十二刻"]);
  assert.ok(Math.abs(combat.deadline - 720) < .1);
  const ending = await page.evaluate(() => {
    const w = window.clockTest.world();
    w.state="playing";
    const boss=w.bosses[0];
    w.damageEnemy(boss,boss.maxHp*2,{src:"bash",final:true});
    if (!boss.tierFury || boss.dead) throw Error("Missing Timeholder fury");
    for(let i=0;i<14;i++) w.tick(.05);
    w.damageEnemy(boss,boss.maxHp*2,{src:"bash",final:true});
    w.tick(.05);
    return w.snapshot().mvpsKilled;
  });
  assert.deepEqual(ending, ["timeholder"]);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({start,combat,ending}, null, 2));
} finally {
  await browser?.close();
  server.kill();
}
