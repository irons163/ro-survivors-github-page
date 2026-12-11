// World boss (phase two) in the real game against a local battle service whose
// world boss is always open: the special dungeon shows the shared pool, a world
// run reports hunt points, the queen burrows instead of dying, her phases follow
// the shared pool, and she becomes mortal once everyone has beaten her.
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
const boss = createWorldBoss({ times: "always", minutes: 60, firstPool: 900 });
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
 run:(w,n)=>{for(let i=0;i<n;i++){w.state='playing';w.tick(.05);}}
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

  // The panel shows the open event and picks the world boss mode by itself.
  const panel = await page.evaluate(async () => {
    const t = window.__wbTest, c = t.make("knight");
    t.openSpecialDungeons(c.id);
    document.querySelector('#sd-list .stg-card[data-stage="ant_nest"]').click();
    for (let i = 0; i < 100 && !document.querySelector("#sd-detail .wb-head"); i++) await new Promise(r => setTimeout(r, 50));
    const world = document.querySelector('[data-nest="world"]');
    const state = { head: document.querySelector("#sd-detail .wb-head")?.textContent, enabled: !world.disabled, active: world.classList.contains("active"),
      note: document.querySelector('#sd-detail [data-out="nest"]').textContent };
    document.querySelector("#sd-go").click();
    await new Promise(r => setTimeout(r, 50));
    state.dialog = !!document.querySelector("#npc-text .diff");
    return state;
  });
  if (!panel.head?.includes("蟻后出現中") || !panel.enabled || !panel.active || !panel.dialog) throw Error("World boss panel: " + JSON.stringify(panel));
  await page.keyboard.press("Escape");
  console.log("Panel:", JSON.stringify(panel));

  // The armed run belongs to the next Ant Nest battle.
  const fight = await page.evaluate(async () => {
    const t = window.__wbTest, c = t.st("wb-test");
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
    for (let i = 0; i < 100 && !document.querySelector("#wb-hud .wb-me")?.textContent.includes("#1"); i++) { await new Promise(r => setTimeout(r, 50)); t.run(w, 41); }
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

  // Everyone else finishes the pool: her floor goes and she can be killed.
  for (let i = 0; !boss.view().event.result && i < 10; i++)
    boss.report({ key: `anon:someone-else-00000${i}`, name: "其他玩家", job: "wizard", run: `run-other-0${i}`, seq: 1, points: 1000 });
  const end = await page.evaluate(async () => {
    const t = window.__wbTest, w = t.getWorld(), maya = w.bosses.find(b => b.def.id === "maya");
    for (let i = 0; i < 100 && maya.hpFloor; i++) { await new Promise(r => setTimeout(r, 50)); t.run(w, 41); }
    const floor = maya.hpFloor, hud = document.querySelector("#wb-hud").textContent;
    t.close();
    return { floor, hud, removed: !document.querySelector("#wb-hud") };
  });
  if (end.floor !== 0 || !end.hud.includes("全服已擊敗蟻后") || !end.removed) throw Error("Defeat did not reach the battle: " + JSON.stringify(end));
  console.log("End:", JSON.stringify(end));
  if (errors.length) throw Error("Page errors: " + errors.join(" | "));
  console.log("World boss: OK");
} finally {
  await browser?.close();
  server.kill();
  await service.close();
}
