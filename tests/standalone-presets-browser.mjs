import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const repo = fileURLToPath(new URL("../", import.meta.url));
const results = new URL("../test-results/presets/", import.meta.url);
await mkdir(results, { recursive: true });
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: repo });
const url = await new Promise((resolve, reject) => {
  let output = "";
  const timer = setTimeout(() => { server.kill(); reject(new Error("Preset test server did not start")); }, 10000);
  server.stdout.on("data", chunk => {
    output += chunk;
    const match = output.match(/http:\/\/127\.0\.0\.1:\d+\//);
    if (match) { clearTimeout(timer); resolve(match[0]); }
  });
  server.once("error", error => { clearTimeout(timer); reject(error); });
});
// Only test responses expose these helpers; the shipped bundle has no test API.
const hook = `
window.__presetTest={
 open:id=>k9(id,()=>{}), state:id=>v9(st(id)), list:NB, remove:ZI, reset:eR,
 make(id,slot){
  const c={...OI('swordsman'),id,name:id,slot,job:'swordsman',
   look:{gender:'m',hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:60,jobLevel:50};
  io(c);const current=st(id);rC(current);
  const talent=Object.values(It).find(t=>t.job==='swordsman'&&t.row===0&&!t.req);
  current.talents[talent.id]=1;current.stats.str=20;
  const pets=Bc();pets.pets.poring={intimacy:1000,at:Date.now()};ww(pets);current.pet='poring';
  io(current);return v9(st(id));
 },
 change(id,str){const c=st(id);c.stats.str=str;c.talents={};c.equipped={};delete c.pet;io(c);},
 ready(){Es.ticker.stop();Gt.hide();}
};`;
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const report = { errors: [], presetRequests: [] };
let browser, page;
try {
  browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}), headless: true, args: ["--enable-unsafe-swiftshader"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  page = await context.newPage();
  page.on("pageerror", error => report.errors.push(error.message));
  page.on("request", request => {
    if (/\/presets(?:[/?]|$)/.test(request.url())) report.presetRequests.push(request.url());
  });
  // The test needs only the local game, never an account server or chat service.
  await page.route("**/*", route => new URL(route.request().url()).origin === new URL(url).origin ? route.continue() : route.abort());
  const main = await readFile(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({ contentType: "text/javascript", body: main + hook }));
  const ready = async () => {
    await page.waitForFunction(() => window.__presetTest && !document.querySelector("#sp-play").disabled, null, { timeout: 120000 });
    await page.evaluate(() => window.__presetTest.ready());
  };
  const open = async id => {
    await page.evaluate(id => window.__presetTest.open(id), id);
    await page.locator("#presets:not(.hidden) [data-save='0']:not([disabled])").waitFor();
  };
  const close = () => page.locator("#ps-close").click();
  const confirm = () => page.locator("#npc-dialog:not(.hidden) .primary").click();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await ready();
  const expected = await page.evaluate(() => window.__presetTest.make("preset-alice", 0));
  assert.ok(Object.keys(expected.e).length > 0, "the fixture has actual equipment to restore");
  assert.ok(Object.keys(expected.t).length > 0, "the fixture has talents to restore");
  await open("preset-alice");
  assert.equal(await page.locator("#ps-list [data-save]").count(), 3);
  assert.doesNotMatch(await page.locator("#ps-note").innerText(), /無法連線|需要帳號|necesitan cuenta/i);

  await context.setOffline(true);
  for (const slot of [0, 1, 2]) {
    await page.locator(`#ps-list [data-save='${slot}']`).click();
    await page.locator(`#ps-list [data-load='${slot}']:not([disabled])`).waitFor();
  }
  await page.locator("#ps-list [data-name='0']").click();
  await page.locator("#ps-name-input").fill("打王配置");
  await confirm();
  await page.waitForFunction(() => document.querySelector("#ps-list .ps-row b")?.textContent === "打王配置");
  // Overwriting a named slot keeps its name and still asks for confirmation.
  await page.locator("#ps-list [data-save='0']").click();
  await confirm();
  await page.locator("#ps-list [data-load='0']:not([disabled])").waitFor();
  assert.equal(await page.locator("#ps-list .ps-row b").first().innerText(), "打王配置");
  await page.evaluate(() => window.__presetTest.change("preset-alice", 1));
  await page.locator("#ps-list [data-load='0']").click();
  assert.deepEqual(await page.evaluate(() => window.__presetTest.state("preset-alice")), expected);
  report.offlineSaveRenameOverwriteAndLoad = true;

  await context.setOffline(false);
  await page.reload({ waitUntil: "domcontentloaded" });
  await ready();
  await open("preset-alice");
  assert.equal(await page.locator("#ps-list .ps-row b").first().innerText(), "打王配置");
  assert.equal(await page.locator("#ps-list [data-load]").count(), 3);
  await page.evaluate(() => window.__presetTest.change("preset-alice", 1));
  await page.locator("#ps-list [data-load='0']").click();
  assert.deepEqual(await page.evaluate(() => window.__presetTest.state("preset-alice")), expected);
  await page.screenshot({ path: fileURLToPath(new URL("saved-and-reloaded.png", results)), animations: "disabled" });
  report.persistedAcrossReload = true;
  await close();

  await page.evaluate(() => window.__presetTest.make("preset-bob", 1));
  await open("preset-bob");
  assert.equal(await page.locator("#ps-list [data-load]").count(), 0, "another character starts with empty slots");
  await page.locator("#ps-list [data-save='0']").click();
  await page.locator("#ps-list [data-load='0']:not([disabled])").waitFor();
  await close();
  await open("preset-alice");
  const beforeClear = await page.evaluate(() => window.__presetTest.state("preset-alice"));
  await page.locator("#ps-list [data-clear='0']").click();
  await confirm();
  await page.waitForFunction(() => !document.querySelector("#ps-list [data-load='0']"));
  assert.equal(await page.locator("#ps-list [data-load]").count(), 2);
  assert.deepEqual(await page.evaluate(() => window.__presetTest.state("preset-alice")), beforeClear, "clearing a slot leaves the equipped build alone");
  await close();
  await page.evaluate(() => window.__presetTest.remove("preset-alice"));
  assert.deepEqual(await page.evaluate(() => window.__presetTest.list("preset-alice")), []);
  assert.equal((await page.evaluate(() => window.__presetTest.list("preset-bob"))).length, 1);
  report.characterIsolationClearAndDeletion = true;

  await open("preset-bob");
  // A full browser storage disk must show failure, never a false success.
  await page.evaluate(() => {
    window.__originalStorageSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.endsWith("presets.v1")) throw new DOMException("Storage full", "QuotaExceededError");
      return window.__originalStorageSet.call(this, key, value);
    };
  });
  await page.locator("#ps-list [data-save='1']").click();
  await page.locator("#ps-note .error").waitFor();
  assert.equal(await page.locator("#ps-list [data-load='1']").count(), 0);
  assert.equal((await page.evaluate(() => window.__presetTest.list("preset-bob"))).length, 1);
  await page.evaluate(() => { Storage.prototype.setItem = window.__originalStorageSet; });
  await close();
  await page.evaluate(() => window.__presetTest.reset());
  assert.equal(await page.evaluate(() => localStorage.getItem("ro-survivors.presets.v1")), null);
  report.storageFailureAndFullReset = true;
  assert.deepEqual(report.presetRequests, [], "standalone presets must not call a server");
  assert.deepEqual(report.errors, []);
  console.log("Standalone preset browser checks passed:", JSON.stringify(report));
} catch (error) {
  if (page) await page.screenshot({ path: fileURLToPath(new URL("failure.png", results)), animations: "disabled" }).catch(() => {});
  throw error;
} finally {
  await writeFile(new URL("report.json", results), JSON.stringify(report, null, 2));
  await browser?.close();
  server.kill();
}
