import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {mkdir, readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
import {townRealtimeFixture} from "./fixtures/town-realtime.mjs";

// Two local servers are two origins with separate storage, like a real trip.
const root = new URL("../", import.meta.url);
const results = fileURLToPath(new URL("test-results/private-servers/", root));
await mkdir(results, {recursive: true});
const servers = [], errors = [];
async function serve() {
  const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], {cwd: fileURLToPath(root)});
  servers.push(server);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Server startup timeout")), 15000);
    server.stdout.on("data", chunk => {
      const match = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) { clearTimeout(timer); resolve(match[0]); }
    });
    server.once("error", reject);
  });
}
const chars = "ro-survivors.characters.v1";
let browser, bus;
try {
  const [A, B] = await Promise.all([serve(), serve()]);
  bus = await townRealtimeFixture();
  const main = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", root), "utf8");
  browser = await chromium.launch({headless: true, args: ["--enable-unsafe-swiftshader"]});
  const context = await browser.newContext({locale: "zh-TW", viewport: {width: 1200, height: 850}, serviceWorkers: "block", reducedMotion: "reduce"});
  await context.grantPermissions(["local-network-access"]);
  await context.addInitScript(() => localStorage.setItem("ro-survivors:settings", JSON.stringify({lang: "zh-TW", muted: true})));
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({contentType: "text/javascript", body: main + `
    import {progressStorage as fixtureStorage} from "../save-storage.js";
    window.testProgress = fixtureStorage;
    window.makeSaveFixture = () => {
      io({...OI('swordsman'),id:'carry-1',name:'劍士菲爾',job:'swordsman',slot:0,
        look:{gender:'m',hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:12,jobLevel:8});
      window.dispatchEvent(new Event('ro-local-save-imported'));
    };`}));
  await page.route("**/vendor/supabase-client.js", route => route.fulfill({contentType: "text/javascript", body: bus.vendorSource}));
  const feed = {saveCarry: 1, servers: [
    {name: "本站", url: A}, {name: "菲爾的平行宇宙", url: B, owner: "菲爾", description: "週末開放，歡迎一起刷圖。"},
    {name: "舊版平行宇宙", url: "https://old.example/ro/"}, {name: "離線平行宇宙", url: "https://down.example/"},
  ]};
  const cors = {"access-control-allow-origin": "*"};
  let sharedReads = 0;
  await page.route("https://raw.githubusercontent.com/**", route => { sharedReads++; return route.abort(); });
  await page.route("**/private-servers.json", route => route.request().url().startsWith("https://down.") ? route.abort()
    : route.request().url().startsWith("https://old.") ? route.fulfill({status: 404, headers: cors})
    : route.fulfill({json: feed, headers: cors}));
  await page.route("**/release.json", async route => {
    if (route.request().url().startsWith("https://down.")) return route.abort();
    if (route.request().url().startsWith("https://old.")) return route.fulfill({json: {version: "2.0.0"}, headers: cors});
    return route.fulfill({response: await route.fetch(), headers: {...cors, "content-type": "application/json"}});
  });
  for (const url of [A, B]) await page.route(url, async route => {
    const response = await route.fetch(), headers = {...response.headers()};
    headers["content-security-policy"] = headers["content-security-policy"]
      .replace("connect-src 'self'", `connect-src 'self' ${A} ${B} https: ${bus.address}`);
    await route.fulfill({response, headers});
  });
  const text = page.locator("#npc-text");
  const choose = async name => {
    await page.locator("#npc-options").getByRole("button", {name, exact: true}).click();
  };
  const level = () => page.evaluate(key => JSON.parse(window.testProgress.getItem(key) ?? "[]")[0]?.level, chars);
  const setLevel = value => page.evaluate(async ([key, value]) => {
    const list = JSON.parse(window.testProgress.getItem(key));
    list[0].level = value;
    window.testProgress.setItem(key, JSON.stringify(list));
    await window.testProgress.flush();
    window.dispatchEvent(new Event("ro-local-save-imported"));
  }, [chars, value]);
  const select = async () => {
    await page.waitForFunction(() => window.makeSaveFixture && !document.querySelector("#sp-play").disabled, null, {timeout: 60000});
    if (page.url().includes("#ro-carry=")) await page.locator(".save-carry-notice").waitFor();
    await page.locator("#sp-play").click();
    await page.locator("#charselect:not(.hidden)").waitFor();
  };
  const imported = async () => {
    await text.filter({hasText: "存檔已匯入"}).waitFor();
    await choose("確定");
    assert.ok(!page.url().includes("#"), "an accepted save leaves the address bar");
  };
  const enterTown = async () => {
    await page.locator("#btn-town").click();
    await page.locator("#town-servers-open").waitFor({timeout: 60000});
    await page.locator("#loading").waitFor({state: "hidden", timeout: 60000});
  };
  // The town itself is covered twice below. Other trips start from the module.
  const travel = async to => {
    const url = await page.evaluate(async to => {
      const {departure} = await import("./save-carry.js");
      const {currentSave} = await import("./save-transfer.js");
      const {savePrefix} = await import("./save-slots.js");
      return departure({site: to, slot: savePrefix(), save: currentSave()});
    }, to);
    await page.goto(url, {waitUntil: "domcontentloaded"});
    await select();
  };

  await page.goto(A, {waitUntil: "domcontentloaded"});
  await select();
  await page.evaluate(() => window.makeSaveFixture());
  await enterTown();
  await page.locator("#town-servers-open").click();
  const overlay = page.locator(".town-servers-overlay");
  await overlay.locator('[data-state="ready"]').waitFor();
  await overlay.locator('[data-state="old"]').waitFor();
  await overlay.locator('[data-state="unknown"]').waitFor();
  assert.ok(await overlay.getByRole("button", {name: "前往：本站"}).isDisabled());
  assert.equal(await overlay.getByText("返回原本的站點").count(), 0);
  await page.screenshot({path: results + "list.png"});
  await page.setViewportSize({width: 375, height: 667});
  await page.screenshot({path: results + "list-mobile.png"});
  await page.keyboard.press("Escape");
  assert.equal(await overlay.count(), 0);
  await page.screenshot({path: results + "town-mobile.png"});
  await page.setViewportSize({width: 1200, height: 850});
  await page.screenshot({path: results + "town.png"});
  await page.locator("#town-servers-open").click();
  await overlay.locator('[data-state="old"]').waitFor();
  await overlay.getByRole("button", {name: "前往：舊版平行宇宙"}).click();
  assert.ok(await overlay.getByRole("button", {name: "攜帶存檔前往"}).isDisabled(), "an old site would lose the save silently");
  await overlay.getByRole("button", {name: "返回列表"}).click();
  await overlay.locator('[data-state="ready"]').waitFor();
  await overlay.getByRole("button", {name: "前往：菲爾的平行宇宙"}).click();
  await page.screenshot({path: results + "confirm.png"});
  await overlay.getByRole("button", {name: "攜帶存檔前往"}).click();
  await page.waitForURL(url => url.href.startsWith(B + "#ro-carry="));

  await select();
  await text.filter({hasText: "此站目前沒有進度"}).waitFor();
  assert.equal(await level(), undefined, "nothing changes before the player confirms");
  await page.screenshot({path: results + "arrival.png"});
  await choose("備份並匯入");
  await imported();
  assert.equal(await level(), 12);

  await setLevel(20);
  await enterTown();
  await page.locator("#town-servers-open").click();
  await overlay.getByRole("button", {name: "返回：本站"}).click();
  await overlay.getByRole("button", {name: "攜帶存檔前往"}).click();
  await page.waitForURL(url => url.href.startsWith(A + "#ro-carry="));
  await select();
  await text.filter({hasText: "延續此站上次的進度"}).waitFor();
  assert.equal(await level(), 12);
  await choose("備份並匯入");
  await imported();
  assert.equal(await level(), 20);

  await travel(B);
  await text.filter({hasText: "進度相同"}).waitFor();
  await choose("確定");
  await setLevel(22);
  await page.goto(A, {waitUntil: "domcontentloaded"});
  await select();
  await travel(B);
  await text.filter({hasText: "建議保留"}).waitFor();
  await choose("保留此站進度");
  assert.equal(await level(), 22);
  await page.goto(A, {waitUntil: "domcontentloaded"});
  await select();
  await setLevel(21);
  await travel(B);
  await text.filter({hasText: "兩邊可能各有不同進度"}).waitFor();
  await page.screenshot({path: results + "conflict.png"});
  await page.setViewportSize({width: 375, height: 667});
  await page.screenshot({path: results + "conflict-mobile.png"});
  await page.setViewportSize({width: 1200, height: 850});
  // Reloading before deciding must keep the carried save.
  await page.reload({waitUntil: "domcontentloaded"});
  await select();
  await text.filter({hasText: "兩邊可能各有不同進度"}).waitFor();
  await choose("改用帶來的存檔");
  await imported();
  assert.equal(await level(), 21);
  await page.locator("#save-history").click();
  await page.locator(".save-history-row").filter({hasText: "Lv.22"}).waitFor();

  await page.goto(A, {waitUntil: "domcontentloaded"});
  // A trip that left from an account must not land in the guest slot.
  const slot = value => page.evaluate(value => {
    const key = "ro-survivors.private-servers.v1", links = JSON.parse(localStorage.getItem(key));
    const [old] = links.map(link => link.slot);
    localStorage.setItem(key, JSON.stringify(links.map(link => ({...link, slot: value}))));
    return old;
  }, value);
  const guest = await slot("account:");
  await page.goto(B, {waitUntil: "domcontentloaded"});
  await select();
  await setLevel(25);
  await travel(A);
  await text.filter({hasText: "請先登入原本的帳號"}).waitFor();
  await choose("先去切換");
  assert.equal(await level(), 21);
  await slot(guest);
  await page.reload({waitUntil: "domcontentloaded"});
  await select();
  await text.filter({hasText: "延續此站上次的進度"}).waitFor();
  assert.ok(await page.locator(".save-carry-notice").isHidden());
  await choose("保留此站進度");
  assert.ok(!page.url().includes("#"));
  await page.goto(B + "#ro-carry=ROS1-broken", {waitUntil: "domcontentloaded"});
  await select();
  await text.filter({hasText: "無法讀取帶來的存檔"}).waitFor();
  assert.equal(await level(), 25);
  assert.equal(sharedReads, 0, "a local game never reads the published list");
  assert.deepEqual(errors, []);
  console.log("Private server round trip passed. Screenshots:", results);
} finally {
  await browser?.close();
  await bus?.close?.();
  for (const server of servers) server.kill();
}
