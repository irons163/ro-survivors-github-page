import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWorldBoss } from "../server/world-boss.mjs";
import { createPartyServer } from "../server/party-server.mjs";
import {
  WORLD_BOSS_MAX_POINTS_PER_SEC, WORLD_BOSS_RESERVE, WORLD_BOSS_RUN_SECS, WORLD_BOSS_FEED_KEEP, WORLD_BOSS_FEED_SHOWN, WORLD_BOSS_PLAYER_SHARE, WORLD_BOSS_OVERFLOW_RATE, worldBossWindow,
  worldBossPhase, worldBossPoints, worldBossPoolTake, nextWorldBossPool, validWorldBossRequest,
} from "../ro-survivors-frontend-2026-12-02/standalone-world-boss-protocol.js";
import {
  createWorldBossRun, worldBossPlayerId, worldBossPanelHtml, armWorldBossRun, disarmWorldBossRun, claimWorldBossRun,
  worldBossFeedReader, worldBossFeedText, worldBossResultHtml,
} from "../ro-survivors-frontend-2026-12-02/standalone-world-boss.js";

// 2026-12-11 12:30 Taiwan time is 04:30 UTC.
const NOON = Date.UTC(2026, 11, 11, 4, 30);
const PID = "player-aaaaaaaaaaaa", OTHER = "player-bbbbbbbbbbbb", KEY = `anon:${PID}`;
// A player's standing without the results they can claim (tested on their own).
const mine = me => { const { results, ...rest } = me ?? {}; return rest; };
// A report as the service sees it, after the HTTP layer resolved the player key.
const report = (id, run, seq, points, name = "測試") => ({ key: `anon:${id}`, name, job: "knight", run, seq, points });
const ask = (id, run, seq, points, name = "測試") => ({ kind: "anon", id, name, job: "knight", run, seq, points });

test("events open at 12:30 and 21:00 Taiwan time for an hour", () => {
  assert.equal(worldBossWindow(NOON - 1).current, null);
  assert.equal(worldBossWindow(NOON - 1).next.startsAt, NOON);
  assert.deepEqual(worldBossWindow(NOON + 59 * 6e4).current, { id: "202612111230", startsAt: NOON, endsAt: NOON + 36e5 });
  assert.equal(worldBossWindow(NOON + 36e5).current, null);
  assert.equal(worldBossWindow(NOON + 36e5).next.startsAt, NOON + 8.5 * 36e5);
  // After 21:00 the next one is tomorrow's 12:30.
  assert.equal(worldBossWindow(NOON + 10 * 36e5).next.startsAt, NOON + 24 * 36e5);
});

test("phases, points and the next pool follow the design", () => {
  assert.deepEqual([1, .67, .66, .34, .33, 0].map(worldBossPhase), [1, 1, 2, 2, 3, 3]);
  assert.equal(worldBossPoints(500, 1000), 500);
  assert.equal(worldBossPoints(-5, 1000), 0);
  assert.equal(nextWorldBossPool(100000, { result: "defeated", minutes: 20, share: 0 }), 125000);
  assert.equal(nextWorldBossPool(100000, { result: "defeated", minutes: 45, share: 0 }), 100000);
  assert.equal(nextWorldBossPool(100000, { result: "escaped", minutes: 60, share: .1 }), 90000);
  assert.equal(nextWorldBossPool(100000, { result: "escaped", minutes: 60, share: .6 }), 80000);
  assert.equal(validWorldBossRequest({ kind: "anon", id: "short" }), null);
  assert.equal(validWorldBossRequest({ kind: "guest", id: PID }), null);
  assert.equal(validWorldBossRequest(ask(PID, "run-0001", 0, 5)), null);
  assert.equal(validWorldBossRequest(ask(PID, "run-0001", 1, -1)), null);
  assert.equal(validWorldBossRequest({ ...ask(PID, "run-0001", 1, 5), name: "<>" }), null);
  assert.deepEqual(validWorldBossRequest({ kind: "anon", id: PID, name: "A<b>c", job: "knight" }), { kind: "anon", id: PID, name: "Abc", job: "knight" });
});

test("reports take points off one shared pool, once per sequence number, within one bucket per player", () => {
  let at = NOON + 6e4;
  const boss = createWorldBoss({ now: () => at, firstPool: 50000 });
  assert.equal(boss.view().active, true);
  assert.equal(boss.view().event.left, 50000);
  assert.deepEqual(boss.report(report(PID, "run-0001", 1, 300)), { accepted: 300, pooled: 300, reason: "ok" });
  // A resent report is acknowledged but not counted again.
  assert.equal(boss.report(report(PID, "run-0001", 1, 300)).reason, "duplicate");
  // The reserve is used up, then refills at the per-second rate.
  assert.deepEqual(boss.report(report(PID, "run-0001", 2, 1e6)), { accepted: WORLD_BOSS_RESERVE - 300, pooled: WORLD_BOSS_RESERVE - 300, reason: "capped" });
  at += 5000;
  assert.equal(boss.report(report(PID, "run-0001", 3, 1e6)).accepted, 5 * WORLD_BOSS_MAX_POINTS_PER_SEC);
  boss.report(report(OTHER, "run-0002", 1, 200, "第二"));
  const view = boss.view(KEY);
  const own = WORLD_BOSS_RESERVE + 5 * WORLD_BOSS_MAX_POINTS_PER_SEC;
  assert.equal(view.event.left, 50000 - own - 200);
  assert.deepEqual(mine(view.me), { points: own, pooled: own, rank: 1 });
  assert.deepEqual(view.event.top.map(row => row.name), ["測試", "第二"]);
  assert.equal(view.event.players, 2);
  assert.equal(view.event.phase, worldBossPhase(view.event.share));
});

test("extra tabs add no speed: a newer run takes over and the older one stops counting", () => {
  let at = NOON + 6e4;
  const boss = createWorldBoss({ now: () => at, firstPool: 50000 });
  assert.equal(boss.report(report(PID, "tab-one-01", 1, 400)).accepted, 400);
  // The second tab shares the same bucket and becomes the counting run.
  assert.deepEqual(boss.report(report(PID, "tab-two-02", 1, 1e6)), { accepted: WORLD_BOSS_RESERVE - 400, pooled: WORLD_BOSS_RESERVE - 400, reason: "capped" });
  at += 2000;
  assert.deepEqual(boss.report(report(PID, "tab-one-01", 2, 100)), { accepted: 0, pooled: 0, reason: "replaced" });
  assert.equal(boss.report(report(PID, "tab-two-02", 2, 100)).accepted, 100);
  assert.equal(boss.view(KEY).me.points, WORLD_BOSS_RESERVE + 100);
});

test("beyond a tenth of the pool a player's points rank in full but take a quarter off the pool", () => {
  assert.equal(worldBossPoolTake(100, 0, 1000, 1000), 100);
  assert.equal(worldBossPoolTake(100, 50, 1000, 1000), 50 + 50 * WORLD_BOSS_OVERFLOW_RATE);
  assert.equal(worldBossPoolTake(100, 200, 1000, 1000), 100 * WORLD_BOSS_OVERFLOW_RATE);
  assert.equal(worldBossPoolTake(100, 0, 1000, 30), 30);
  let at = NOON + 6e4;
  const boss = createWorldBoss({ now: () => at, firstPool: 5000 });
  const result = boss.report(report(PID, "run-0001", 1, 800));
  const ceiling = 5000 * WORLD_BOSS_PLAYER_SHARE;
  assert.deepEqual(result, { accepted: 800, pooled: ceiling + (800 - ceiling) * WORLD_BOSS_OVERFLOW_RATE, reason: "ceiling" });
  assert.deepEqual(mine(boss.view(KEY).me), { points: 800, pooled: 575, rank: 1 });
  assert.equal(boss.view().event.left, 5000 - 575);
});

test("emptying the pool defeats the queen for everyone and records the last hit", () => {
  let at = NOON + 6e4;
  const logs = [];
  const boss = createWorldBoss({ now: () => at, firstPool: 1000, log: line => logs.push(line) });
  boss.report(report(PID, "run-0001", 1, 100));
  for (let i = 0; i < 20 && !boss.view().event.result; i++) {
    at += 10000;
    boss.report(report(`player-${String(i).padStart(14, "0")}`, `run-last-${i}`, 1, 100, "最後"));
  }
  const view = boss.view();
  assert.equal(view.active, false);
  assert.equal(view.event.result, "defeated");
  assert.deepEqual(view.event.lastHit, { name: "最後", job: "knight" });
  assert.equal(boss.report(report(PID, "run-0001", 2, 10)).reason, "closed");
  // Beaten within half an hour: the next queen is tougher.
  assert.equal(boss.pool, 1300);
  assert.ok(logs.some(line => line.includes("defeated")));
});

test("an event that runs out of time ends with the queen escaping, and the next one opens fresh", () => {
  let at = NOON + 6e4;
  const boss = createWorldBoss({ now: () => at, firstPool: 10000 });
  boss.report(report(PID, "run-0001", 1, 500));
  at = NOON + 36e5 + 1000;
  const view = boss.view(KEY);
  assert.equal(view.active, false);
  assert.equal(view.event.result, "escaped");
  assert.deepEqual(mine(view.me), { points: 500, pooled: 500, rank: 1 });
  assert.equal(boss.pool, 8000);
  at = NOON + 8.5 * 36e5 + 1000;
  const evening = boss.view(KEY);
  assert.equal(evening.active, true);
  assert.equal(evening.event.max, 8000);
  assert.deepEqual(mine(evening.me), { points: 0, pooled: 0, rank: null });
});

test("an anonymous player linked to an account keeps their points, and the old id counts for the account", () => {
  let at = NOON + 6e4;
  const boss = createWorldBoss({ now: () => at, firstPool: 50000 });
  boss.report(report(PID, "run-0001", 1, 300));
  boss.report({ ...report(PID, "run-0009", 1, 200), key: "account:42" });
  assert.equal(boss.link(KEY, "account:42"), true);
  assert.deepEqual(mine(boss.view("account:42").me), { points: 500, pooled: 500, rank: 1 });
  assert.equal(boss.view().event.players, 1);
  at += 5000;
  assert.equal(boss.report(report(PID, "run-0010", 1, 100)).accepted, 100);
  assert.equal(boss.view(KEY).me.points, 600);
  assert.equal(boss.link("account:42", "account:42"), false);
});

test("the snapshot restores the event, pool, players and links after a restart", () => {
  const folder = mkdtempSync(join(tmpdir(), "world-boss-")), file = join(folder, "state.json");
  try {
    let at = NOON + 6e4;
    const first = createWorldBoss({ now: () => at, firstPool: 50000, file });
    first.report(report(PID, "run-0001", 1, 400));
    first.link("anon:someone-else-00000", "account:7");
    first.save();
    const saved = JSON.parse(readFileSync(file, "utf8"));
    assert.equal(saved.v, 2);
    assert.equal(saved.event.left, 49600);
    at += 5000;
    const second = createWorldBoss({ now: () => at, firstPool: 50000, file });
    assert.equal(second.view(KEY).event.left, 49600);
    assert.deepEqual(mine(second.view(KEY).me), { points: 400, pooled: 400, rank: 1 });
    // The same report number from before the restart still counts once.
    assert.equal(second.report(report(PID, "run-0001", 1, 400)).accepted, 0);
    second.report({ ...report("someone-else-00000", "run-0002", 1, 50) });
    assert.equal(second.view("account:7").me.points, 50);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

test("shutdown drains an in-flight world boss report before saving its final snapshot", async () => {
  const folder=mkdtempSync(join(tmpdir(),"world-boss-drain-")),file=join(folder,"world-boss.json");
  const options={now:()=>NOON+60000,firstPool:3000,file};
  let entered,release,closing;
  const pending=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
  const app=createPartyServer({worldBoss:createWorldBoss(options),worldBossIdentity:async()=>{entered();await gate;return KEY;}}),base=await app.listen();
  try {
    const response=fetch(`${base}/world-boss`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(ask(PID,"shutdown-run-0001",1,123)),signal:AbortSignal.timeout(5000)}).then(r=>r.json());
    await pending;closing=app.close();release();await response;await closing;
    assert.equal(createWorldBoss(options).view(KEY).me.points,123);
  } finally {release();await (closing??app.close());rmSync(folder,{recursive:true,force:true});}
});

test("the battle service answers world boss status and reports over HTTP", async () => {
  let at = NOON + 6e4;
  const app = createPartyServer({ worldBoss: createWorldBoss({ now: () => at, firstPool: 3000 }), now: () => at });
  const base = await app.listen();
  try {
    const health = await (await fetch(`${base}/health`)).json();
    assert.equal(health.worldBoss, true);
    const publicView = await (await fetch(`${base}/world-boss`)).json();
    assert.equal(publicView.event.left, 3000);
    assert.equal(publicView.me, null);
    const post = body => fetch(`${base}/world-boss`, { method: "POST", headers: { "content-type": "application/json", origin: "http://127.0.0.1:8765" }, body: JSON.stringify(body) });
    const answer = await post(ask(PID, "run-0001", 1, 250));
    assert.equal(answer.status, 200);
    assert.equal(answer.headers.get("access-control-allow-origin"), "http://127.0.0.1:8765");
    const view = await answer.json();
    assert.deepEqual(view.report, { accepted: 250, pooled: 250, reason: "ok" });
    assert.deepEqual(mine(view.me), { points: 250, pooled: 250, rank: 1 });
    assert.equal((await post({ kind: "anon", id: "bad" })).status, 400);
    // Account ids are a valid format but need a login this service does not have yet.
    assert.equal((await post({ kind: "account", id: PID, name: "測試" })).status, 401);
    const blocked = await fetch(`${base}/world-boss`, { method: "POST", headers: { origin: "https://evil.example" }, body: "{}" });
    assert.equal(blocked.status, 403);
  } finally { await app.close(); }
  // Without a world boss the route is missing, and health says so.
  const plain = createPartyServer();
  const plainBase = await plain.listen();
  try {
    assert.equal((await fetch(`${plainBase}/world-boss`)).status, 404);
    assert.equal((await (await fetch(`${plainBase}/health`)).json()).worldBoss, false);
  } finally { await plain.close(); }
});

test("a browser run batches points and resends an unanswered report with the same number", async () => {
  let at = NOON + 6e4, fail = true;
  const boss = createWorldBoss({ now: () => at, firstPool: 5000 });
  const sent = [];
  const fetchImpl = async (url, { body }) => {
    const value = JSON.parse(body);
    sent.push(value);
    if (fail) throw new Error("offline");
    const asked = validWorldBossRequest(value), key = `${asked.kind}:${asked.id}`;
    const run = asked.run ? boss.report({ ...asked, key }) : null;
    return { ok: true, status: 200, json: async () => ({ ...boss.view(key), ...run ? { report: run } : {} }) };
  };
  const random = { getRandomValues: array => array.fill(7) };
  const run = createWorldBossRun({ endpoint: "http://127.0.0.1/world-boss", pid: PID, name: "測試", job: "knight", view: boss.view(KEY), fetchImpl, random });
  assert.equal(run.open(), true);
  run.add(100); run.add(50);
  await run.flush();
  assert.equal(run.failures, 1);
  fail = false;
  run.add(25);
  await run.flush();
  // The failed batch went again as report 1; the later points wait for report 2.
  assert.deepEqual(sent.map(body => [body.seq, body.points]), [[1, 150], [1, 150]]);
  await run.flush();
  assert.deepEqual(sent.at(-1).seq, 2);
  assert.equal(run.state.me.points, 175);
  assert.equal(run.earned, 175);
  assert.equal(run.share(), (5000 - 175) / 5000);
  // Another tab of the same player takes over; this run learns it no longer counts.
  boss.report(report(PID, "other-tab-01", 1, 10));
  run.add(5); await run.flush();
  assert.equal(run.replaced, true);
  // A practice entry disarms; a world entry is claimed by the next battle only once.
  armWorldBossRun(run); disarmWorldBossRun();
  assert.equal(claimWorldBossRun({}), null);
  armWorldBossRun(run);
  const game = {};
  assert.equal(claimWorldBossRun(game), run);
  assert.equal(run.game, game);
  assert.equal(claimWorldBossRun({}), null);
});

test("the player id is kept per browser profile and the panel escapes names", () => {
  const store = new Map(), storage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  const random = { getRandomValues: array => array.fill(9) };
  const pid = worldBossPlayerId(storage, random);
  assert.match(pid, /^[A-Za-z0-9_-]{16,40}$/);
  assert.equal(worldBossPlayerId(storage, { getRandomValues: () => { throw Error("not again"); } }), pid);
  const text = (es, en, zh) => zh, escape = value => value.replace(/</g, "&lt;");
  const boss = createWorldBoss({ now: () => NOON + 6e4, firstPool: 5000 });
  boss.report(report(PID, "run-0001", 1, 100, "<b>"));
  const html = worldBossPanelHtml(boss.view(KEY), { text, escape, now: NOON + 6e4 });
  assert.match(html, /蟻后出現中/);
  assert.match(html, /&lt;b>/);
  assert.doesNotMatch(html, /<b><b>/);
  assert.match(worldBossPanelHtml(null, { text, escape }), /無法連線/);
});

test("a world run lasts five minutes from the queen's arrival, and reports may say how often she burrowed", () => {
  assert.equal(WORLD_BOSS_RUN_SECS, 300);
  assert.equal(validWorldBossRequest(ask(PID, "run-0001", 1, 5)).burrows, 0);
  assert.equal(validWorldBossRequest({ ...ask(PID, "run-0001", 1, 1400), burrows: 1 }).burrows, 1);
  assert.equal(validWorldBossRequest({ ...ask(PID, "run-0001", 1, 1400), burrows: 4 }), null);
  assert.equal(validWorldBossRequest({ ...ask(PID, "run-0001", 1, 1400), burrows: 1.5 }), null);
});

test("the event feed tells everyone who joined, who made her burrow, the phases, the last stretch and the last hit", () => {
  let at = NOON + 6e4;
  const boss = createWorldBoss({ now: () => at, firstPool: 3000 });
  boss.report(report(PID, "run-0001", 1, 100, "甲"));
  // A burrow needs at least the burrow bonus in accepted points.
  boss.report({ ...report(OTHER, "run-0002", 1, 50, "乙"), burrows: 2 });
  at += 10000;
  boss.report({ ...report(OTHER, "run-0002", 2, 1200, "乙"), burrows: 1 });
  const types = view => view.event.feed.map(entry => entry.type);
  // 3000 → 2700 (乙's own 300 counts in full, the rest at a quarter): still phase one.
  assert.deepEqual(types(boss.view()), ["join", "join", "burrow"]);
  const burrow = boss.view(KEY).event.feed.at(-1);
  assert.deepEqual({ name: burrow.name, count: burrow.count, mine: burrow.mine }, { name: "乙", count: 1, mine: false });
  assert.equal(boss.view(`anon:${OTHER}`).event.feed.at(-1).mine, true);
  // Keys never leave the service; the public view has no "mine" at all.
  assert.ok(boss.view().event.feed.every(entry => !("key" in entry) && !("mine" in entry)));
  for (let i = 0; !boss.view().event.result && i < 40; i++) {
    at += 10000;
    boss.report(report(`player-${String(i).padStart(14, "0")}`, `run-many-${i}`, 1, 300, `玩家${i}`));
  }
  const feed = boss.view().event.feed;
  assert.equal(feed.filter(entry => entry.type === "phase").map(entry => entry.phase).join(), "2,3");
  assert.equal(feed.filter(entry => entry.type === "low").length, 1);
  assert.equal(feed.at(-1).type, "defeated");
  assert.equal(feed.at(-1).name, boss.view().event.lastHit.name);
  assert.ok(feed.length <= WORLD_BOSS_FEED_SHOWN);
  assert.ok(feed.every((entry, index) => index === 0 || entry.id > feed[index - 1].id));
});

test("an event that runs out says so in the feed, the feed stays short and survives a restart", () => {
  const folder = mkdtempSync(join(tmpdir(), "world-boss-feed-")), file = join(folder, "state.json");
  try {
    let at = NOON + 6e4;
    const boss = createWorldBoss({ now: () => at, firstPool: 1e6, file });
    for (let i = 0; i < WORLD_BOSS_FEED_KEEP + 10; i++) boss.report(report(`player-${String(i).padStart(14, "0")}`, `run-feed-${i}`, 1, 1, `玩家${i}`));
    boss.save();
    assert.equal(JSON.parse(readFileSync(file, "utf8")).event.feed.length, WORLD_BOSS_FEED_KEEP);
    at += 1000;
    const again = createWorldBoss({ now: () => at, firstPool: 1e6, file });
    assert.equal(again.view().event.feed.at(-1).name, `玩家${WORLD_BOSS_FEED_KEEP + 9}`);
    at = NOON + 36e5 + 1000;
    assert.equal(again.view().event.feed.at(-1).type, "escaped");
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

test("the battle shows only feed entries that are new and not the player's own", () => {
  const text = (es, en, zh) => zh, read = worldBossFeedReader();
  const state = feed => ({ event: { feed } });
  assert.deepEqual(read(state([{ id: 1, type: "join", name: "舊" }])), []);
  const fresh = read(state([{ id: 1, type: "join", name: "舊" }, { id: 2, type: "burrow", name: "乙", count: 1 },
    { id: 3, type: "burrow", name: "我", mine: true }, { id: 4, type: "phase", phase: 3 }]));
  assert.deepEqual(fresh.map(entry => entry.id), [2, 4]);
  assert.deepEqual(read(state([{ id: 4, type: "phase", phase: 3 }])), []);
  assert.equal(worldBossFeedText(fresh[0], text), "乙 讓蟻后鑽回地底");
  assert.equal(worldBossFeedText({ type: "burrow", name: "乙", count: 2 }, text), "乙 讓蟻后鑽回地底 ×2");
  assert.equal(worldBossFeedText(fresh[1], text), "全服蟻后進入狂怒！");
  assert.equal(worldBossFeedText({ type: "phase", phase: 2 }, text), "全服蟻后進入產卵期！");
  assert.equal(worldBossFeedText({ type: "low" }, text), "全服蟻后只剩 10%！");
  assert.equal(worldBossFeedText({ type: "defeated", name: "丙" }, text), "丙 給了最後一擊，蟻后倒下了！");
  assert.equal(worldBossFeedText({ type: "someday" }, text), null);
});

test("a run sends its burrows with its points, settles its last report and shows its result", async () => {
  let at = NOON + 6e4;
  const boss = createWorldBoss({ now: () => at, firstPool: 50000 });
  boss.report(report(OTHER, "run-0002", 1, 900, "乙"));
  const sent = [];
  let release;
  const fetchImpl = async (url, { body }) => {
    const value = JSON.parse(body);
    sent.push(value);
    if (value.seq === 1) await new Promise(resolve => { release = resolve; });
    const asked = validWorldBossRequest(value), key = `${asked.kind}:${asked.id}`;
    const result = asked.run ? boss.report({ ...asked, key }) : null;
    return { ok: true, status: 200, json: async () => ({ ...boss.view(key), ...result ? { report: result } : {} }) };
  };
  const random = { getRandomValues: array => array.fill(3) };
  const run = createWorldBossRun({ endpoint: "http://127.0.0.1/world-boss", pid: PID, name: "測試", job: "knight", view: boss.view(KEY), fetchImpl, random });
  run.add(600); run.add(200); run.burrow();
  const first = run.flush();
  // A report is in flight: flushing again waits for it instead of sending another.
  assert.equal(run.flush(), first);
  run.add(150);
  const settled = run.settle();
  await new Promise(resolve => setImmediate(resolve));
  release();
  await settled;
  assert.deepEqual(sent.map(body => [body.seq, body.points, body.burrows]), [[1, 800, 1], [2, 150, undefined]]);
  assert.equal(run.state.me.points, 950);
  assert.equal(boss.view().event.feed.filter(entry => entry.type === "burrow").length, 1);
  run.ended = "time";
  const text = (es, en, zh) => zh;
  const html = worldBossResultHtml(run, text);
  assert.match(html, /本場時間到/);
  assert.match(html, /本場討伐點<\/span><b>950/);
  assert.match(html, /累積討伐點<\/span><b>950/);
  assert.match(html, /目前名次<\/span><b>#1 \/ 2/);
  run.ended = "escaped";
  assert.match(worldBossResultHtml(run, text), /討伐時間結束/);
});

test("a run belongs to its event: once a newer one opens, it counts as escaped and sends nothing more", async () => {
  let at = NOON + 6e4;
  const boss = createWorldBoss({ now: () => at, times: "always", minutes: 60, firstPool: 50000 });
  const sent = [];
  const fetchImpl = async (url, { body }) => {
    const value = JSON.parse(body);
    sent.push(value);
    const asked = validWorldBossRequest(value), key = `${asked.kind}:${asked.id}`;
    const result = asked.run ? boss.report({ ...asked, key }) : null;
    return { ok: true, status: 200, json: async () => ({ ...boss.view(key), ...result ? { report: result } : {} }) };
  };
  const run = createWorldBossRun({ endpoint: "http://127.0.0.1/world-boss", pid: PID, name: "測試", job: "knight", view: boss.view(KEY), fetchImpl,
    random: { getRandomValues: array => array.fill(5) } });
  assert.equal(run.over(), null);
  at += 36e5;
  await run.flush();
  assert.notEqual(run.state.event.id, run.eventId);
  assert.equal(run.over(), "escaped");
  assert.equal(run.open(), false);
  run.add(300);
  await run.flush();
  assert.ok(sent.every(body => body.run === undefined));
  assert.equal(boss.view(KEY).me.points, 0);
});

test("a party may hunt the world boss: its trip is always world: 1 at the standard difficulty, and practice stays solo", async () => {
  const { validatePartyTrip, PARTY_WORLD_BOSS_STAGE, PARTY_STAGES } = await import("../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js");
  assert.equal(PARTY_WORLD_BOSS_STAGE, "ant_nest");
  // Not an expedition stage: the map picker and quick party never offer it.
  assert.equal(PARTY_STAGES.includes("ant_nest"), false);
  assert.deepEqual(validatePartyTrip({ stage: "ant_nest", diff: { world: 1, bank: 1 } }),
    { stage: "ant_nest", diff: { count: 1, damage: 1, hp: 1, speed: 1, events: 1, pace: 1, world: 1, bank: 1 } });
  // Harder settings, speed and checks are dropped: everyone's queen is the same.
  assert.deepEqual(validatePartyTrip({ stage: "ant_nest", diff: { world: 1, count: 3, hp: 2, pace: 3, easy: 1, bossUp: 1 } }).diff,
    { count: 1, damage: 1, hp: 1, speed: 1, events: 1, pace: 1, world: 1 });
  assert.equal(validatePartyTrip({ stage: "ant_nest", diff: { count: 1, damage: 1, hp: 1, speed: 1, events: 1 } }), null);
  assert.equal(validatePartyTrip({ stage: "ant_nest", diff: { world: 1, bank: 2 } }), null);
  assert.equal(validatePartyTrip({ stage: "ant_nest" }), null);
  // Other stages ignore the flag.
  assert.equal(validatePartyTrip({ stage: "labyrinth", diff: { count: 1, damage: 1, hp: 1, speed: 1, events: 1, world: 1 } }).diff.world, undefined);
});

test("the service announces the coming event ten minutes ahead, its opening, and the feed entries the south gate shows", () => {
  let at = NOON - 15 * 6e4;
  const boss = createWorldBoss({ now: () => at, firstPool: 3000 });
  const heard = [];
  const stop = boss.subscribe((type, data) => heard.push(type === "feed" ? data.type : type));
  boss.tick();
  assert.deepEqual(heard, []);
  at = NOON - 10 * 6e4; boss.tick(); boss.tick();
  assert.deepEqual(heard, ["soon"]);
  at = NOON + 1000; boss.tick();
  assert.deepEqual(heard, ["soon", "open"]);
  // Joins and burrows stay in the feed; phases, the last tenth and the end are announced.
  for (let i = 0; i < 12 && !boss.view().event.result; i++)
    boss.report({ key: `anon:player-${String(i).padStart(14, "0")}`, name: `P${i}`, job: "knight", run: `run-ann-${i}`, seq: 1, points: 1000, burrows: 1 });
  assert.deepEqual(heard.slice(2), ["phase", "phase", "low", "defeated"]);
  stop();
  boss.tick(NOON + 2 * 36e5);
  assert.equal(heard.length, 6);
});

test("the battle service streams the world boss state and its notices to the south gate", async () => {
  const boss = createWorldBoss({ times: "always", minutes: 60, firstPool: 3000 });
  const app = createPartyServer({ worldBoss: boss });
  const base = await app.listen();
  try {
    const response = await fetch(`${base}/world-boss/stream`, { headers: { origin: "http://127.0.0.1:8765" } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "text/event-stream");
    assert.equal(response.headers.get("access-control-allow-origin"), "http://127.0.0.1:8765");
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let text = "", pending = null;
    const until = async (pattern, ms = 3000) => {
      const end = Date.now() + ms;
      while (!pattern.test(text) && Date.now() < end) {
        pending ??= reader.read();
        const result = await Promise.race([pending, new Promise(resolve => setTimeout(() => resolve(null), end - Date.now()))]);
        if (!result) break;
        pending = null;
        if (result.done) break;
        text += decoder.decode(result.value);
      }
      return pattern.test(text);
    };
    assert.ok(await until(/event: state\ndata: \{[^\n]*"active":true/), text);
    // The stream's state is small: no ranking and no feed.
    assert.doesNotMatch(text, /"top"|"feed"/);
    for (let i = 0; i < 6; i++) boss.report({ key: `anon:stream-${String(i).padStart(14, "0")}`, name: `S${i}`, job: "knight", run: `run-str-${i}`, seq: 1, points: 1000 });
    assert.ok(await until(/"type":"low"/), text);
    assert.match(text, /event: notice\ndata: \{"type":"phase"[^\n]*"phase":2/);
    assert.doesNotMatch(text, /"type":"join"/);
    await reader.cancel();
    assert.equal((await fetch(`${base}/world-boss/stream`, { method: "POST" })).status, 404);
    assert.equal((await fetch(`${base}/world-boss/stream`, { headers: { origin: "https://evil.example" } })).status, 403);
  } finally { await app.close(); }
  const plain = createPartyServer(), plainBase = await plain.listen();
  try { assert.equal((await fetch(`${plainBase}/world-boss/stream`)).status, 404); } finally { await plain.close(); }
});

test("the south gate ticker and chat lines read the stream", async () => {
  const { worldBossTickerText, worldBossNoticeText } = await import("../ro-survivors-frontend-2026-12-02/standalone-world-boss.js");
  const zh = (es, en, text) => text, at = NOON + 18 * 6e4;
  const open = { now: at, active: true, next: NOON + 36e5, event: { id: "e", endsAt: NOON + 36e5, max: 1000, left: 650, result: null } };
  assert.equal(worldBossTickerText(open, at, zh), "世界王蟻后出現中！ 65% · 42:00 · 到特殊副本參加");
  assert.match(worldBossTickerText({ ...open, active: false, event: { ...open.event, result: "defeated", left: 0, endedAt: at, lastHit: { name: "甲" } } }, at + 6e4, zh), /全服已擊敗蟻后！ 最後一擊: 甲/);
  // Ten minutes after it ended, and outside the last ten minutes before the next one, it is quiet.
  assert.equal(worldBossTickerText({ ...open, active: false, event: { ...open.event, result: "escaped", endedAt: at } }, at + 11 * 6e4, zh), null);
  assert.equal(worldBossTickerText({ now: at, active: false, next: at + 11 * 6e4, event: null }, at, zh), null);
  assert.match(worldBossTickerText({ now: at, active: false, next: at + 9 * 6e4, event: null }, at, zh), /^世界王蟻后將於 .+ 出現 · 剩 9:00$/);
  assert.match(worldBossNoticeText({ type: "soon", startsAt: NOON }, zh), /^世界王蟻后將於 .+ 出現，到特殊副本參加討伐！$/);
  assert.equal(worldBossNoticeText({ type: "open" }, zh), "世界王蟻后出現了！到特殊副本參加討伐！");
  assert.equal(worldBossNoticeText({ type: "phase", phase: 3 }, zh), "全服蟻后進入狂怒！");
  assert.equal(worldBossNoticeText({ type: "defeated", name: "甲" }, zh), "甲 給了最後一擊，蟻后倒下了！");
});

test("each finished event is settled: ranks, points, top 10%, first place and the last hit, kept for a week and across restarts", () => {
  const folder = mkdtempSync(join(tmpdir(), "world-boss-history-")), file = join(folder, "state.json");
  try {
    let at = NOON + 6e4;
    const boss = createWorldBoss({ now: () => at, firstPool: 3000, file });
    // Eleven players; the twelfth report empties the pool, so P11 lands the last hit.
    for (let i = 0; i < 12 && !boss.view().event.result; i++)
      boss.report(report(`player-${String(i).padStart(14, "0")}`, `run-set-${i}`, 1, i === 0 ? 1000 : 400 + i, `P${i}`));
    const event = boss.view().event;
    assert.equal(event.result, "defeated");
    const results = id => boss.view(`anon:${id}`).me.results;
    const first = results("player-00000000000000")[0];
    assert.deepEqual({ ...first, startsAt: undefined }, { event: event.id, startsAt: undefined, result: "defeated", rank: 1, players: event.players, points: 1000, joined: true, top: true, first: true, lastHit: false });
    const last = boss.view().last;
    assert.equal(last.id, event.id);
    assert.equal(last.lastHit.name, event.lastHit.name);
    assert.equal(last.top[0].name, "P0");
    assert.equal("results" in last || "lastHitKey" in last, false, "keys and all results stay private");
    const hitter = Number(event.lastHit.name.slice(1)), mineLast = results(`player-${String(hitter).padStart(14, "0")}`)[0];
    assert.equal(mineLast.lastHit, true);
    assert.equal(mineLast.joined, false, "under 500 points is not taking part");
    assert.deepEqual(results("nobody-0000000000000"), []);
    assert.equal(boss.view().week[0].name, "P0");
    boss.save();
    // After a restart the results are still there; the next evening's event adds to the week.
    at = NOON + 8.5 * 36e5 + 6e4;
    const again = createWorldBoss({ now: () => at, firstPool: 3000, file });
    assert.equal(again.view("anon:player-00000000000000").me.results[0].event, event.id);
    again.report(report("player-00000000000003", "run-evening", 1, 900, "P3"));
    at = NOON + 9.5 * 36e5 + 6e4; again.tick();
    const week = again.view().week;
    assert.deepEqual(week.slice(0, 2).map(row => [row.name, row.points, row.events]), [["P3", 403 + 900, 2], ["P0", 1000, 1]]);
    // A week later the old event drops out of the week's ranking.
    at = NOON + 8 * 864e5;
    assert.equal(again.view().week.some(row => row.name === "P0"), false);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

test("results are claimed once per event into the account record, and the panel shows the last hunt and the week", async () => {
  const { applyWorldBossResults, worldBossResultsHtml } = await import("../ro-survivors-frontend-2026-12-02/standalone-world-boss.js");
  const zh = (es, en, text) => text;
  const results = [
    { event: "b", startsAt: NOON + 8.5 * 36e5, result: "defeated", rank: 1, players: 40, points: 2400, joined: true, top: true, first: true, lastHit: true },
    { event: "a", startsAt: NOON, result: "escaped", rank: 12, players: 40, points: 300, joined: false, top: false, first: false, lastHit: false },
  ];
  const once = applyWorldBossResults({}, results);
  assert.deepEqual(once.record, { claimed: ["a", "b"], events: 1, wins: 1, top: 1, first: 1, lastHits: 1, best: 1 });
  assert.deepEqual(once.fresh.map(result => result.event), ["b", "a"]);
  const twice = applyWorldBossResults(once.record, results);
  assert.deepEqual(twice, { record: once.record, fresh: [] });
  const html = worldBossResultsHtml(once.fresh, zh);
  assert.match(html, /#1 \/ 40 · 2,400 討伐點 · <span class="wb-mark">第 1 名 · 最後一擊<\/span>/);
  assert.match(html, /#12 \/ 40 · 300 討伐點<br><small>未滿 500 點，不算參與<\/small>/);
  const view = { active: false, now: NOON + 9 * 36e5, next: NOON + 24 * 36e5, event: { id: "b", result: "defeated", share: 0, left: 0, max: 1000, players: 40, top: [], lastHit: { name: "甲" } },
    last: { id: "a", startsAt: NOON, result: "escaped", players: 40, lastHit: null, top: [{ name: "乙", job: "knight", points: 300 }] },
    week: [{ name: "甲", job: "knight", points: 2400, events: 1 }], me: null };
  const panel = worldBossPanelHtml(view, { text: zh, escape: value => value });
  assert.match(panel, /上一場 · .+ · 退回巢穴 · 40 人/);
  assert.match(panel, /本週排行<\/summary><ol class="wb-top"><li><b>甲<\/b>/);
  // The current event is not repeated as the last one.
  assert.doesNotMatch(worldBossPanelHtml({ ...view, last: { ...view.last, id: "b" } }, { text: zh, escape: value => value }), /上一場/);
});

test("appearance points every 30 minutes: a queen appears unless one lives, lives at most a day, and the next pool follows how long she lived", async () => {
  const { worldBossPoint, nextPointWorldBossPool } = await import("../ro-survivors-frontend-2026-12-02/standalone-world-boss-protocol.js");
  // 20:10 Taiwan time: the 20:00 point has no queen yet, so she appears at once.
  const T = Date.UTC(2026, 11, 11, 12, 10);
  assert.deepEqual(worldBossPoint(T), { start: T - 10 * 6e4, next: T + 20 * 6e4 });
  let at = T;
  const boss = createWorldBoss({ now: () => at, every: 30, firstPool: 3000 });
  const heard = [];
  boss.subscribe((type, data) => heard.push(type === "feed" ? data.type : `${type}:${data.event}`));
  let view = boss.view();
  assert.equal(view.active, true);
  assert.equal(view.event.id, "202612112000");
  assert.equal(view.event.endsAt, T - 10 * 6e4 + 864e5);
  assert.equal(view.next, null, "no next appearance while she lives");
  // 21:00 and 21:30 pass while she lives: skipped, the same queen stays.
  at = T + 80 * 6e4;
  assert.equal(boss.view().event.id, "202612112000");
  // Killed at 21:35: the next one waits for 22:00, announced at 21:50.
  at = T + 85 * 6e4;
  for (let i = 0; i < 12 && !boss.view().event.result; i++) boss.report(report(`player-${String(i).padStart(14, "0")}`, `run-pt-${i}`, 1, 1000, `P${i}`));
  view = boss.view();
  assert.equal(view.event.result, "defeated");
  assert.equal(view.next, T + 110 * 6e4);
  // Lived 95 minutes: neither quick nor slow, so the same pool.
  assert.equal(boss.pool, 3000);
  at = T + 99 * 6e4; boss.tick();
  assert.ok(!heard.includes("soon:202612112200"));
  at = T + 100 * 6e4; boss.tick();
  assert.ok(heard.includes("soon:202612112200"));
  at = T + 110 * 6e4;
  view = boss.view();
  assert.equal(view.event.id, "202612112200");
  assert.equal(view.event.result, null);
  // Nobody fights her for a day: she escapes at 22:00. That point was still hers, so the
  // next one comes at 22:30, at half strength.
  at = T + 110 * 6e4 + 864e5 + 6e4;
  view = boss.view();
  assert.equal(view.event.result, "escaped");
  assert.equal(view.next, T + 140 * 6e4 + 864e5);
  at = T + 140 * 6e4 + 864e5 + 6e4;
  view = boss.view();
  assert.equal(view.event.id, "202612122230");
  assert.equal(view.event.max, 1500);
  assert.equal(boss.view(KEY).me.results.length, 0);
  assert.deepEqual(heard.filter(entry => entry.startsWith("open")), ["open:202612112000", "open:202612112200", "open:202612122230"]);
  assert.ok(heard.includes("escaped"));
  // How long she lived sets the next pool: quick, ordinary, slow, unfinished.
  assert.equal(nextPointWorldBossPool(10000, { result: "defeated", minutes: 25, share: 0 }), 12500);
  assert.equal(nextPointWorldBossPool(10000, { result: "defeated", minutes: 120, share: 0 }), 10000);
  assert.equal(nextPointWorldBossPool(10000, { result: "defeated", minutes: 400, share: 0 }), 9000);
  assert.equal(nextPointWorldBossPool(10000, { result: "escaped", minutes: 1440, share: .3 }), 7000);
  assert.equal(nextPointWorldBossPool(10000, { result: "escaped", minutes: 1440, share: .9 }), 5000);
  // Settings that cannot split a day are refused.
  assert.throws(() => createWorldBoss({ every: 7 }), RangeError);
  assert.throws(() => createWorldBoss({ every: 30, lifetime: 10 }), RangeError);
});

test("countdowns show hours once a queen has more than an hour left", async () => {
  const { worldBossTickerText } = await import("../ro-survivors-frontend-2026-12-02/standalone-world-boss.js");
  const zh = (es, en, text) => text, at = NOON;
  const state = { now: at, active: true, next: null, event: { id: "e", endsAt: at + 23 * 36e5 + 5 * 6e4 + 9e3, max: 1000, left: 1000, result: null } };
  assert.equal(worldBossTickerText(state, at, zh), "世界王蟻后出現中！ 100% · 23:05:09 · 到特殊副本參加");
  assert.match(worldBossTickerText({ ...state, event: { ...state.event, endsAt: at + 59 * 6e4 } }, at, zh), / · 59:00 · /);
});

test("settlements stay for 14 days, however many events there were", () => {
  let at = NOON + 6e4;
  const boss = createWorldBoss({ now: () => at, every: 30, lifetime: 30, firstPool: 1000 });
  // Queens that live 30 minutes and are never finished: the point she leaves at is
  // still hers, so one queen an hour, 24 events a day, for 15 days.
  for (let i = 0; i < 15 * 48; i++) { boss.report(report(PID, `run-hist-${i}`, 1, 10)); at += 30 * 6e4; boss.tick(); }
  const results = boss.view(KEY).me.results;
  // Every event of the last 14 days is still claimable (not just the last 14 events).
  assert.ok(results.length >= 14 * 24 - 1 && results.length <= 14 * 24 + 1, results.length);
  // Old ones go when an event ends, so the oldest can be up to one event past the line.
  assert.ok(results.every(result => at - result.startsAt <= 14 * 864e5 + 90 * 6e4));
});

test("the guest mailbox keeps world boss letters once each, newest first", async () => {
  const { createLocalMailbox, MAILBOX_KEPT } = await import("../ro-survivors-frontend-2026-12-02/standalone-mailbox.js");
  const { worldBossLetters } = await import("../ro-survivors-frontend-2026-12-02/standalone-world-boss.js");
  const store = new Map(), storage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  const box = createLocalMailbox(storage, () => 1000);
  const result = { event: "202612121100", startsAt: NOON, result: "defeated", rank: 2, players: 9, points: 4100, joined: true, top: true, first: false, lastHit: true };
  const letters = worldBossLetters([result, { ...result, event: "202612121030", rank: 1, first: true, lastHit: false }], ["蟻穴遠征"]);
  assert.equal(letters[0].key, "world-boss:202612121100");
  assert.equal(letters[0].title.zh, "世界王結算");
  assert.match(letters[0].body.zh, /結果：全服擊敗/);
  assert.match(letters[0].body.zh, /你的名次：#2 \/ 9/);
  assert.match(letters[0].body.zh, /前 10% · 最後一擊/);
  assert.match(letters[0].body.zh, /新成就：蟻穴遠征/);
  assert.doesNotMatch(letters[1].body.zh, /新成就/, "achievements go in the newest letter only");
  assert.match(letters[1].body.en, /1st place/);
  assert.equal(box.add(letters), 2);
  assert.equal(box.add(letters), 0, "a settlement is delivered once");
  assert.equal(box.unread(), 2);
  let view = await box.load();
  // Results come newest first and stay in that order, on top of older letters.
  assert.deepEqual(view.mail.map(letter => letter.key), ["world-boss:202612121100", "world-boss:202612121030"]);
  assert.ok(view.mail.every(letter => Number.isSafeInteger(letter.id) && letter.at === 1000 && !letter.read && !letter.attach));
  await box.markRead();
  assert.equal(box.unread(), 0);
  view = await box.remove(view.mail[0].id);
  assert.equal(view.mail.length, 1);
  await assert.rejects(box.claim(1));
  for (let i = 0; i < MAILBOX_KEPT + 5; i++) box.add([{ key: `k-${i}`, title: { es: "x" }, body: { es: "y" } }]);
  assert.equal((await box.load()).mail.length, MAILBOX_KEPT);
  // A broken store starts empty.
  store.set("ro-survivors.mailbox.v1", "{");
  assert.deepEqual((await createLocalMailbox(storage).load()).mail, []);
});

test("in the single-player game the postman stands only at the south gate and reads the guest mailbox", () => {
  const main = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");
  assert.match(main, /!e\.dev&&!isStandaloneGame\(\)\)\{const l=ce;ce\.addNpc\("postman"/);
  assert.match(main, /\{ id:"postman", sheet:"npc_postman", name:d\("Cartero"\), action:d\("Mirar el correo"\), alert:\(\) => guestMailbox\.unread\(\) > 0,/);
  assert.match(main, /"npc_lantern_girl","npc_postman"\];/);
  assert.match(main, /function C9\(a,src=serverMailbox\)\{/);
  assert.match(main, /if\(guestMailbox\.add\(worldBossLetters\(fresh,unlocked\.map\(x=>d\(x\.name\)\)\)\)\)ce\?\.setNpcAlert\?\.\("postman",!0\);/);
  assert.doesNotMatch(main, /worldBossResultsHtml\(fresh,S\)/, "results arrive as letters, not a dialog");
});
