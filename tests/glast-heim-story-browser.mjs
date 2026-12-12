import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const repo = new URL("../", import.meta.url);
const results = new URL("test-results/glast-story/", repo);
await mkdir(results, { recursive: true });
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: fileURLToPath(repo) });
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Game server did not start")), 15000);
    server.stdout.on("data", bytes => {
      const match = String(bytes).match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) {
        clearTimeout(timer);
        resolve(match[0]);
      }
    });
    server.once("error", reject);
  });
  const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  browser = await chromium.launch({
    ...(existsSync(chrome) ? { executablePath: chrome } : {}),
    headless: true, args: ["--enable-unsafe-swiftshader"],
  });
  const context = await browser.newContext({ serviceWorkers: "block", locale: "zh-TW", viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => { errors.push(error.message); console.error(error); });
  page.on("console", message => {
    if (message.text().includes("Glast Heim scene failed")) errors.push(message.text());
  });
  const main = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", repo), "utf8");
  const hook = `
    window.glastTest = {
      world: () => W, character: () => st("glast-browser"), max: Wi, jobName: Ju,
      async launch(stage, saved) {
        const old = st("glast-browser");
        const hero = old ?? {
          ...OI("knight"), id: "glast-browser", name: "古城試玩", slot: 0, job: "knight",
          promotion: "knight", look: {gender:"m",hair:1,hairColor:0,cloth:0},
          record: II(), createdAt: Date.now(), level: 60, jobLevel: 48, jobExp: 7,
          mvpsDefeated: ["baphomet"],
        };
        if (!old) io(hero);
        cl();
        Gt.hide();
        await Zi(st(hero.id), saved, An, stage);
        W.god = true;
        W.autoPick = W.autoChest = true;
        await W.world3d.whenReady();
      },
    };
  `;
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({ contentType: "text/javascript", body: main + hook }));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.glastTest && !document.querySelector("#sp-play").disabled, null, { timeout: 90000 });
  await page.evaluate(() => window.glastTest.launch("glast_heim"));
  const waitForSpeech = async () => {
    await page.waitForFunction(() => window.glastTest.world()?.glastStory?.sayDone, null, { timeout: 15000 });
  };
  await waitForSpeech();
  const opening = await page.evaluate(() => {
    const { world, character } = window.glastTest;
    const game = world();
    return { state: game.state, time: game.time, cage: game.glastStory.cage.visible, advanced: !!character().advancedJob };
  });
  assert.deepEqual(opening, { state: "cutscene", time: 0, cage: true, advanced: false });
  await page.waitForFunction(() => !window.glastTest.world().glastStory.typing);
  await page.screenshot({ path: fileURLToPath(new URL("opening.png", results)) });
  await page.evaluate(() => {
    window.glastDrive = setInterval(() => window.glastTest.world()?.glastStory?.advance(), 140);
  });
  await page.waitForFunction(() => window.glastTest.world()?.state === "playing" && window.glastTest.world().glastStory?.target);
  await page.evaluate(() => {
    const game = window.glastTest.world();
    const target = game.glastStory.target;
    game.moveTo(target.x, target.y);
  });
  await page.waitForFunction(() => window.glastTest.world()?.glastStory?.cage?.visible === false, null, { timeout: 15000 });
  await page.evaluate(() => window.glastTest.world().debugStart(540, true));
  await page.waitForFunction(() => window.glastTest.world()?.glastStory?.phase === "confrontation");
  await page.waitForFunction(() => window.glastTest.world()?.state === "playing");
  await page.evaluate(() => {
    const game = window.glastTest.world();
    const boss = game.bosses.find(enemy => enemy.def.id === "dark_lord");
    if (!boss) throw new Error("Dark Lord did not spawn");
    game.killEnemy(boss);
  });
  await page.waitForFunction(() => window.glastTest.world()?.closeAt >= 0);
  const save = await page.evaluate(() => window.glastTest.world().snapshot());
  assert.ok(save.mvpsKilled.includes("dark_lord"));

  // A resumed loot window reaches the same ending and retains the victory.
  await page.evaluate(snapshot => window.glastTest.launch("glast_heim", snapshot), save);
  await page.evaluate(() => {
    const game = window.glastTest.world();
    game.time = game.closeAt;
  });
  await page.waitForFunction(() => window.glastTest.world()?.glastStory?.phase === "ending");
  await page.waitForFunction(() => !document.querySelector("#picker").classList.contains("hidden"), null, { timeout: 45000 });
  const whenPicking = await page.evaluate(() => {
    const { world, character } = window.glastTest;
    const game = world();
    return {
      rescued: game.glastStory.rescued, ranked: !!character().advancedJob,
      map: game.world3d.map.name, gameover: !document.querySelector("#gameover").classList.contains("hidden"),
      title: document.querySelector("#pk-title").textContent,
    };
  });
  assert.deepEqual({ ...whenPicking, title: "" }, { rescued: true, ranked: false, map: "prt_throne", gameover: false, title: "" });
  assert.match(whenPicking.title, /進階二轉|Advanced second job/);
  const checkpoint = await page.evaluate(() => window.glastTest.world().snapshot());
  assert.equal(checkpoint.stage, "glast_heim");
  assert.ok(checkpoint.mvpsKilled.includes("dark_lord"));
  const promotion = page.locator('#pk-cards .pk-card:not([tabindex="-1"])');
  await promotion.waitFor({ state: "visible" });
  await page.waitForTimeout(700);
  await page.screenshot({ path: fileURLToPath(new URL("promotion.png", results)) });
  await page.keyboard.press("1");
  await page.locator("#gameover:not(.hidden)").waitFor({ timeout: 30000 });

  const outcome = await page.evaluate(() => {
    const { character, max, jobName } = window.glastTest;
    const hero = character();
    return { rescued: hero.glastRescued, advanced: hero.advancedJob, job: hero.job, max: max(hero), jobName: jobName(hero), clear: hero.stagesCleared.includes("glast_heim"), level: hero.jobLevel };
  });
  assert.deepEqual({ ...outcome, jobName: "" }, { rescued: true, advanced: "lord_knight", job: "knight", max: 70, clear: true, level: 48, jobName: "" });
  assert.match(outcome.jobName, /騎士領主|Lord Knight/);

  await page.evaluate(() => window.glastTest.launch("glast_heim"));
  assert.deepEqual(await page.evaluate(() => {
    const game = window.glastTest.world();
    return { story: !!game.glastStory, cap: game.charExp.jobCap };
  }), { story: false, cap: 70 });
  await page.evaluate(() => window.glastTest.launch("labyrinth"));
  assert.equal(await page.evaluate(() => !!window.glastTest.world().glastStory), false);
  assert.deepEqual(errors, []);
  console.log("Glast Heim: opening, cage rescue, Dark Lord, resumed ending, advanced job settlement and replay passed");
} finally {
  await browser?.close();
  server.kill();
}
