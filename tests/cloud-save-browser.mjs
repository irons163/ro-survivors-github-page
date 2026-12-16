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
const authUser = {id: owner, email, aud: "authenticated", app_metadata: {}, user_metadata: {}};
const authResponse = {access_token: testToken, refresh_token: "test-refresh-token", expires_in: 3600, user: authUser};
const firstPassword = "fixture-password-123";
const resetPassword = "fixture-recovered-456";
let password;
let pendingSignup;
let signupRequests = 0;
let signupResends = 0;
let claimedId;
let lastOtpCreatesUser;
const gameEmailRedirect = "https://xaidating.com/auth/callback?client=ro-survivors";
const gameEmailSubject = "RO Survivors 登入驗證碼";
const charactersKey = "ro-survivors.characters.v1";
const errors = [];
let browser;
let row;
let raceOnWrite = false;

function character(id, name) {
  return {id, name, job: "swordsman", slot: 0, level: 12, jobLevel: 6, record: {},
    look: {gender: "m", hair: 1, hairColor: 0, cloth: 0}};
}

const oldCharacter = character("old-device", "OriginalHero");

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
    emailSender: "RO Survivors",
    sharedAccountService: "xAI Dating",
    emailRedirectTo: gameEmailRedirect,
    emailSubject: gameEmailSubject,
  } : {supabaseUrl: "", publishableKey: ""}}));
  if (enabled) {
    await page.route("**/cloud-test/**", async route => {
      const request = route.request();
      const url = new URL(request.url());
      const payload = request.postDataJSON();
      const method = request.method();
      if (url.pathname.endsWith("/signup")) {
        assert.equal(payload.email, email);
        assert.equal(url.searchParams.get("redirect_to"), gameEmailRedirect);
        signupRequests++;
        if (!password) pendingSignup = payload.password;
        return route.fulfill({json: authUser});
      }
      if (url.pathname.endsWith("/resend")) {
        assert.equal(payload.type, "signup");
        assert.equal(payload.email, email);
        assert.equal(payload.password, undefined);
        assert.equal(url.searchParams.get("redirect_to"), gameEmailRedirect);
        signupResends++;
        return route.fulfill({json: {}});
      }
      if (url.pathname.endsWith("/otp")) {
        assert.equal(payload.email, email);
        assert.equal(url.searchParams.get("redirect_to"), gameEmailRedirect);
        lastOtpCreatesUser = payload.create_user;
        if (!password) {
          return route.fulfill({status: 422, json: {code: "otp_disabled", msg: "Signups not allowed for OTP"}});
        }
        return route.fulfill({json: {}});
      }
      if (url.pathname.endsWith("/verify")) {
        assert.equal(payload.email, email);
        assert.equal(payload.type, "email");
        if (payload.token !== "083912") {
          return route.fulfill({status: 403, json: {code: "otp_expired", msg: "Invalid test code"}});
        }
        if (pendingSignup) {
          password = pendingSignup;
          pendingSignup = undefined;
        }
        return route.fulfill({json: authResponse});
      }
      if (url.pathname.endsWith("/token") && url.searchParams.get("grant_type") === "password") {
        if (payload.email !== email || payload.password !== password) {
          return route.fulfill({status: 400, json: {code: "invalid_credentials", msg: "Invalid login credentials"}});
        }
        return route.fulfill({json: authResponse});
      }
      assert.equal((await request.allHeaders()).authorization, "Bearer " + testToken);
      if (url.pathname.endsWith("/auth/v1/user") && method === "PUT") {
        password = payload.password;
        return route.fulfill({json: authUser});
      }
      if (url.pathname.endsWith("/rest/v1/ro_player_profiles")) {
        if (method === "GET") {
          assert.equal(url.searchParams.get("owner_id"), "eq." + owner);
          return route.fulfill({json: claimedId ? [{handle: claimedId}] : []});
        }
        assert.deepEqual(Object.keys(payload), ["handle"]);
        if (payload.handle === "reserved" || claimedId) {
          return route.fulfill({status: 409, json: {code: "23505", message: "duplicate handle"}});
        }
        claimedId = payload.handle;
        return route.fulfill({status: 201, json: {handle: claimedId}});
      }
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
        if (raceOnWrite) {
          raceOnWrite = false;
          row = {...row, revision: randomUUID(), updated_at: new Date().toISOString()};
          row.save.data[charactersKey][0].name = "RemoteRaceHero";
        }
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
  await dialog.getByRole("button", {name: /使用驗證碼登入|Sign in with a code/}).click();
  await dialog.getByText(/寄件者會顯示為 RO Survivors|verification email comes from RO Survivors/).waitFor();
  await dialog.locator('input[type="email"]').fill(email);
  await dialog.locator('input[type="email"]').press("Enter");
  const code = dialog.locator('input[autocomplete="one-time-code"]');
  await dialog.getByText(new RegExp(gameEmailSubject)).waitFor();
  if (tryWrongCode) {
    await code.fill("000000");
    await code.press("Enter");
    await dialog.locator("#cloud-save-status[data-error]").waitFor();
  }
  assert.equal(lastOtpCreatesUser, false);
  await code.fill("083912");
  await code.press("Enter");
  await dialog.getByText(email, {exact: true}).waitFor();
  return dialog;
}

async function passwordLogin(page, credential, wrongFirst = false) {
  const dialog = page.locator("#cloud-save");
  await page.locator("#sp-cloud").click();
  const input = dialog.locator('input[autocomplete="current-password"]');
  await dialog.locator('input[name="email"]').fill(email);
  if (wrongFirst) {
    await input.fill("wrong-fixture-password");
    await input.press("Enter");
    await dialog.locator("#cloud-save-status[data-error]").waitFor();
  }
  await input.fill(credential);
  await input.press("Enter");
  await dialog.getByText(email, {exact: true}).waitFor();
  return dialog;
}

async function saveNewPassword(dialog, next) {
  await dialog.locator('input[name="password"]').fill(next);
  await dialog.locator('input[name="confirmPassword"]').fill(next);
  await dialog.getByRole("button", {name: /儲存密碼|Save password/}).click();
  await dialog.getByText(/密碼已儲存|Password saved/).waitFor();
}

const synced = /進度已同步|Progress synced|Partida sincronizada/;
const conflict = /本機和雲端進度不同|Local and cloud progress differ|La partida local y la de la nube/;
const fetchBackup = /還原雲端備份|Restore backup|Restaurar respaldo/;

function setName(page, name) {
  return page.evaluate(({charactersKey, name}) => {
    const characters = JSON.parse(localStorage.getItem(charactersKey));
    characters[0].name = name;
    localStorage.setItem(charactersKey, JSON.stringify(characters));
  }, {charactersKey, name});
}

function storedName(page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "[]")[0]?.name, charactersKey);
}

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
  assert.equal(await guest.locator("#sp-create-account").isHidden(), true);
  await guest.locator("#sp-play").click();
  await guest.locator("#save-export").waitFor();
  assert.equal(await guest.locator("#save-cloud").isHidden(), true);
  await guest.context().close();

  console.log("Checking explicit signup and verifying the new account on a narrow screen");
  const origin = await startDevice(base, {width: 360, height: 640}, oldCharacter);
  assert.equal(await origin.locator("#sp-play").isVisible(), true);
  await origin.locator("#sp-cloud").click();
  const account = origin.locator("#cloud-save");
  await account.getByRole("button", {name: "使用驗證碼登入"}).click();
  await account.locator('input[name="email"]').fill(email);
  await account.getByRole("button", {name: "寄送驗證碼"}).click();
  await account.locator("#cloud-save-status[data-error]").waitFor();
  assert.equal(lastOtpCreatesUser, false);
  assert.equal(signupRequests, 0);
  await account.locator("#cloud-save-close").click();
  await origin.locator("#sp-create-account").click();
  await account.getByRole("heading", {name: "註冊帳號"}).waitFor();
  await account.locator('input[name="email"]').fill(email);
  await account.locator('input[name="password"]').fill(firstPassword);
  await account.locator('input[name="confirmPassword"]').fill(resetPassword);
  await account.getByRole("button", {name: "註冊帳號", exact: true}).click();
  await account.getByText("兩次輸入的密碼不同。").waitFor();
  assert.equal(signupRequests, 0);
  await account.locator('input[name="confirmPassword"]').fill(firstPassword);
  await account.getByRole("button", {name: "註冊帳號", exact: true}).click();
  const registrationCode = account.locator('input[autocomplete="one-time-code"]');
  await registrationCode.waitFor();
  assert.equal(signupRequests, 1);
  assert.equal(password, undefined);
  await account.getByRole("button", {name: "寄送驗證碼"}).click();
  await registrationCode.fill("083912");
  assert.equal(signupResends, 1);
  await account.getByRole("button", {name: "驗證並註冊"}).click();
  await account.getByText(synced).waitFor();
  assert.equal(password, firstPassword);
  assert.equal(row.save.data[charactersKey][0].name, oldCharacter.name);
  assert.equal(await origin.locator("#sp-create-account").isHidden(), true);
  await account.getByRole("button", {name: "登出"}).click();
  await account.locator('input[autocomplete="current-password"]').waitFor();
  await account.locator("#cloud-save-close").click();
  await origin.setViewportSize({width: 1280, height: 900});

  console.log("Automatically backing up after signing in with a code");
  const sourceDialog = await login(origin, {tryWrongCode: true});
  await sourceDialog.getByText(synced).waitFor();
  assert.equal(row.save.data[charactersKey][0].name, oldCharacter.name);

  console.log("Changing an account password and adding a unique player ID after email verification");
  await sourceDialog.getByRole("button", {name: /設定／更改密碼|Set or change password/}).click();
  await sourceDialog.getByText(/共用的帳號密碼|shared xAI Dating account/).waitFor();
  await saveNewPassword(sourceDialog, firstPassword);
  await sourceDialog.getByRole("button", {name: /設定玩家 ID|Choose player ID/}).click();
  await sourceDialog.locator('input[name="playerId"]').fill("Reserved");
  await sourceDialog.getByRole("button", {name: /儲存玩家 ID|Save player ID/}).click();
  await sourceDialog.getByText(/已有人使用|already taken/).waitFor();
  await sourceDialog.locator('input[name="playerId"]').fill("Fixture_Player");
  await sourceDialog.getByRole("button", {name: /儲存玩家 ID|Save player ID/}).click();
  await sourceDialog.getByText(/玩家 ID · fixture_player|Player ID · fixture_player/).waitFor();
  assert.equal(claimedId, "fixture_player");
  await sourceDialog.locator("#cloud-save-close").click();

  console.log("Automatically restoring on a fresh browser");
  const destination = await startDevice(base, {width: 390, height: 640}, null);
  const restore = await passwordLogin(destination, firstPassword, true);
  await restore.getByText(synced).waitFor();
  await restore.getByText(/玩家 ID · fixture_player|Player ID · fixture_player/).waitFor();
  assert.equal(await storedName(destination), oldCharacter.name);
  await restore.locator("#cloud-save-close").click();

  console.log("Protecting divergent progress after an offline device reconnects");
  await destination.context().setOffline(true);
  await setName(destination, "OfflineHero");
  const originalRevision = row.revision;
  const updated = origin.waitForResponse(response => response.request().method() === "PATCH"
    && response.url().includes("/ro_cloud_saves") && response.ok());
  await setName(origin, "DesktopHero");
  await updated;
  assert.notEqual(row.revision, originalRevision);
  assert.equal(row.save.data[charactersKey][0].name, "DesktopHero");
  const cloudRevision = row.revision;

  await destination.context().setOffline(false);
  await destination.locator("#sp-cloud").click();
  await restore.getByText(conflict).waitFor();
  assert.equal(await storedName(destination), "OfflineHero");
  assert.equal(row.revision, cloudRevision);
  await restore.getByRole("button", {name: fetchBackup}).click();
  await restore.getByText(/DesktopHero/).waitFor();
  await restore.getByRole("button", {name: /取消|^Cancel$|^Cancelar$/}).click();
  assert.equal(await storedName(destination), "OfflineHero");
  await restore.getByRole("button", {name: fetchBackup}).click();
  await restore.getByText(/DesktopHero/).waitFor();
  await restore.getByRole("button", {name: /備份並還原|Back up and restore|Respaldar y restaurar/}).click();
  await restore.getByText(/已在這個瀏覽器還原存檔|Save restored in this browser|Partida restaurada/).waitFor();
  const savedFile = destination.waitForEvent("download");
  await restore.getByRole("link", {name: /下載還原前的存檔|Download previous save|Descargar copia anterior/}).click();
  const localBackup = JSON.parse(await readFile(await (await savedFile).path(), "utf8"));
  assert.equal(localBackup.data[charactersKey][0].name, "OfflineHero");
  await restore.locator("#cloud-save-close").click();

  console.log("Loading new cloud progress with a previously saved login session");
  const latest = origin.waitForResponse(response => response.request().method() === "PATCH"
    && response.url().includes("/ro_cloud_saves") && response.ok());
  await setName(origin, "LatestHero");
  await latest;
  await destination.reload({waitUntil: "domcontentloaded"});
  await destination.waitForFunction(key => JSON.parse(localStorage.getItem(key) ?? "[]")[0]?.name === "LatestHero",
    charactersKey, {timeout: 25000});
  await destination.locator("#sp-play").click({timeout: 120000});
  await destination.locator("#slots").getByText(/LatestHero/).waitFor();
  await destination.locator("#save-cloud").click();
  await restore.getByRole("button", {name: /登出|Sign out|Cerrar sesión/}).click();
  await restore.locator('input[type="email"]').waitFor();
  assert.equal(await storedName(destination), "LatestHero");

  console.log("Recovering the password with a verification code on the same save account");
  await restore.getByRole("button", {name: /忘記密碼|Forgot password/}).click();
  await restore.locator('input[name="email"]').fill(email);
  await restore.getByRole("button", {name: /寄送驗證碼|Send code/}).click();
  const recoveryCode = restore.locator('input[autocomplete="one-time-code"]');
  await recoveryCode.fill("083912");
  assert.equal(lastOtpCreatesUser, false);
  await recoveryCode.press("Enter");
  await restore.getByText(/共用的帳號密碼|shared xAI Dating account/).waitFor();
  await saveNewPassword(restore, resetPassword);
  assert.equal(password, resetPassword);
  assert.equal(await storedName(destination), "LatestHero");
  await restore.getByText(/玩家 ID · fixture_player|Player ID · fixture_player/).waitFor();
  await restore.getByRole("button", {name: /登出|Sign out|Cerrar sesión/}).click();
  await restore.locator('input[name="email"]').fill(email);
  await restore.locator('input[autocomplete="current-password"]').fill(resetPassword);
  await restore.locator('input[autocomplete="current-password"]').press("Enter");
  await restore.getByText(email, {exact: true}).waitFor();

  console.log("Rejecting a cloud update that loses a revision race");
  raceOnWrite = true;
  await setName(origin, "ConcurrentHero");
  await origin.locator("#sp-account-entry .cloud-sync-status").getByText(conflict).waitFor();
  assert.equal(row.save.data[charactersKey][0].name, "RemoteRaceHero");
  assert.equal(await storedName(origin), "ConcurrentHero");
  assert.deepEqual(errors, []);
  console.log("Cloud save verified in independent desktop and mobile browser contexts");
} finally {
  await browser?.close();
  server.kill();
}
