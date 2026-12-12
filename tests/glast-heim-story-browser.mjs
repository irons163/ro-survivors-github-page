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
    const timer = setTimeout(() => reject(new Error("Game server did not start")), 90000);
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
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on("pageerror", error => { errors.push(error.message); console.error(error); });
  page.on("console", message => {
    if (message.text().includes("Glast Heim scene failed")) errors.push(message.text());
  });
  const main = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", repo), "utf8");
  const hook = `
    const fixtureGearscore = hl;
    hl = character => character.id.startsWith("glast-browser") ? 460 : fixtureGearscore(character);
    const spoken = [];
    const say = GlastHeimStory.prototype.say;
    GlastHeimStory.prototype.say = function (speaker, line) {
      spoken.push({ speaker, line, sprite: this.speakers[speaker]?.sprite });
      return say.call(this, speaker, line);
    };
    window.glastTest = {
      spoken,
      make(id, job, unlocked, slot = 0) {
        const character = {
          ...OI(job), id, name: "古城試玩" + slot, slot, job,
          promotion: job, look: {gender:"m",hair:1,hairColor:0,cloth:0},
          record: II(), createdAt: Date.now(), level: 60, jobLevel: 48, jobExp: 7,
          mvpsDefeated: unlocked ? ["baphomet"] : [],
        };
        io(character);
        return character;
      },
      open(id = "glast-browser") {
        cl();
        Gt.hide();
        OV(id);
        return We.findIndex(stage => stage.id === "glast_heim");
      },
      saved: id => st(id),

      world: () => W, character: () => st("glast-browser"), max: Wi, jobName: Ju,
      throneRequested: () => re.mapLoads.has(GLAST_EPILOGUE_MAP),
      seedRewards() {
        const { x, y } = W.player;
        const item = 2107, card = dg.poring, egg = Object.values($n).find(pet => pet.egg)?.egg;
        const jewel = f_({color: "g", what: "str", quality: 0});
        if (!card || !egg || !na(jewel)) throw new Error("Invalid test rewards");
        W.dropPickup("loot", x + 900, y, 0, item, 1, "dark_lord");
        W.dropPickup("card", x + 900, y, 0, card, 1);
        W.dropPickup("egg", x + 900, y, 0, egg, 1);
        W.spawnJewelPickup(x + 900, y, jewel, "dark_lord");
        return { item, card, egg, jewel };
      },
      async launch(stage, saved) {
        const hero = st("glast-browser");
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
  const storyButton = page.locator("#stg-story");
  const skipButton = page.locator("#stg-skip");
  const departButton = page.locator("#stg-go");
  const openGlast = async id => {
    const index = await page.evaluate(id => window.glastTest.open(id), id);
    await page.locator(`#stg-list .stg-card[data-i="${index}"]`).click();
  };
  await page.evaluate(() => window.glastTest.make("glast-browser", "knight", false));
  await openGlast();
  assert.equal(await storyButton.isDisabled(), true, "Baphomet still gates the story");
  assert.equal(await skipButton.isVisible(), false);
  await page.evaluate(() => window.glastTest.make("glast-browser", "knight", true));
  await openGlast();
  assert.equal(await storyButton.isVisible(), true);
  assert.equal(await storyButton.isEnabled(), true);
  assert.equal(await skipButton.isVisible(), false, "the first character cannot skip");
  assert.equal(await departButton.isDisabled(), true);
  await page.screenshot({ path: fileURLToPath(new URL("stage-story.png", results)) });
  await storyButton.click();
  const waitForSpeech = async () => {
    await page.waitForFunction(() => window.glastTest.world()?.glastStory?.sayDone, null, { timeout: 120000 });
  };
  await waitForSpeech();
  await page.evaluate(() => {
    const game = window.glastTest.world();
    game.god = game.autoPick = game.autoChest = true;
  });
  const outside = await page.evaluate(() => {
    const { world } = window.glastTest;
    const game = world(), story = game.glastStory;
    return {
      state: game.state, time: game.time, beforeGate: game.player.y > story.entry.y,
      actors: story.actors.length, wagon: !!story.wagon, princess: !!story.princess,
    };
  });
  assert.deepEqual(outside, { state: "cutscene", time: 0, beforeGate: true, actors: 3, wagon: false, princess: false });
  await page.waitForFunction(() => !window.glastTest.world().glastStory.typing);
  await page.screenshot({ path: fileURLToPath(new URL("opening-outside.png", results)) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: fileURLToPath(new URL("opening-outside-mobile.png", results)) });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => {
    window.glastDrive = setInterval(() => {
      const story = window.glastTest.world()?.glastStory;
      if (story?.phase === "arrival" && story.princess && story.sayDone) {
        clearInterval(window.glastDrive);
        return;
      }
      story?.advance();
    }, 140);
  });
  await page.waitForFunction(() => {
    const story = window.glastTest.world()?.glastStory;
    return story?.princess && story.sayDone && !story.typing;
  });
  const wagon = await page.evaluate(() => {
    const game = window.glastTest.world(), story = game.glastStory;
    return {
      meshes: story.wagon.children.length, doorAngle: story.wagonDoor.rotation.y,
      occupants: story.actors.filter(actor => actor === story.princess || actor.x === story.prison.x && actor.y === story.prison.y)
        .map(actor => actor.sprite.sheet.id),
      advanced: !!window.glastTest.character().advancedJob,
    };
  });
  assert.ok(wagon.meshes > 0, "the native wagon has rendered meshes");
  assert.equal(wagon.doorAngle, 0);
  assert.deepEqual(wagon.occupants, ["npc_princess_traveler"]);
  assert.equal(wagon.advanced, false);
  await page.screenshot({ path: fileURLToPath(new URL("opening.png", results)) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: fileURLToPath(new URL("opening-mobile.png", results)) });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => {
    window.glastDrive = setInterval(() => window.glastTest.world()?.glastStory?.advance(), 140);
  });
  await page.waitForFunction(() => window.glastTest.world()?.state === "playing" && window.glastTest.world().glastStory?.target);
  const introduction = await page.evaluate(() => window.glastTest.spoken);
  assert.deepEqual(introduction.slice(0, 3).map(({ speaker }) => speaker), ["haru", "lain", "selene"]);
  assert.match(introduction[0].line, /獸人村找到押送令|transfer order in the Orc Village/);
  assert.ok(introduction.some(({ speaker, line }) => speaker === "princess" && /鐘每響一次|Every time that bell rings/.test(line)));
  await page.evaluate(() => {
    const game = window.glastTest.world();
    const target = game.glastStory.target;
    game.moveTo(target.x, target.y);
  });
  await page.waitForFunction(() => window.glastTest.world()?.glastStory?.wagonDoor?.rotation.y > 1.7, null, { timeout: 15000 });
  await page.evaluate(() => window.glastTest.world().debugStart(540, true));
  await page.waitForFunction(() => window.glastTest.world()?.glastStory?.phase === "confrontation");
  await page.waitForFunction(() => window.glastTest.world()?.state === "playing");
  await page.waitForFunction(() => window.glastTest.throneRequested());
  const { save, defeatedAt, rewards } = await page.evaluate(() => {
    const game = window.glastTest.world();
    const boss = game.bosses.find(enemy => enemy.def.id === "dark_lord");
    if (!boss) throw new Error("Dark Lord did not spawn");
    // Another surviving boss must not hold up the story after Dark Lord falls.
    game.spawnBoss("skeleton_general", game.player.x + 900, game.player.y);
    const rewards = window.glastTest.seedRewards();
    game.killEnemy(boss);
    const snapshot = game.snapshot();
    return { save: snapshot, defeatedAt: game.time, rewards };
  });
  assert.ok(save.mvpsKilled.includes("dark_lord"));
  await page.waitForFunction(() => window.glastTest.world()?.glastStory?.phase === "ending", null, { timeout: 4000 });
  assert.ok(await page.evaluate(before => window.glastTest.world().time - before < 1, defeatedAt),
    "story takes over on the next tick without a loot countdown");
  const assertRewards = (checkpoint) => {
    assert.equal(checkpoint.runLoot.filter(item => item.id === rewards.item).length, 1);
    assert.equal(checkpoint.runCards.filter(card => card === rewards.card).length, 1);
    assert.equal(checkpoint.runEggs.filter(egg => egg === rewards.egg).length, 1);
    assert.equal(checkpoint.runJewels.filter(jewel => jewel === rewards.jewel).length, 1);
  };
  const victory = await page.evaluate(() => window.glastTest.world().snapshot());
  assertRewards(victory);
  await page.waitForFunction(() => window.glastTest.world()?.glastStory?.sayDone, null, { timeout: 5000 });

  // A save from the old 15-second loot window should start the ending as soon
  // as it is resumed, with the original pickups still credited once.
  await page.evaluate(snapshot => window.glastTest.launch("glast_heim", snapshot), {
    ...save, closeAt: save.time + 15, bosses: [],
  });
  await page.waitForFunction(() => window.glastTest.world()?.glastStory?.phase === "ending", null, { timeout: 4000 });
  assert.ok(await page.evaluate(before => window.glastTest.world().time - before < 1, defeatedAt));
  assertRewards(await page.evaluate(() => window.glastTest.world().snapshot()));
  // A save made during the ending already contains the credited rewards.
  await page.evaluate(snapshot => window.glastTest.launch("glast_heim", snapshot), victory);
  await page.waitForFunction(() => window.glastTest.world()?.glastStory?.phase === "ending", null, { timeout: 4000 });
  assertRewards(await page.evaluate(() => window.glastTest.world().snapshot()));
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
  const ending = await page.evaluate(() => window.glastTest.spoken);
  assert.ok(ending.some(({ speaker, line }) => speaker === "haru" && /公主平安|princess is safe/.test(line)));
  assert.ok(ending.some(({ speaker, line, sprite }) => speaker === "princess" && sprite === "npc_princess_traveler" &&
    /鐘聲停了|The bell stopped/.test(line)));
  assert.ok(ending.some(({ speaker, line, sprite }) => speaker === "princess" && sprite === "npc_princess" &&
    /謝謝你救我回來|Thank you for bringing me home/.test(line)));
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

  const nextChapter = page.locator("#npc-dialog:not(.hidden) #npc-options button.primary");
  if (await nextChapter.isVisible()) await nextChapter.click();
  await page.locator("#btn-restart").click();
  await page.locator("#loading").waitFor({ state: "hidden" });
  await openGlast();
  assert.equal(await storyButton.isDisabled(), true);
  assert.equal(await skipButton.isVisible(), false);
  assert.equal(await departButton.isEnabled(), true);
  await departButton.click();
  await page.locator("#npc-text .diff").waitFor();
  await page.locator("#npc-options button.primary").click();
  await page.waitForFunction(() => window.glastTest.world()?.stageId === "glast_heim");
  assert.deepEqual(await page.evaluate(() => {
    const game = window.glastTest.world();
    return { story: !!game.glastStory, cap: game.charExp.jobCap };
  }), { story: false, cap: 70 });
  const regularVictory = await page.evaluate(() => {
    const game = window.glastTest.world();
    game.player.dead = false;
    game.god = true;
    game.autoPick = true;
    game.debugStart(540, true);
    game.step(0.01);
    const boss = game.bosses.find(enemy => enemy.def.id === "dark_lord");
    game.killEnemy(boss);
    game.step(0.01);
    return { remaining: game.closeAt - game.time, hasStory: !!game.glastStory };
  });
  assert.deepEqual(regularVictory, { remaining: 15, hasStory: false });
  await page.evaluate(() => window.glastTest.launch("labyrinth"));
  assert.equal(await page.evaluate(() => !!window.glastTest.world().glastStory), false);
  await page.evaluate(() => window.glastTest.make("glast-browser-skip", "wizard", true, 1));
  await openGlast("glast-browser-skip");
  assert.equal(await skipButton.isVisible(), true);
  assert.match((await skipButton.textContent()) ?? "", /跳過劇情|Skip story/);
  await page.screenshot({ path: fileURLToPath(new URL("stage-skip.png", results)) });
  await skipButton.click();
  await page.locator("#npc-options button").first().click();
  assert.equal(await page.evaluate(() => !!window.glastTest.saved("glast-browser-skip").glastRescued), false);
  await openGlast("glast-browser-skip");
  await skipButton.click();
  await page.locator("#npc-options button.primary").click();
  await promotion.waitFor({ state: "visible" });
  await page.waitForTimeout(700);
  await page.keyboard.press("1");
  await page.waitForFunction(() => window.glastTest.saved("glast-browser-skip")?.glastRescued);
  assert.deepEqual(await page.evaluate(() => {
    const hero = window.glastTest.saved("glast-browser-skip");
    return { advanced: hero.advancedJob, jobLevel: hero.jobLevel, jobExp: hero.jobExp, exp: hero.exp, clear: hero.stagesCleared.includes("glast_heim") };
  }), { advanced: "high_wizard", jobLevel: 48, jobExp: 7, exp: 0, clear: true });
  assert.deepEqual(errors, []);
  console.log("Glast Heim: immediate rescue, automatic rewards, legacy and ending saves, regular loot timer and advancement passed");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  let timer;
  await Promise.race([
    browser?.close(),
    new Promise(resolve => { timer = setTimeout(resolve, 10000); }),
  ]);
  clearTimeout(timer);
  server.kill();
}
process.exit(process.exitCode ?? 0);
