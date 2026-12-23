import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { verifyAbyssCards } from "./abyss-cards-browser.mjs";

// ABYSS_PREVIEW=1 also rewrites assets/stages/abyss_03.jpg from the native map.
const root = new URL("../", import.meta.url);
const output = fileURLToPath(new URL("test-results/abyss/", root));
const preview = fileURLToPath(new URL("ro-survivors-frontend-2026-12-02/assets/stages/abyss_03.jpg", root));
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
    contentType: "text/javascript", body: source
      .replace("o&&ge()<u&&", "o&&(window.abyss.cardRoll??ge())<u&&")
      .replace("abyssCardCounter(this,t,ge)", "abyssCardCounter(this,t,()=>window.abyss.luck??ge())")
      .replace("abyssMagicWard(this,ge)", "abyssMagicWard(this,()=>window.abyss.luck??ge())") + `
      window.abyss = {
        jt, sK, Ca, An, Zt, wn, Wl, vb, Lh, ig, yg, jr, we, close: ve,
        Sh, itemName: kt, extraSkills: S1,
        We, Ff, EG, st, io, II, OI, YG, PARTY_STAGES, qi, Ae, d, cl, Ec, hide: () => Gt.hide(), world: () => W,
        async enter(save) {
          await Zi(st("lake"), save, { ...An, bank: 1, bossUp: 1 }, ABYSS_ID);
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
  await page.waitForFunction(() => window.abyss && !document.querySelector("#sp-play")?.disabled, null, { timeout: 90000 });
  const menu = await page.evaluate(() => {
    const t = window.abyss;
    t.hide();
    const hero = { ...t.OI("knight"), id: "lake", name: "深淵測試", slot: 0, job: "knight", level: 76, jobLevel: 76,
      promotion: "knight", advancedJob: "lord_knight", glastRescued: true, look: { gender: "m", hair: 1, hairColor: 0, cloth: 0 },
      record: t.II(), createdAt: Date.now(), stagesCleared: ["biolab_story"], mvpsDefeated: ["dark_illusion"] };
    t.io(hero);
    const index = t.We.findIndex(s => s.id === "abyss_03"), stage = t.We[index];
    const gates = [["dark_illusion", 999], ["zealotus", 639], ["zealotus", 640], ["injustice_boss", 640]]
      .map(([boss, gs]) => t.Ff({ ...hero, mvpsDefeated: [boss] }, gs).includes(index));
    for (const id of [...stage.monsters, ...stage.minis.map(m => m.id), stage.mvp.id]) {
      if (!t.qi[id]?.length || t.qi[id].some(drop => !t.Ae[drop.id])) throw Error("Missing gear for " + id);
    }
    hero.mvpsDefeated.push("zealotus");
    t.io(hero);
    t.EG(t.st("lake"), () => {});
    document.querySelector("#stg-pages button:last-child").click();
    const card = document.querySelector('#stg-list [data-i="' + index + '"]');
    card.click();
    return { gates, previous: t.We[card.previousElementSibling.dataset.i].id, name: stage.name,
      party: t.PARTY_STAGES.includes(stage.id), detail: document.querySelector("#stg-detail").textContent };
  });
  // Only the Underprison MVP opens the lake; its 6:00 miniboss does not.
  assert.deepEqual(menu.gates, [false, false, true, false]);
  assert.equal(menu.previous, "gl_prison1");
  assert.equal(menu.name, "深淵湖地下洞穴 3 樓");
  assert.equal(menu.party, true);
  for (const text of ["T4 · Lv 76–80", "艾斯恩魔女", "640", "迪塔勒泰晤勒斯", "俄希托斯", "三頭龍", "龍蛋孵化"]) {
    assert.ok(menu.detail.includes(text), text + " in " + menu.detail);
  }
  await page.waitForFunction(() => document.querySelectorAll("#stg-detail .stg-boss-face img").length === 3);
  await page.locator("#stg-list .sel").scrollIntoViewIfNeeded();
  await page.screenshot({ path: output + "picker.png", animations: "disabled" });
  await page.locator("#stg-close").click();

  const start = await page.evaluate(async () => {
    const w = await window.abyss.enter();
    return [w.map.name, w.itemTier(), w.itemLevel(), w.charExp.jobCap, w.spawnable(w.player.x, w.player.y)];
  });
  assert.deepEqual(start, ["abyss_03", 4, 80, 100, true]);
  await page.waitForFunction(() => window.abyss.world().time > .4);
  assert.equal(await page.locator("#minimap-name").textContent(), menu.name);
  await page.screenshot({ path: output + "lake.png" });
  if (process.env.ABYSS_PREVIEW) {
    // A scenery view of the yard and its north cells, without the HUD or the hero.
    await page.evaluate(() => {
      const w = window.abyss.world();
      w.state = "paused";
      for (const mob of w.enemies) w.forceKill?.(mob);
      w.player.view.visible = false;
      document.body.classList.add("abyss-preview");
      const style = document.createElement("style");
      // Only the 3D map canvas stays visible: no HUD, hero, monsters or effects.
      style.textContent = "body.abyss-preview * { visibility: hidden !important; }" +
        "body.abyss-preview #stage, body.abyss-preview #stage canvas { visibility: visible !important; }";
      document.head.append(style);
      w.player.y -= 520;
      w.renderWorld();
    });
    await page.waitForTimeout(800);
    await page.screenshot({ path: preview, type: "jpeg", quality: 88, clip: { x: 0, y: 160, width: 1280, height: 500 } });
    await page.evaluate(() => {
      const w = window.abyss.world();
      w.player.y += 520;
      w.player.view.visible = true;
      document.body.classList.remove("abyss-preview");
      w.state = "playing";
    });
  }

  // A crowd by the first boss: every resident is on screen at some point.
  const crowd = await page.evaluate(() => {
    const w = window.abyss.world();
    while (w.time < 170) w.tick(.05);
    w.state = "paused";
    w.renderWorld();
    return w.enemies.length;
  });
  assert.ok(crowd > 40, "crowd of " + crowd);
  await page.waitForTimeout(300);
  await page.screenshot({ path: output + "crowd.png" });
  await page.evaluate(() => { window.abyss.world().state = "playing"; });

  const run = await page.evaluate(() => {
    const w = window.abyss.world(), seen = new Set(), bosses = [];
    let eggs = 0;
    function advance(until) {
      while (w.time < until) {
        if (w.state !== "playing") throw Error("Battle stopped at " + w.time + " " + w.state);
        w.tick(.05);
        eggs = Math.max(eggs, w.enemies.filter(mob => !mob.dead && mob.def.id === "dragon_egg").length);
        if (Math.floor(w.time * 20) % 50 === 0) for (const mob of w.enemies) {
          if (mob.dead || mob.removed) continue;
          if (!w.spawnable(mob.x, mob.y)) throw Error(mob.def.id + " left the cave");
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
    return { monsters: [...seen].sort(), bosses, eggs, deadline: w.mvpUntil };
  });
  assert.deepEqual(run.monsters, ["acidus_silver", "dragon_egg", "ferus", "ferus_green", "novus", "novus_yellow"]);
  assert.deepEqual(run.bosses, ["acidus", "hydrolancer", "detale"]);
  assert.ok(run.eggs <= 6, "at most six eggs lie around the hero: " + run.eggs);
  assert.ok(Math.abs(run.deadline - 720) < .1);

  const skills = await page.evaluate(() => {
    const t = window.abyss, w = t.world(), boss = w.bosses[0], player = w.player;
    const names = w.bossBrains.get(boss).skills.map(skill => t.d(skill.name));
    const table = ["detale", "acidus", "hydrolancer"].flatMap(id => [...t.Ec[id], ...t.extraSkills[id]]);
    // Leave only Detardeurus and the hero in the open, and cast by hand.
    w.bossBrains.delete(boss);
    boss.speedMult = 0;
    const spawnEnemy = w.spawnEnemy;
    w.spawnEnemy = () => null;
    for (const mob of [...w.enemies]) if (mob !== boss) w.forceKill(mob);
    for (const weapon of w.weapons) weapon.timer = 99999;
    // Stand the boss where everything to its east is in sight.
    const clear = (x, y, reach) => w.walk.walkable(x, y) && [-.6, -.3, 0, .3, .6]
      .every(a => w.walk.lineClear(x, y, x + Math.cos(a) * reach, y + Math.sin(a) * reach));
    let post, open = 0;
    for (let x = w.bounds.x0; x < w.bounds.x1; x += 32) for (let y = w.bounds.y0; y < w.bounds.y1; y += 32) {
      let reach = 0;
      while (reach < 640 && clear(x, y, reach + 40)) reach += 40;
      if (reach > open) { open = reach; post = { x, y }; }
    }
    const hits = [], hurt = w.hurtPlayer;
    w.hurtPlayer = (amount, enemy, share, magic) => hits.push([+(amount / boss.damage).toFixed(2), !!share, !!magic]);
    function cast(name, { distance = 150, roll = Math.random, stop, dodge = 0, free = false }) {
      hits.length = 0;
      boss.x = post.x; boss.y = post.y;
      const target = { x: post.x + distance, y: post.y };
      const skill = table.find(skill => t.d(skill.name) === name);
      const seconds = skill.run(w, boss, { aim: () => target, rnd: roll });
      const hero = [post.x + Math.cos(dodge) * distance, post.y + Math.sin(dodge) * distance];
      [player.x, player.y] = hero;
      for (let at = 0; at < (stop ?? seconds + .8); at += .05) {
        if (!free) [player.x, player.y] = hero;
        w.tick(.05);
      }
      w.renderWorld();
      return hits.map(hit => [...hit]);
    }
    t.cast = cast;
    const result = { names, open, fire: cast("火焰吐息", {}), fireEdge: cast("火焰吐息", { dodge: .7 }), fireFar: cast("火焰吐息", { distance: 460 }),
      dark: cast("暗黑吐息", { distance: 560 }), darkSide: cast("暗黑吐息", { distance: 300, dodge: .4 }),
      heads: [0, .5, -.5].map(dodge => cast("三首吐息", { distance: 420, dodge })), between: cast("三首吐息", { distance: 420, dodge: .25 }),
      close: cast("三首吐息", { distance: 10 }), bite: cast("三連咬擊", {}), pillar: cast("火柱", { distance: 140, roll: () => 0 }),
      pillarGap: cast("火柱", { distance: 215, roll: () => 0 }) };
    result.fear = { hit: cast("龍之恐懼", { free: true }), pushed: Math.hypot(player.x - post.x, player.y - post.y),
      reachable: w.walk.reachable(player.x, player.y), slow: w.buffValue("slow") };
    result.fearFar = cast("龍之恐懼", { distance: 330 });

    // Four eggs hatch where they lie unless the hero breaks them first.
    w.spawnEnemy = spawnEnemy;
    const spawn = w.spawn;
    w.spawn = () => {};
    [player.x, player.y] = [post.x + 300, post.y];
    const count = id => w.enemies.filter(mob => !mob.dead && !mob.removed && mob.def.id === id).length;
    cast("召喚龍蛋", { distance: 300 });
    result.eggs = count("dragon_egg");
    w.forceKill(w.enemies.find(mob => !mob.dead && mob.def.id === "dragon_egg"));
    for (let i = 0; i < 180; i++) w.tick(.05);
    result.hatched = [count("dragon_egg"), count("novus")];
    for (const mob of [...w.enemies]) if (mob !== boss) w.forceKill(mob);
    w.spawn = spawn;
    t.restore = () => { w.hurtPlayer = hurt; };
    return result;
  });
  assert.deepEqual(skills.names, ["火焰吐息", "暗黑吐息", "龍之恐懼", "召喚龍蛋"]);
  assert.ok(skills.open >= 600, "open ground " + skills.open);
  assert.deepEqual(skills.fire, [[10, false, true]]);
  assert.deepEqual([skills.fireEdge, skills.fireFar], [[], []]);
  assert.deepEqual(skills.dark, [[15, false, true]]);
  assert.deepEqual(skills.darkSide, []);
  assert.deepEqual(skills.heads, Array(3).fill([[2.2, false, true]]));
  assert.deepEqual(skills.between, []);
  assert.equal(skills.close.length, 1, "breaths that meet at the body hit once");
  assert.deepEqual(skills.bite, Array(3).fill([1.3, false, false]));
  assert.deepEqual(skills.pillar, [[1.8, false, true]]);
  assert.deepEqual(skills.pillarGap, []);
  assert.deepEqual(skills.fear.hit, [[2, false, false]]);
  assert.ok(skills.fear.pushed > 330 && skills.fear.pushed < 400, "pushed to " + skills.fear.pushed);
  assert.equal(skills.fear.reachable, true);
  assert.deepEqual(skills.fearFar, []);
  assert.equal(skills.eggs, 4);
  assert.deepEqual(skills.hatched, [0, 3]);
  for (const [file, name, options] of [
    ["fire-warning", "火焰吐息", { stop: .9 }], ["fire", "火焰吐息", { stop: 1.5 }],
    ["dark-warning", "暗黑吐息", { stop: 1.1 }], ["dark", "暗黑吐息", { stop: 1.6 }],
    ["fear", "龍之恐懼", { stop: 1.35 }], ["heads", "三首吐息", { stop: 1.4 }], ["pillars", "火柱", { stop: 1.45 }],
    ["fireballs", "火球", { stop: 1.1 }], ["eggs", "召喚龍蛋", { stop: .5 }],
  ]) {
    await page.evaluate(([name, options]) => {
      const t = window.abyss;
      t.world().state = "playing";
      t.cast(name, { distance: 220, ...options });
      t.world().state = "paused";
    }, [name, options]);
    await page.waitForTimeout(150);
    await page.screenshot({ path: output + file + ".png" });
    await page.evaluate(() => {
      const w = window.abyss.world();
      w.state = "playing";
      for (let i = 0; i < 60; i++) w.tick(.05);
    });
  }
  await page.evaluate(() => window.abyss.restore());

  const victory = await page.evaluate(() => {
    const t = window.abyss, w = t.world(), boss = w.bosses[0];
    w.state = "playing";
    w.damageEnemy(boss, boss.maxHp * 2, { src: "bash", final: true });
    if (!boss.tierFury) throw Error("Missing Detardeurus fury");
    for (let i = 0; i < 14; i++) w.tick(.05);
    w.damageEnemy(boss, boss.maxHp * 2, { src: "bash", final: true });
    w.tick(.05);
    const result = w.snapshot();
    if (!(result.closeAt > w.time)) throw Error("Missing pickup countdown");
    w.time = result.closeAt;
    w.tick(.05);
    const saved = t.st("lake");
    return { mvps: result.mvpsKilled, cleared: saved.stagesCleared.includes("abyss_03"),
      record: t.We[t.YG(saved) - 1]?.id };
  });
  assert.deepEqual(victory, { mvps: ["detale"], cleared: true, record: "abyss_03" });
  // Upper headgear is tier 4 here, so it can roll second job skills.
  const loot = await page.evaluate(() => {
    const t = window.abyss, stage = t.We.find(s => s.id === "abyss_03");
    const ids = [...new Set([...stage.monsters, ...stage.minis.map(m => m.id), stage.mvp.id].flatMap(mob => t.qi[mob].map(d => d.id)))];
    const skills = (id, tier) => new Set(Array.from({ length: 400 }, () => t.Sh(5, tier, id, "knight")).flat().filter(a => a.stat === "skill").map(a => a.skill));
    return { tier: stage.tier, rifles: ids.filter(id => t.Ae[id].wtype === "라이플").map(t.itemName),
      heads: ids.filter(id => t.Ae[id].slot === "head_top").map(id => [t.itemName(id), skills(id, 3).has("brandish_spear"), skills(id, 4).has("brandish_spear")]) };
  });
  assert.equal(loot.tier, 4);
  assert.equal(loot.rifles.length, 1);
  assert.equal(loot.heads.length, 10);
  assert.ok(loot.heads.some(([name]) => name === "龍之爪頭盔"));
  for (const [name, ...rolls] of loot.heads) assert.deepEqual(rolls, [false, true], name);
  await verifyAbyssCards(page);
  assert.deepEqual(errors, []);
  console.log("Abyss Lake browser checks passed");
} finally {
  await browser?.close();
  server.kill();
}
