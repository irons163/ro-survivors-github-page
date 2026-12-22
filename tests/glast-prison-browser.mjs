import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

// PRISON_PREVIEW=1 also rewrites assets/stages/gl_prison1.jpg from the native map.
const root = new URL("../", import.meta.url);
const output = fileURLToPath(new URL("test-results/prison/", root));
const preview = fileURLToPath(new URL("ro-survivors-frontend-2026-12-02/assets/stages/gl_prison1.jpg", root));
await mkdir(output, { recursive: true });
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: fileURLToPath(root) });
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Game server startup timeout")), 15000);
    server.stdout.on("data", bytes => {
      const match = String(bytes).match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) { clearTimeout(timer); resolve(match[0]); }
    });
    server.once("error", reject);
  });
  const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  browser = await chromium.launch({
    ...(existsSync(chrome) ? { executablePath: chrome } : {}), args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({ locale: "zh-TW", viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  const errors = [];
  page.on("pageerror", error => { errors.push(error.message); console.error(error); });
  page.on("response", r => { if (r.status() >= 400 && r.url().includes("/assets/")) errors.push(r.url()); });
  const source = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", root), "utf8");
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({
    contentType: "text/javascript", body: source + `
      window.prison = {
        We, Ff, EG, st, io, II, OI, YG, PARTY_STAGES, qi, Ae, d, cl, hide: () => Gt.hide(), world: () => W,
        async enter(save) {
          await Zi(st("cells"), save, { ...An, bank: 1, bossUp: 1 }, PRISON_ID);
          await W.world3d.whenReady();
          W.god = true;
          W.events.onDrop = () => { W.state = "playing"; };
          W.walk.updateFlow(W.player.x, W.player.y);
          return W;
        },
      };
    `,
  }));
  await page.goto(url);
  await page.waitForFunction(() => window.prison && !document.querySelector("#sp-play")?.disabled, null, { timeout: 90000 });
  const menu = await page.evaluate(() => {
    const t = window.prison;
    t.hide();
    const hero = { ...t.OI("knight"), id: "cells", name: "監獄測試", slot: 0, job: "knight", level: 72, jobLevel: 72,
      promotion: "knight", advancedJob: "lord_knight", glastRescued: true, look: { gender: "m", hair: 1, hairColor: 0, cloth: 0 },
      record: t.II(), createdAt: Date.now(), stagesCleared: ["biolab_story"], mvpsDefeated: ["lab_hunter"] };
    t.io(hero);
    const index = t.We.findIndex(s => s.id === "gl_prison1"), stage = t.We[index];
    const gates = [["lab_hunter", 999], ["dark_illusion", 609], ["dark_illusion", 610], ["whisper_boss", 610]]
      .map(([boss, gs]) => t.Ff({ ...hero, mvpsDefeated: [boss] }, gs).includes(index));
    for (const id of [...stage.monsters, ...stage.minis.map(m => m.id), stage.mvp.id]) {
      if (!t.qi[id]?.length || t.qi[id].some(drop => !t.Ae[drop.id])) throw Error("Missing gear for " + id);
    }
    hero.mvpsDefeated.push("dark_illusion");
    t.io(hero);
    t.EG(t.st("cells"), () => {});
    document.querySelector("#stg-pages button:last-child").click();
    const card = document.querySelector('#stg-list [data-i="' + index + '"]');
    card.click();
    return { gates, previous: t.We[card.previousElementSibling.dataset.i].id, name: stage.name,
      party: t.PARTY_STAGES.includes(stage.id), detail: document.querySelector("#stg-detail").textContent };
  });
  // Only the Chivalry MVP opens the cell block; its 3:00 miniboss does not.
  assert.deepEqual(menu.gates, [false, false, true, false]);
  assert.equal(menu.previous, "gl_knt01");
  assert.equal(menu.name, "古城監獄 2 樓");
  assert.equal(menu.party, true);
  for (const text of ["T4 · Lv 72–76", "迷幻之王", "610", "艾斯恩魔女", "瑞比歐", "邪惡使者", "鎖鏈"]) {
    assert.ok(menu.detail.includes(text), text + " in " + menu.detail);
  }
  await page.waitForFunction(() => document.querySelectorAll("#stg-detail .stg-boss-face img").length === 3);
  await page.locator("#stg-list .sel").scrollIntoViewIfNeeded();
  await page.screenshot({ path: output + "picker.png", animations: "disabled" });
  await page.locator("#stg-close").click();

  const start = await page.evaluate(async () => {
    const w = await window.prison.enter();
    return [w.map.name, w.itemTier(), w.itemLevel(), w.charExp.jobCap, w.spawnable(w.player.x, w.player.y)];
  });
  assert.deepEqual(start, ["gl_prison1", 4, 76, 100, true]);
  await page.waitForFunction(() => window.prison.world().time > .4);
  assert.equal(await page.locator("#minimap-name").textContent(), menu.name);
  await page.screenshot({ path: output + "cells.png" });
  if (process.env.PRISON_PREVIEW) {
    // A scenery view of the yard and its north cells, without the HUD or the hero.
    await page.evaluate(() => {
      const w = window.prison.world();
      w.state = "paused";
      for (const mob of w.enemies) w.forceKill?.(mob);
      w.player.view.visible = false;
      document.body.classList.add("prison-preview");
      const style = document.createElement("style");
      // Only the 3D map canvas stays visible: no HUD, hero, monsters or effects.
      style.textContent = "body.prison-preview * { visibility: hidden !important; }" +
        "body.prison-preview #stage, body.prison-preview #stage canvas { visibility: visible !important; }";
      document.head.append(style);
      w.player.y -= 520;
      w.renderWorld();
    });
    await page.waitForTimeout(800);
    await page.screenshot({ path: preview, type: "jpeg", quality: 88, clip: { x: 0, y: 160, width: 1280, height: 500 } });
    await page.evaluate(() => {
      const w = window.prison.world();
      w.player.y += 520;
      w.player.view.visible = true;
      document.body.classList.remove("prison-preview");
      w.state = "playing";
    });
  }

  const run = await page.evaluate(() => {
    const w = window.prison.world(), seen = new Set(), bosses = [];
    function advance(until) {
      while (w.time < until) {
        if (w.state !== "playing") throw Error("Battle stopped at " + w.time + " " + w.state);
        w.tick(.05);
        if (Math.floor(w.time * 20) % 50 === 0) for (const mob of w.enemies) {
          if (mob.dead || mob.removed) continue;
          if (!w.spawnable(mob.x, mob.y)) throw Error(mob.def.id + " left the cell block");
          if (!mob.def.boss) seen.add(mob.def.id);
        }
      }
    }
    for (const time of [180, 360, 540]) {
      advance(time - .15);
      if (w.bosses.length) throw Error("Early boss");
      advance(time + .2);
      const boss = w.bosses[0];
      if (!boss || !w.spawnable(boss.x, boss.y)) throw Error("Unreachable boss at " + time);
      bosses.push(boss.def.id);
      if (time === 540) break;
      w.damageEnemy(boss, boss.maxHp * 2, { src: "bash", final: true });
      if (!boss.tierFury || boss.hp !== Math.floor(boss.maxHp / 2)) throw Error("Missing T4 fury");
      advance(time + 12);
      w.forceKill(boss);
    }
    return { monsters: [...seen].sort(), bosses, deadline: w.mvpUntil };
  });
  assert.deepEqual(run.monsters,
    ["injustice", "phendark", "prison_cramp", "prison_hunter_fly", "rybio", "skel_prisoner", "zombie_prisoner"]);
  assert.deepEqual(run.bosses, ["rybio_boss", "injustice_boss", "zealotus"]);
  assert.ok(Math.abs(run.deadline - 720) < .1);

  const skills = await page.evaluate(() => {
    const t = window.prison, w = t.world(), boss = w.bosses[0], player = w.player;
    w.state = "paused";
    boss.x = player.x - 255; boss.y = player.y + 95;
    const before = w.enemies.filter(e => e.def.id === "prison_cramp" && !e.dead).length;
    const skills = w.bossBrains.get(boss).skills;
    const names = skills.map(skill => t.d(skill.name));
    skills.find(skill => t.d(skill.name) === "呼喚囚徒").run(w, boss, { aim: () => player, rnd: Math.random });
    const after = w.enemies.filter(e => e.def.id === "prison_cramp" && !e.dead).length;
    skills.find(skill => t.d(skill.name) === "鎖鏈之舞").run(w, boss, { aim: () => player, rnd: Math.random });
    for (let i = 0; i < 10; i++) w.updateFxList(50);
    w.renderWorld();
    return { names, summoned: after - before };
  });
  assert.deepEqual(skills.names, ["鞭擊", "鎖鏈之舞", "隕石術", "呼喚囚徒"]);
  assert.ok(skills.summoned >= 1, "Zealotus calls the inmates");
  await page.screenshot({ path: output + "zealotus.png" });

  const victory = await page.evaluate(() => {
    const t = window.prison, w = t.world(), boss = w.bosses[0];
    w.state = "playing";
    w.damageEnemy(boss, boss.maxHp * 2, { src: "bash", final: true });
    if (!boss.tierFury) throw Error("Missing Zealotus fury");
    for (let i = 0; i < 14; i++) w.tick(.05);
    w.damageEnemy(boss, boss.maxHp * 2, { src: "bash", final: true });
    w.tick(.05);
    const result = w.snapshot();
    if (!(result.closeAt > w.time)) throw Error("Missing pickup countdown");
    w.time = result.closeAt;
    w.tick(.05);
    const saved = t.st("cells");
    return { mvps: result.mvpsKilled, cleared: saved.stagesCleared.includes("gl_prison1"),
      record: t.We[t.YG(saved) - 1]?.id };
  });
  assert.deepEqual(victory, { mvps: ["zealotus"], cleared: true, record: "gl_prison1" });
  assert.deepEqual(errors, []);
  console.log("Glast Heim Underprison browser checks passed");
} finally {
  await browser?.close();
  server.kill();
}
