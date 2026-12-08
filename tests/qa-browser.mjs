import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFile, mkdir, mkdtemp, copyFile, symlink, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createQaSession } from "./qa-play.mjs";

const bundlePath = new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url);
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const original = await readFile(bundlePath, "utf8"), originalHash = digest(original);
const hook = `
window.__qaVerify={
 app:Es,world:()=>W,engine:Co,
 ready(){Es.ticker.stop();Gt.hide();},
 async start(){
  const job='swordsman',c={...OI(job),id:'qa-browser',name:'QA',slot:0,job,
   look:{gender:'m',hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:60,jobLevel:50};
  io(c);await Zi(st(c.id),undefined,{...An,bank:1,pace:3},'prontera');
  await W.world3d.whenReady();
 },
 frame(){
  const w=W,advance=w.advance;let elapsed;
  w.advance=value=>{elapsed=value;};
  try{Es.ticker.update(Es.ticker.lastTime+50);}finally{w.advance=advance;}
  return elapsed;
 }
};`;
let session, ordinary;
let externalHits = 0;
const external = createServer((_req, res) => { externalHits++; res.end("should not be reached"); });
external.listen(0, "127.0.0.1");
await once(external, "listening");
const externalUrl = `http://127.0.0.1:${external.address().port}`;

try {
  session = await createQaSession({ lockHp: true, speed: 5, headless: true });
  const { page, context, url } = session;
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  // Diagnostic seams are also browser-response-only, and call real game code.
  const bundleUrl = new URL("build/main-B5fPZH1M.js", url).href;
  await page.route(bundleUrl, async route => {
    const response = await route.fetch();
    const { instrumentQaBundle } = await import("./qa/inject.mjs");
    await route.fulfill({ contentType: "text/javascript", body: instrumentQaBundle(await response.text()) + hook });
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__qaVerify && !document.querySelector("#sp-play").disabled, undefined, { timeout: 120000 });
  await page.evaluate(async () => { window.__qaVerify.ready(); await window.__qaVerify.start(); });
  assert.equal(await page.locator("#qa-lock-hp").isChecked(), true);
  assert.equal(await page.locator("#qa-speed").isChecked(), true);
  const locked = await page.evaluate(() => {
    const w = window.__qaVerify.world(), before = w.hp;
    w.hurtPlayer(10, undefined, true);
    return { before, after: w.hp, god: w.god };
  });
  assert.equal(locked.after, locked.before);
  assert.equal(locked.god, false);
  assert.ok(Math.abs(await page.evaluate(() => window.__qaVerify.frame()) - 0.25) < 1e-8, "QA must be absolute 5x, not native 3x times 5");

  const capped = await page.evaluate(() => {
    const C = window.__qaVerify.engine;
    const fake = { stepAcc: 0, calls: 0, tick() { this.calls++; } };
    C.prototype.advance.call(fake, 100 * C.STEP);
    return fake.calls;
  });
  assert.equal(capped, 25, "5x catch-up budget must scale without changing simulation step size");
  await page.locator("#qa-lock-hp").uncheck();
  await page.locator("#qa-speed").uncheck();
  const unlocked = await page.evaluate(() => {
    const w = window.__qaVerify.world(), before = w.hp;
    w.hurtPlayer(10, undefined, true);
    const C = window.__qaVerify.engine, fake = { stepAcc: 0, calls: 0, tick() { this.calls++; } };
    C.prototype.advance.call(fake, 100 * C.STEP);
    return { before, after: w.hp, calls: fake.calls };
  });
  assert.equal(unlocked.after, unlocked.before - 10);
  assert.equal(unlocked.calls, 5);
  assert.ok(Math.abs(await page.evaluate(() => window.__qaVerify.frame()) - 0.15) < 1e-8, "disabling QA must restore native 3x");

  // Even another browser at this same server URL receives the original bundle.
  assert.equal(digest(await (await fetch(bundleUrl)).text()), originalHash);
  ordinary = await session.browser.newContext({ serviceWorkers: "block" });
  const normalPage = await ordinary.newPage();
  await normalPage.route(bundleUrl, route => route.fulfill({ contentType: "text/javascript", body: original + hook }));
  await normalPage.goto(url, { waitUntil: "domcontentloaded" });
  await normalPage.waitForFunction(() => window.__qaVerify && !document.querySelector("#sp-play").disabled, undefined, { timeout: 120000 });
  assert.equal(await normalPage.evaluate(() => typeof window.__RO_QA__), "undefined");
  assert.equal(await normalPage.locator("#ro-qa-panel").count(), 0);
  assert.equal(await normalPage.evaluate(() => localStorage.getItem("qa-isolation")), null);
  await page.evaluate(() => localStorage.setItem("qa-isolation", "temporary"));
  assert.equal(await normalPage.evaluate(() => localStorage.getItem("qa-isolation")), null);
  const ordinaryCombat = await normalPage.evaluate(async () => {
    const t = window.__qaVerify; t.ready(); await t.start();
    const w = t.world(), before = w.hp; w.hurtPlayer(10, undefined, true);
    return { lost: before - w.hp, elapsed: t.frame() };
  });
  assert.equal(ordinaryCombat.lost, 10);
  assert.ok(Math.abs(ordinaryCombat.elapsed - 0.15) < 1e-8);

  // A second loopback port is also external to QA, so this tests actual routing
  // without sending probes to the live backend or relying on DNS failures.
  const probe = await context.newPage();
  const probeUrl = new URL("__qa_network_probe__", url).href;
  // Omit the game's CSP so the route itself, rather than CSP, is tested.
  await probe.route(probeUrl, route => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>QA network probe</title>" }));
  await probe.goto(probeUrl);
  assert.equal(await probe.evaluate(async target => {
    try { await fetch(target); return "allowed"; } catch { return "blocked"; }
  }, externalUrl), "blocked");
  const wsUrl = externalUrl.replace("http:", "ws:");
  const wsCode = await probe.evaluate(target => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("WebSocket was not closed")), 5000);
    const socket = new WebSocket(target);
    socket.onclose = event => { clearTimeout(timer); resolve(event.code); };
  }), wsUrl);
  assert.equal(wsCode, 1008);
  assert.equal(externalHits, 0);
  assert.ok([...session.blockedRequests].some(value => value.includes(externalUrl)));
  assert.ok(session.blockedRequests.has(wsUrl + "/"));
  await probe.close();
  assert.deepEqual(errors, []);
  await mkdir(new URL("../test-results/", import.meta.url), { recursive: true });
  await page.screenshot({ path: fileURLToPath(new URL("../test-results/qa-browser.png", import.meta.url)) });
  await ordinary.close(); ordinary = null;
  await session.close(); session = null;

  // A feature checkout need not contain any QA files. Also exercise paths with
  // spaces, without touching another developer's actual worktree.
  const checkout = await mkdtemp(path.join(tmpdir(), "ro qa checkout "));
  try {
    await copyFile(new URL("../serve_local.py", import.meta.url), path.join(checkout, "serve_local.py"));
    await symlink(fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02", import.meta.url)), path.join(checkout, "ro-survivors-frontend-2026-12-02"), "dir");
    const fresh = await createQaSession({ checkout, headless: true });
    try {
      assert.equal(await fresh.page.evaluate(() => localStorage.getItem("qa-isolation")), null);
      assert.equal(await fresh.page.locator("#qa-lock-hp").isChecked(), false);
      assert.equal(await fresh.page.locator("#qa-speed").isChecked(), false);
    } finally { await fresh.close(); }
  } finally { await rm(checkout, { recursive: true, force: true }); }
  assert.equal(digest(await readFile(bundlePath)), originalHash);
  console.log("QA browser passed: damage toggle, absolute 5x/native 3x, catch-up budget, normal browser unchanged, isolated temporary saves, external HTTP/WebSocket blocked, separate checkout, source unchanged.");
} finally {
  await ordinary?.close();
  await session?.close();
  external.closeAllConnections();
  await new Promise(resolve => external.close(resolve));
}
