import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const game = new URL("../ro-survivors-frontend-2026-12-02/", import.meta.url);

// Change only the local manifest in an isolated browser. The example module,
// registry, scene transitions, artwork and drops are the ones shipped on disk.
export async function verifyExtensions(browser, url, index) {
  const context = await browser.newContext({ serviceWorkers: "block", locale: "zh-TW" });
  const page = await context.newPage();
  const errors = [], requests = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => requests.push(new URL(request.url()).pathname));
  page.on("console", msg => { if (msg.text().includes("[startup assets]")) errors.push(msg.text()); });
  await page.route("https://**", route => route.abort());
  await page.route("**/extensions/local.js", route => route.fulfill({ contentType: "text/javascript", body: `
    import { fieldStudy } from "./examples/field-study.js";
    window.historyOfScenes = [];
    const record = id => {
      historyOfScenes.push(id);
      return () => historyOfScenes.push("leave:" + id);
    };
    export const localExtensions = [fieldStudy, {
      id: "trace", apiVersion: 1, requires: ["field-study"],
      hooks: {
        ready: () => record("ready"),
        town: ({ map }) => record("town:" + map),
        battle: ({ stage }) => record("battle:" + stage),
      }
    }];` }));
  const main = await readFile(new URL("build/main-B5fPZH1M.js", game), "utf8");
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({ contentType: "text/javascript", body: main + `
    window.extensionTest = {
      async portrait(id) {
        const img = new Image();
        img.src = Tt(id);
        document.body.append(img);
        await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(Error("portrait unavailable")), 10000);
          const ready = () => {
            if (!img.src.startsWith("data:image/png")) return;
            clearTimeout(timeout);
            resolve();
          };
          img.onload = ready;
          ready();
        });
        await img.decode();
        img.remove();
        const sheet = re.sheetInfo(id), frame = sheet.action("idle").dirs[0][0].frame;
        return [img.naturalWidth, img.naturalHeight, frame.width, frame.height];
      },
      create() {
        Es.ticker.stop(); Gt.hide();
        const hero = { ...OI("swordsman"), name: "Mod", id: "mod-test", slot: 0, job: "swordsman",
          look: {gender:"m", hair:1, hairColor:0, cloth:0}, record:II(), createdAt:Date.now(), level:1, jobLevel:1 };
        io(hero);
        return os(hero.id);
      },
      async start() {
        Ws();
        await Zi(st("mod-test"), undefined, An, "prontera");
        await W.world3d.whenReady();
        const id = "study_blob";
        const spawned = W.spawnEnemy(id, 1, false, {x: W.player.x + 70, y: W.player.y});
        return {
          name: d(Xe[id].name), spawned: spawned.def.id, drop: qi[id], source: qi.poring,
          solo: W.script.waves[0].pool.includes(id), shared: pt.prontera.waves[0].pool.includes(id),
          icon: re.iconTextures.has("jewel_g"), item: re.itemTextures.has(1301),
          fx: re.fxTextures.size, str: re.strs.size, hud: document.querySelector("#field-study")?.textContent,
        };
      },
      exit() { cl(); return document.querySelector("#field-study") === null; }
    };` }));
  try {
    await page.goto(url);
    await page.waitForFunction(() => window.extensionTest && document.getElementById("sp-play")?.disabled === false);
    await page.evaluate(() => window.extensionTest.create());
    await page.waitForFunction(() => historyOfScenes.some(name => name.startsWith("town:")));
    const [width,height,frameWidth,frameHeight] = await page.evaluate(() => extensionTest.portrait("eddga"));
    assert.deepEqual([width,height],[frameWidth,frameHeight]);
    assert.ok(!requests.some(path=>path.endsWith("/sprites/eddga.png")), "a picker portrait must not load the animation sheet");
    assert.equal(requests.filter(path=>path.endsWith(index.media.portraits.file)).length, 1);
    assert.ok(!requests.some(path=>path.includes("/maps/prontera_plaza/models/")), "bundled textures should decode without original requests");
    const battleRequests = () => requests.filter(path => index.battle.packs.some(pack => path.endsWith(pack.file)));
    assert.deepEqual(battleRequests(), []);
    for (let run = 0; run < 2; run++) {
      const result = await page.evaluate(() => window.extensionTest.start());
      assert.equal(result.name, "觀察用果凍");
      assert.equal(result.spawned, "study_blob");
      assert.ok(result.source.length);
      assert.deepEqual(result.drop, result.source);
      assert.ok(result.solo && !result.shared);
      assert.ok(result.icon && result.item && result.fx && result.str);
      assert.equal(result.hud, "擊倒 0");
      assert.ok(await page.evaluate(() => window.extensionTest.exit()));
      assert.equal(battleRequests().length, index.battle.packs.length, "load battle packs once per page");
    }
    const scenes = await page.evaluate(() => historyOfScenes);
    assert.deepEqual(scenes, ["ready", "town:prontera_plaza", "leave:town:prontera_plaza",
      "battle:prontera", "leave:battle:prontera", "battle:prontera", "leave:battle:prontera"]);
    assert.deepEqual(errors, []);
    console.log("Example mod: ready, town, two solo battles, drops, HUD cleanup and shared battle assets passed");
  } finally { await context.close(); }
}
