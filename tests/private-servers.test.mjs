import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {readFileSync} from "node:fs";
import {carryPrefix, compareArrival, departure, findLinks, originLink, readArrival, readLinks, recordArrival, siteURL} from "../ro-survivors-frontend-2026-12-02/save-carry.js";
import {inspectServer, loadServers, privateServers} from "../ro-survivors-frontend-2026-12-02/standalone-town-servers.js";
import {newServers, probeServer} from "../scripts/check-private-servers.mjs";
import {uiText} from "../ro-survivors-frontend-2026-12-02/standalone-pt-br.js";
import {progressDigest} from "../ro-survivors-frontend-2026-12-02/cloud-save-sync.js";

const A = "https://home.example/game/", B = "https://alice.example/ro/";
const makeSave = level => ({format: "ro-survivors-save", version: 1, exportedAt: "2026-12-22T00:00:00.000Z",
  data: {"ro-survivors.characters.v1": level ? [{id: "c1", name: "菲爾", level}] : []}});

function site(url, slot = "") {
  const disk = new Map();
  const storage = {getItem: key => disk.get(key) ?? null, setItem: (key, value) => disk.set(key, value)};
  return {url, slot, storage, save: makeSave(0), play(level) { this.save = makeSave(level); }};
}
const go = (from, to) => departure({site: to.url, slot: from.slot, save: from.save, from: from.url, storage: from.storage});
async function arrive(at, url) {
  const arrival = await readArrival(new URL(url).hash);
  const link = findLinks(arrival, at.storage).find(item => item.slot === at.slot);
  const relation = compareArrival({
    localDigest: await progressDigest(at.save.data), hasLocal: at.save.data["ro-survivors.characters.v1"].length > 0,
    incomingDigest: await progressDigest(arrival.save.data), seen: arrival.seen, link,
  });
  return {arrival, relation,
    async accept() {
      at.save = arrival.save;
      recordArrival({arrival, slot: at.slot, digests: [await progressDigest(at.save.data)], storage: at.storage});
    },
    keep: () => recordArrival({arrival, slot: at.slot, storage: at.storage}),
  };
}

test("the published list is valid and advertises save support", () => {
  const feed = JSON.parse(readFileSync(new URL("../ro-survivors-frontend-2026-12-02/private-servers.json", import.meta.url)));
  assert.equal(feed.saveCarry, 1);
  assert.equal(privateServers(feed).length, feed.servers.length);
});

test("a round trip updates each side without asking about a conflict", async () => {
  const home = site(A), server = site(B);
  home.play(10);
  const first = await arrive(server, await go(home, server));
  assert.equal(first.relation, "empty");
  assert.equal(first.arrival.from, A);
  await first.accept();
  assert.equal(originLink("", server.storage).site, A);
  assert.equal(originLink("", home.storage), null, "the home site has no trip to return from");
  server.play(15);
  const back = await arrive(home, await go(server, home));
  assert.equal(back.relation, "forward");
  await back.accept();
  assert.equal((await arrive(server, await go(home, server))).relation, "same");
  home.play(18);
  const again = await arrive(server, await go(home, server));
  assert.equal(again.relation, "forward");
  await again.accept();
  assert.equal(readLinks(home.storage).length, 1);
  assert.equal(readLinks(server.storage).length, 1);
});

test("newer and diverged progress is never presented as a safe update", async () => {
  const home = site(A), server = site(B);
  home.play(10);
  await (await arrive(server, await go(home, server))).accept();
  server.play(15);
  assert.equal((await arrive(server, await go(home, server))).relation, "behind");
  home.play(11);
  const conflict = await arrive(server, await go(home, server));
  assert.equal(conflict.relation, "conflict");
  conflict.keep();
  assert.equal((await arrive(server, await go(home, server))).relation, "conflict", "a declined save is not shared history");
  assert.equal((await arrive(home, await go(server, home))).relation, "conflict");
  // Home accepts 15, then restores the older 11 from its backup.
  await (await arrive(home, await go(server, home))).accept();
  home.play(10);
  assert.equal((await arrive(server, await go(home, server))).relation, "conflict");
});

test("unknown trips cannot claim to know this side's save", async () => {
  const home = site(A), stranger = site("https://other.example/");
  home.play(10);
  const url = await go(home, site(B));
  const {trip} = await readArrival(new URL(url).hash);
  stranger.play(99);
  const arrival = await readArrival(new URL(await go(stranger, home)).hash);
  const localDigest = await progressDigest(home.save.data);
  for (const forged of [{...arrival, seen: [localDigest]}, {...arrival, trip, seen: [localDigest]}]) {
    const [link] = findLinks(forged, home.storage);
    assert.equal(link, undefined);
    assert.equal(compareArrival({localDigest, hasLocal: true, incomingDigest: "f".repeat(64), seen: forged.seen, link}), "conflict");
  }
});

test("guest and account slots keep separate trips", async () => {
  const guest = site(A), server = site(B);
  const account = {...guest, slot: "account:", save: makeSave(30)};
  guest.play(10);
  const a = await readArrival(new URL(await go(guest, server)).hash);
  const b = await readArrival(new URL(await go(account, server)).hash);
  assert.notEqual(a.trip, b.trip);
  assert.deepEqual(findLinks({from: B, trip: b.trip}, guest.storage).map(link => link.slot), ["account:"]);
});

test("damaged links and unsafe addresses are rejected", async () => {
  const home = site(A);
  home.play(10);
  const {hash} = new URL(await go(home, site(B)));
  await assert.rejects(readArrival(hash.slice(0, -5)));
  await assert.rejects(readArrival(carryPrefix));
  await assert.rejects(readArrival(carryPrefix + "ROS1-AAAA"));
  for (const bad of ["javascript:alert(1)", "http://alice.example/", "https://u:p@alice.example/", "https://alice.example/?a=1", "https://alice.example/#x", "", null, 3])
    assert.equal(siteURL(bad, A), null);
  assert.equal(siteURL("https://alice.example/ro/index.html", A), B);
  assert.equal(siteURL("http://localhost:8000/", A), null);
  assert.equal(siteURL("http://localhost:8000/", "http://127.0.0.1:9000/"), "http://localhost:8000/");
});

test("saves too large for a URL are refused before leaving, without recording a trip", async () => {
  const home = site(A);
  home.play(10);
  home.save.data.noise = randomBytes(900000).toString("base64");
  await assert.rejects(go(home, site(B)), {code: "too-large"});
  assert.deepEqual(readLinks(home.storage), []);
});

test("full or corrupt site storage does not prevent leaving", async () => {
  const home = site(A);
  home.play(10);
  home.storage.setItem = () => { throw new Error("quota"); };
  assert.match(await go(home, site(B)), /^https:\/\/alice\.example\/ro\/#ro-carry=ROS1-/);
  assert.deepEqual(readLinks({getItem: () => "{broken"}), []);
});

test("invalid list entries are skipped and text is bounded", t => {
  t.mock.method(console, "warn", () => {});
  const servers = privateServers({servers: [null, {name: "no url"}, {name: "script", url: "javascript:1"},
    {name: " Alice ", url: B, owner: 5, description: "x".repeat(500)}, {name: "copy", url: B}]}, A);
  assert.deepEqual(servers, [{url: B, name: "Alice", owner: "", description: "x".repeat(120)}]);
});

test("server checks separate old sites from unreachable or blocked ones", async () => {
  const reply = files => async url => {
    const value = files[url.slice(B.length)];
    if (value === undefined) throw Object.assign(new Error("HTTP"), {status: 404});
    if (value instanceof Error) throw value;
    return value;
  };
  const blocked = new TypeError("CORS");
  assert.deepEqual(await inspectServer(B, reply({"private-servers.json": {saveCarry: 1}, "release.json": {version: "2.5.0"}})), {state: "ready", version: "2.5.0"});
  assert.deepEqual(await inspectServer(B, reply({"release.json": {version: "2.4.0"}})), {state: "old", version: "2.4.0"});
  assert.deepEqual(await inspectServer(B, reply({"private-servers.json": blocked, "release.json": blocked})), {state: "unknown", version: null});
});

test("every panel label has a Brazilian Portuguese translation", t => {
  const source = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/standalone-town-servers.js", import.meta.url), "utf8");
  t.after(() => { delete globalThis.document; });
  globalThis.document = {documentElement: {lang: "pt-BR"}};
  const labels = [...source.matchAll(/uiText\("([^"]+)"/g)].map(match => match[1]);
  assert.ok(labels.length > 30);
  for (const label of labels) assert.doesNotMatch(uiText(label), /\p{Script=Han}/u, label);
});

const listed = (name, url) => ({name, url, owner: "", description: ""});
const feedOf = (...servers) => ({saveCarry: 1, servers});

test("published sites read the shared list and fall back to their own copy", async () => {
  const shared = feedOf({name: "shared", url: B}), own = feedOf({name: "own", url: A});
  const asked = [];
  const get = answer => async (url, timeout) => {
    asked.push([new URL(url).host, timeout]);
    if (!String(url).startsWith("https://raw.githubusercontent.com/")) return own;
    if (answer instanceof Error) throw answer;
    return answer;
  };
  assert.deepEqual(await loadServers(A, get(shared)), [listed("shared", B)]);
  assert.ok(asked.some(([host, timeout]) => host === "raw.githubusercontent.com" && timeout === 3000));
  assert.deepEqual(await loadServers(A, get(feedOf())), [], "an emptied list takes sites down everywhere");
  for (const broken of [new Error("timeout"), null, {servers: "x"}]) {
    assert.deepEqual(await loadServers(A, get(broken)), [listed("own", A)]);
  }
  await assert.rejects(loadServers(A, async () => { throw new Error("offline"); }));
});

test("a local game reads only its own list, and a published site can lead back to it", async () => {
  const hosts = [];
  const servers = await loadServers("http://127.0.0.1:8000/", async url => {
    hosts.push(new URL(url).protocol);
    return feedOf({name: "own", url: B});
  });
  assert.deepEqual(servers, [listed("own", B)]);
  assert.deepEqual(hosts, ["file:"]);
  const home = site("http://127.0.0.1:8000/");
  home.play(10);
  assert.equal((await readArrival(new URL(await go(home, site(B))).hash)).from, home.url);
  const other = site("http://alice.example/");
  other.play(10);
  await assert.rejects(readArrival(new URL(await go(other, site(B))).hash));
});

test("the pull request check visits only new sites and refuses a malformed list", t => {
  t.mock.method(console, "warn", () => {});
  const a = {name: "A", url: A}, b = {name: "B", url: B};
  assert.deepEqual(newServers(feedOf(a, b), feedOf(a)).map(server => server.url), [B]);
  assert.deepEqual(newServers(feedOf(a), null).map(server => server.url), [A]);
  for (const bad of [feedOf(a, a), feedOf({name: "", url: A}), feedOf({name: "x", url: "http://localhost:1/"}), {servers: []}, {saveCarry: 1}])
    assert.throws(() => newServers(bad, null));
});

test("a listed site must be online, up to date and readable by other sites", async () => {
  const server = {name: "B", url: B};
  const web = (files, cors = "*") => async url => {
    const value = files[url.slice(B.length)];
    return new Response(JSON.stringify(value ?? null), {status: value === undefined ? 404 : 200,
      headers: cors ? {"access-control-allow-origin": cors} : {}});
  };
  const ready = {"": 1, "private-servers.json": feedOf(), "release.json": {version: "2.9.0"}};
  assert.match(await probeServer(server, web(ready)), /可接收存檔，版本 2\.9\.0/);
  await assert.rejects(probeServer(server, web({"": 1, "release.json": {version: "2.8.0"}})), /不能接收存檔/);
  await assert.rejects(probeServer(server, web({})), /打不開首頁：HTTP 404/);
  await assert.rejects(probeServer(server, async () => { throw new Error("DNS"); }), /打不開首頁/);
  await assert.rejects(probeServer(server, web(ready, null)), /跨來源/);
});
