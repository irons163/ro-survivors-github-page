import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {randomUUID} from "node:crypto";
import {existsSync} from "node:fs";
import {chromium} from "playwright";

const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], {
  cwd: new URL("../", import.meta.url),
});
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const alice = {id: randomUUID(), handle: "alice_hero", email: "alice@example.test", token: "friend-test-alice"};
const bob = {id: randomUUID(), handle: "bob_hero", email: "bob@example.test", token: "friend-test-bob"};
const errors = [];
let browser;
let relationship;

function stateFor(account) {
  if (!relationship) return "available";
  if (relationship.accepted) return "friend";
  return relationship.sender === account.id ? "outgoing" : "incoming";
}

function answerRpc(name, account, args) {
  const peer = account === alice ? bob : alice;
  const handle = args.player_handle?.toLowerCase();
  const status = stateFor(account);
  if (name === "ro_friend_snapshot") {
    const contacts = relationship ? [{handle: peer.handle, status, request_id: relationship.id}] : [];
    return {player_id: account.handle, contacts};
  }
  if (name === "ro_find_friend") {
    if (handle === account.handle) return {handle, status: "self"};
    return handle === peer.handle ? {handle, status} : null;
  }
  if (name === "ro_request_friend") {
    assert.equal(handle, peer.handle);
    relationship ??= {id: randomUUID(), sender: account.id, accepted: false};
    return stateFor(account);
  }
  assert.equal(name, "ro_change_friend");
  assert.equal(args.request_id_to_change, relationship.id);
  if (args.friend_action === "accept" && status === "incoming") {
    relationship.accepted = true;
    return true;
  }
  if ((args.friend_action === "reject" && status === "incoming")
    || (args.friend_action === "cancel" && status === "outgoing")
    || (args.friend_action === "remove" && status === "friend")) {
    relationship = undefined;
    return true;
  }
  return false;
}

async function device(url, viewport) {
  const context = await browser.newContext({viewport, locale: "zh-TW", reducedMotion: "reduce", serviceWorkers: "block"});
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/cloud-save-config.json", route => route.fulfill({json: {
    supabaseUrl: new URL("friend-api/", url).href, publishableKey: "sb_publishable_test",
    friendsEnabled: true,
  }}));
  await page.route("**/friend-api/**", async route => {
    const request = route.request();
    const target = new URL(request.url());
    const data = request.postDataJSON();
    if (target.pathname.endsWith("/token")) {
      const account = [alice, bob].find(player => player.email === data.email);
      assert.ok(account);
      return route.fulfill({json: {
        access_token: account.token, refresh_token: "fixture-refresh-token", expires_in: 3600,
        user: {id: account.id, email: account.email, aud: "authenticated", app_metadata: {}, user_metadata: {}},
      }});
    }
    const account = [alice, bob].find(player => "Bearer " + player.token === request.headers().authorization);
    assert.ok(account);
    if (target.pathname.endsWith("/ro_player_profiles")) {
      assert.equal(target.searchParams.get("owner_id"), "eq." + account.id);
      return route.fulfill({json: [{handle: account.handle}]});
    }
    if (target.pathname.endsWith("/ro_cloud_saves")) return route.fulfill({json: []});
    const [rpc, name] = target.pathname.split("/").slice(-2);
    assert.equal(rpc, "rpc");
    return route.fulfill({json: answerRpc(name, account, data)});
  });
  await page.goto(url, {waitUntil: "domcontentloaded"});
  await page.locator("#sp-play.ready").click({timeout: 120000});
  await page.locator("#save-friends").waitFor();
  return page;
}

async function signIn(page, account) {
  await page.locator("#save-friends").click();
  const friends = page.locator("#game-friends");
  await friends.getByText(/登入後即可加好友|Sign in to add friends/).waitFor();
  await friends.locator("#friends-account").click();
  const cloud = page.locator("#cloud-save");
  await cloud.locator('input[name="email"]').fill(account.email);
  await cloud.locator('input[name="password"]').fill("fixture-password");
  await cloud.locator('input[name="password"]').press("Enter");
  await cloud.getByRole("button", {name: /^(好友|Friends)$/}).click();
  await friends.locator("#friends-owner-id").getByText(account.handle, {exact: false}).waitFor();
  return friends;
}

const search = (panel, handle) => panel.locator("#friends-player-id").fill(handle)
  .then(() => panel.locator("#friends-player-id").press("Enter"));
const locate = (panel, handle) => panel.locator("#friends-lists li").filter({hasText: handle});

try {
  const url = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Local server timed out")), 10000);
    server.once("error", reject);
    server.stdout.on("data", chunk => {
      const address = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (address) {
        clearTimeout(timeout);
        resolve(address[0]);
      }
    });
  });
  browser = await chromium.launch({
    ...(existsSync(chrome) ? {executablePath: chrome} : {}),
    args: ["--enable-unsafe-swiftshader"],
  });
  const source = await device(url, {width: 1280, height: 900});
  const a = await signIn(source, alice);
  await search(a, "BOB_HERO");
  await a.locator("#friends-lookup").getByText(bob.handle, {exact: true}).waitFor();
  await a.getByRole("button", {name: /送出好友邀請|Send request/}).click();
  await locate(a, bob.handle).getByRole("button", {name: /取消|Cancel/}).waitFor();
  const recipient = await device(url, {width: 390, height: 640});
  const b = await signIn(recipient, bob);
  await locate(b, alice.handle).getByRole("button", {name: /拒絕|Decline/}).click();
  await b.getByText(/已拒絕邀請|Request declined/).waitFor();
  await a.locator("#friends-refresh").click();
  await locate(a, bob.handle).waitFor({state: "hidden"});
  await search(a, bob.handle);
  await a.getByRole("button", {name: /送出好友邀請|Send request/}).click();
  await locate(a, bob.handle).waitFor();
  await b.locator("#friends-refresh").click();
  await locate(b, alice.handle).getByRole("button", {name: /接受|Accept/}).click();
  await b.getByText(/已加為好友|Friend added/).waitFor();
  await a.locator("#friends-refresh").click();
  await locate(a, bob.handle).getByRole("button", {name: /移除好友|Remove friend/}).waitFor();

  await recipient.reload({waitUntil: "domcontentloaded"});
  await recipient.locator("#sp-play.ready").click({timeout: 120000});
  await recipient.locator("#save-friends").click();
  await locate(b, alice.handle).getByRole("button", {name: /移除好友|Remove friend/}).click();
  assert.equal(relationship.accepted, true);
  await locate(b, alice.handle).getByRole("button", {name: /確認移除|Confirm removal/}).click();
  await b.getByText(/已移除好友|Friend removed/).waitFor();
  await a.locator("#friends-refresh").click();
  await locate(a, bob.handle).waitFor({state: "hidden"});
  assert.deepEqual(errors, []);
  console.log("Game friends passed guest sign-in, exact player ID, request, decline, accept, reload and removal in two browser contexts.");
} finally {
  await browser?.close();
  server.kill();
}
