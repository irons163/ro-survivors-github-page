import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {randomUUID} from "node:crypto";
import {existsSync} from "node:fs";
import {readFile} from "node:fs/promises";
import {chromium} from "playwright";

const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], {
  cwd: new URL("../", import.meta.url),
});
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const email = "player@example.test";
const owner = randomUUID();
const testToken = "test-cloud-session";
const charactersKey = "ro-survivors.characters.v1";
const errors = [];
let browser;
let row;

function character(id, name) {
  return {id, name, job: "swordsman", slot: 0, level: 12, jobLevel: 6, record: {},
    look: {gender: "m", hair: 1, hairColor: 0, cloth: 0}};
}

const oldCharacter = character("old-device", "OriginalHero");
const newCharacter = character("new-device", "LocalHero");

async function startDevice(base, viewport, seed, enabled = true) {
  const context = await browser.newContext({viewport, locale: "zh-TW", reducedMotion: "reduce", serviceWorkers: "block"});
  const page = await context.newPage();
  page.on("pageerror", error => {
    errors.push(error);
    console.error(error);
  });
  if (seed) {
    await page.addInitScript(({charactersKey, seed}) => {
      if (!sessionStorage.getItem("seeded-cloud-save")) {
        localStorage.setItem(charactersKey, JSON.stringify([seed]));
        localStorage.setItem("ro-survivors.account.v1", JSON.stringify({kafra: 125, inventory: []}));
        sessionStorage.setItem("seeded-cloud-save", "yes");
      }
    }, {charactersKey, seed});
  }
  await page.route("**/cloud-save-config.json", route => route.fulfill({json: enabled ? {
    supabaseUrl: new URL("cloud-test/", base).href,
    publishableKey: "sb_publishable_local_fixture",
    emailSender: "xAI Dating",
  } : {supabaseUrl: "", publishableKey: ""}}));
  if (enabled) {
    await page.route("**/cloud-test/**", async route => {
      const request = route.request();
      const url = new URL(request.url());
      const payload = request.postDataJSON();
      const method = request.method();
      if (url.pathname.endsWith("/otp")) {
        assert.equal(payload.email, email);
        assert.equal(payload.create_user, true);
        return route.fulfill({json: {}});
      }
      if (url.pathname.endsWith("/verify")) {
        assert.equal(payload.email, email);
        assert.equal(payload.type, "email");
        if (payload.token !== "083912") {
          return route.fulfill({status: 403, json: {code: "otp_expired", msg: "Invalid test code"}});
        }
        return route.fulfill({json: {
          access_token: testToken,
          refresh_token: "test-refresh-token",
          expires_in: 3600,
          user: {id: owner, email, aud: "authenticated", app_metadata: {}, user_metadata: {}},
        }});
      }
      assert.equal((await request.allHeaders()).authorization, "Bearer " + testToken);
      if (url.pathname.endsWith("/logout")) {
        assert.equal(url.searchParams.get("scope"), "local");
        return route.fulfill({status: 204});
      }
      assert.ok(url.pathname.endsWith("/rest/v1/ro_cloud_saves"));
      if (method === "GET") {
        assert.equal(url.searchParams.get("owner_id"), "eq." + owner);
        const fields = url.searchParams.get("select").split(",");
        const data = row ? [Object.fromEntries(fields.map(field => [field, row[field]]))] : [];
        return route.fulfill({json: data});
      }
      if (method === "POST") {
        assert.equal(payload.owner_id, owner);
        if (row) return route.fulfill({status: 409, json: {code: "23505", message: "duplicate backup"}});
      } else {
        assert.equal(method, "PATCH");
        assert.equal(url.searchParams.get("owner_id"), "eq." + owner);
        if (url.searchParams.get("revision") !== "eq." + row.revision) return route.fulfill({json: []});
      }
      const metadata = {revision: randomUUID(), updated_at: new Date().toISOString()};
      row = {...metadata, save: payload.save};
      return route.fulfill({status: method === "POST" ? 201 : 200, json: method === "POST" ? metadata : [metadata]});
    });
  }
  await page.goto(base, {waitUntil: "domcontentloaded"});
  try {
    await page.waitForFunction(() => !document.getElementById("sp-play").disabled, undefined, {timeout: 120_000});
  } catch (error) {
    console.error("Splash state:", await page.locator("#splash").innerText({timeout: 3000}));
    throw error;
  }
  return page;
}

async function login(page, {tryWrongCode = false} = {}) {
  await page.locator("#sp-cloud").click();
  const dialog = page.locator("#cloud-save");
  await dialog.getByText(/xAI Dating/).waitFor();
  await dialog.locator('input[type="email"]').fill(email);
  await dialog.locator('input[type="email"]').press("Enter");
  const code = dialog.locator('input[autocomplete="one-time-code"]');
  if (tryWrongCode) {
    await code.fill("000000");
    await code.press("Enter");
    await dialog.locator("#cloud-save-status[data-error]").waitFor();
  }
  await code.fill("083912");
  await code.press("Enter");
  await dialog.getByText(email, {exact: true}).waitFor();
  return dialog;
}

const backUp = /備份這台裝置|Back up this device|Subir progreso/;
const replace = /覆蓋雲端備份|Replace cloud backup|Reemplazar respaldo/;
const fetchBackup = /還原雲端備份|Restore backup|Restaurar respaldo/;

try {
  const base = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Local server timed out")), 10_000);
    server.once("error", reject);
    server.stdout.on("data", chunk => {
      const match = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) {
        clearTimeout(timer);
        resolve(match[0]);
      }
    });
  });
  browser = await chromium.launch({
    ...(existsSync(chrome) ? {executablePath: chrome} : {}),
    args: ["--enable-unsafe-swiftshader"],
  });
  console.log("Checking guest mode with cloud saves disabled");
  const guest = await startDevice(base, {width: 1280, height: 900}, null, false);
  assert.equal(await guest.locator("#sp-cloud").isHidden(), true);
  await guest.locator("#sp-play").click();
  await guest.locator("#save-export").waitFor();
  assert.equal(await guest.locator("#save-cloud").isHidden(), true);
  await guest.context().close();

  console.log("Backing up from the desktop browser");
  const origin = await startDevice(base, {width: 1280, height: 900}, oldCharacter);
  const upload = await login(origin, {tryWrongCode: true});
  await upload.getByRole("button", {name: backUp}).click();
  await upload.getByText(/OriginalHero/).waitFor();
  await upload.getByRole("button", {name: backUp}).click();
  await upload.getByText(/已儲存雲端備份|Cloud backup saved|Respaldo en la nube guardado/).waitFor();
  assert.equal(row.save.data[charactersKey][0].name, oldCharacter.name);

  console.log("Restoring in an independent mobile viewport");
  const destination = await startDevice(base, {width: 390, height: 640}, newCharacter);
  const restore = await login(destination);
  await restore.getByRole("button", {name: fetchBackup}).click();
  await restore.getByText(/OriginalHero/).waitFor();
  await restore.getByRole("button", {name: /取消|^Cancel$|^Cancelar$/}).click();
  assert.equal(await destination.evaluate(key => JSON.parse(localStorage.getItem(key))[0].name, charactersKey), newCharacter.name);
  await restore.getByRole("button", {name: fetchBackup}).click();
  await restore.getByText(/OriginalHero/).waitFor();
  await restore.getByRole("button", {name: /備份並還原|Back up and restore|Respaldar y restaurar/}).click();
  await restore.getByText(/已在這個瀏覽器還原存檔|Save restored in this browser|Partida restaurada/).waitFor();
  const savedFile = destination.waitForEvent("download");
  await restore.getByRole("link", {name: /下載還原前的存檔|Download previous save|Descargar copia anterior/}).click();
  const localBackup = JSON.parse(await readFile(await (await savedFile).path(), "utf8"));
  assert.equal(localBackup.data[charactersKey][0].name, newCharacter.name);
  assert.equal(await destination.evaluate(key => JSON.parse(localStorage.getItem(key))[0].name, charactersKey), oldCharacter.name);
  await restore.locator("#cloud-save-close").click();
  await destination.locator("#sp-play").click();
  await destination.locator("#slots").getByText(/OriginalHero/).waitFor();
  await destination.locator("#save-cloud").click();
  await restore.getByText(email, {exact: true}).waitFor();
  await restore.getByRole("button", {name: backUp}).click();

  console.log("Checking that a stale overwrite preserves the newer backup");
  await upload.getByRole("button", {name: backUp}).click();
  const before = row.revision;
  await upload.getByRole("button", {name: replace}).click();
  await upload.getByText(/已儲存雲端備份|Cloud backup saved|Respaldo en la nube guardado/).waitFor();
  assert.notEqual(row.revision, before);
  const newRevision = row.revision;
  await restore.getByRole("button", {name: replace}).click();
  await restore.getByText(/另一台裝置已更新備份|Another device updated the backup|El respaldo cambió en otro dispositivo/).waitFor();
  assert.equal(row.revision, newRevision);
  await restore.getByRole("button", {name: /登出|Sign out|Cerrar sesión/}).click();
  await restore.locator('input[type="email"]').waitFor();
  assert.equal(await destination.evaluate(key => JSON.parse(localStorage.getItem(key))[0].name, charactersKey), oldCharacter.name);
  assert.deepEqual(errors, []);
  console.log("Cloud save verified in independent desktop and mobile browser contexts");
} finally {
  await browser?.close();
  server.kill();
}
