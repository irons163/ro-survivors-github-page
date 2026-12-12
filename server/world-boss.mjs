import { readFileSync, writeFileSync, renameSync } from "node:fs";
import {
  WORLD_BOSS_FIRST_POOL, WORLD_BOSS_MAX_POINTS_PER_SEC, WORLD_BOSS_RESERVE, WORLD_BOSS_DEFAULT_TIMES,
  WORLD_BOSS_DEFAULT_MINUTES, WORLD_BOSS_LIFETIME_MINUTES, worldBossPoint, nextPointWorldBossPool, WORLD_BOSS_HISTORY_DAYS, WORLD_BOSS_HISTORY_MAX, WORLD_BOSS_WEEK_DAYS, worldBossResultTier, WORLD_BOSS_NOTICE_MINUTES, WORLD_BOSS_NOTICES, WORLD_BOSS_FEED_KEEP, WORLD_BOSS_FEED_SHOWN, WORLD_BOSS_LOW_SHARE, WORLD_BOSS_BURROW_BONUS,
  worldBossShare, worldBossPhase, worldBossWindow, nextWorldBossPool, worldBossPoolTake,
} from "../ro-survivors-frontend-2026-12-02/standalone-world-boss-protocol.js";

// The world boss: one shared pool of hunt points per scheduled event. Players
// fight their own queen in the browser and report points; the service keeps the
// pool, the phase everyone sees, and each player's total. Like the rest of this
// service it trusts the client within plausibility limits; it is not anti-cheat.
//
// Players are keyed by "kind:id" ("anon:…" now, "account:…" once accounts exist;
// the HTTP layer decides which key a request may use). Limits are per player, not
// per run, so extra tabs do not add speed:
// - a rate bucket of WORLD_BOSS_MAX_POINTS_PER_SEC with a WORLD_BOSS_RESERVE;
// - one counting run at a time: a newer run takes over, the older one is "replaced";
// - a soft ceiling: beyond WORLD_BOSS_PLAYER_SHARE of the pool, points still rank
//   but take only WORLD_BOSS_OVERFLOW_RATE off the pool.
//
// The event keeps a short feed of what happens in it: a player joins, someone
// makes the queen burrow, the pool enters a new phase or runs low, the last hit,
// the escape. Players see the others' entries while they fight.
//
// Two schedules:
// - every: appearance points every `every` minutes (the production one, 30): a queen
//   appears at a point unless one is alive, and leaves after `lifetime` minutes;
// - times: ["HH:MM", ...] in Taiwan time (or "always" for back-to-back windows, for
//   local trials), each event lasting `minutes`.
export function createWorldBoss({ now = Date.now, every = null, lifetime = WORLD_BOSS_LIFETIME_MINUTES, times = WORLD_BOSS_DEFAULT_TIMES,
  minutes = WORLD_BOSS_DEFAULT_MINUTES, firstPool = WORLD_BOSS_FIRST_POOL, file = null, log = () => {} } = {}) {
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 24 * 60) throw new RangeError("WORLD_BOSS_MINUTES must be 1–1440");
  if (every !== null && (!Number.isInteger(every) || every < 1 || every > 24 * 60 || 1440 % every !== 0)) throw new RangeError("WORLD_BOSS_EVERY must divide a day (1–1440)");
  if (every !== null && (!Number.isFinite(lifetime) || lifetime < every || lifetime > 7 * 1440)) throw new RangeError("WORLD_BOSS_LIFETIME_MINUTES must be at least WORLD_BOSS_EVERY and at most a week");
  // Event ids are the start in Taiwan time, YYYYMMDDHHMM.
  const pointId = start => new Date(start + 480 * 6e4).toISOString().slice(0, 16).replace(/[-:T]/g, "");
  // Under appearance points: when the next queen can appear (null while one is alive).
  const nextOpening = at => {
    if (event && !event.result) return null;
    // A point at the very moment the last queen left was still hers: the next one counts.
    let { start, next } = worldBossPoint(at, every);
    if (!event || start > event.endedAt) return start;
    while (next <= event.endedAt) next += every * 6e4;
    return next;
  };
  const length = minutes * 6e4;
  const windowAt = at => {
    if (times !== "always") return worldBossWindow(at, { times, minutes });
    const start = Math.floor(at / length) * length, id = start => `T${new Date(start).toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;
    return { current: { id: id(start), startsAt: start, endsAt: start + length }, next: { id: id(start + length), startsAt: start + length, endsAt: start + 2 * length } };
  };
  // aliases: an anonymous key linked to an account key; requests under the old key count for the account.
  let pool = firstPool, event = null, dirty = false, noticed = null;
  // Finished events, oldest first: { id, startsAt, endedAt, result, max, players,
  // lastHit, lastHitKey, top, results: Map(key → [rank, points, name, job]) }.
  let history = [], week = null;
  // Announcements for the south gate stream (party-server.mjs): "soon" before an
  // event, "open" when it starts, and the feed entries in WORLD_BOSS_NOTICES.
  const listeners = new Set();
  const notify = (type, data) => { for (const listener of listeners) try { listener(type, data); } catch {} };
  const aliases = new Map();
  const resolve = key => aliases.get(key) ?? key;

  // Snapshot v2: { pool, aliases, event } with players as arrays. v1 (keyed by
  // pid) is read as anonymous keys. A broken file starts fresh.
  if (file) {
    try {
      const saved = JSON.parse(readFileSync(file, "utf8"));
      if (Number.isFinite(saved.pool) && saved.pool > 0) pool = saved.pool;
      history = (saved.history ?? []).map(entry => ({ ...entry, results: new Map(entry.results ?? []) }));
      for (const [from, to] of saved.aliases ?? []) aliases.set(from, to);
      if (saved.event?.id) event = { ...saved.event, players: new Map(saved.event.players.map(player => {
        const key = player.key ?? `anon:${player.pid}`;
        return [key, { pooled: 0, tokens: WORLD_BOSS_RESERVE, refilledAt: saved.event.startsAt, active: null, ids: [key],
          ...player, key, runs: new Map(player.runs ?? []) }];
      })) };
    } catch (error) {
      if (error.code !== "ENOENT") log(`world boss snapshot unreadable: ${error.message}`);
    }
  }
  function save() {
    if (!file || !dirty) return;
    const snapshot = { v: 2, pool, aliases: [...aliases], history: history.map(entry => ({ ...entry, results: [...entry.results] })),
      event: event && { ...event, players: [...event.players.values()].map(player => ({ ...player, runs: [...player.runs] })) } };
    writeFileSync(`${file}.tmp`, JSON.stringify(snapshot));
    renameSync(`${file}.tmp`, file);
    dirty = false;
  }

  // Feed entries keep the player key so a view can mark one's own; views never show keys.
  function say(type, at, player = null, extra = {}) {
    event.feed ??= [];
    event.feedSeq = (event.feedSeq ?? 0) + 1;
    const entry = { id: event.feedSeq, at, type, ...player ? { key: player.key, name: player.name, job: player.job } : {}, ...extra };
    event.feed.push(entry);
    if (event.feed.length > WORLD_BOSS_FEED_KEEP) event.feed.splice(0, event.feed.length - WORLD_BOSS_FEED_KEEP);
    if (WORLD_BOSS_NOTICES.includes(type)) { const { key, ...shown } = entry; notify("feed", { event: event.id, ...shown }); }
  }

  // Drops settlements older than WORLD_BOSS_HISTORY_DAYS, then the oldest past the cap.
  function pruneHistory(at) {
    const since = at - WORLD_BOSS_HISTORY_DAYS * 864e5, before = history.length;
    history = history.filter(entry => (entry.endedAt ?? entry.startsAt) >= since);
    if (history.length > WORLD_BOSS_HISTORY_MAX) history.splice(0, history.length - WORLD_BOSS_HISTORY_MAX);
    if (history.length !== before) week = null;
  }

  function finish(result, at, player = null) {
    if (!event || event.result) return;
    event.result = result;
    event.endedAt = at;
    say(result, at, player);
    // The settlement: every player's rank and points, kept for about a week.
    const ranked = ranking();
    history.push({ id: event.id, startsAt: event.startsAt, endedAt: at, result, max: event.max, players: ranked.length,
      lastHit: event.lastHit, lastHitKey: result === "defeated" ? player?.key ?? null : null,
      top: ranked.slice(0, 10).map(({ name, job, points }) => ({ name, job, points: Math.floor(points) })),
      results: new Map(ranked.map((entry, index) => [entry.key, [index + 1, Math.floor(entry.points), entry.name, entry.job]])) });
    pruneHistory(at);
    week = null;
    const lived = { result, minutes: (at - event.startsAt) / 6e4, share: worldBossShare(event.left, event.max) };
    pool = every !== null ? nextPointWorldBossPool(event.max, lived) : nextWorldBossPool(event.max, lived, minutes);
    dirty = true;
    log(`world boss ${event.id} ${result} left=${Math.round(event.left)}/${event.max} players=${event.players.size} next=${pool}`);
  }

  // Opens the current event, closes an expired one. Called on every request.
  function open(id, startsAt, endsAt) {
    event = { id, startsAt, endsAt, max: pool, left: pool,
      result: null, endedAt: null, lastHit: null, players: new Map(), feed: [], feedSeq: 0, low: false };
    dirty = true;
    log(`world boss ${event.id} opened pool=${pool}`);
    notify("open", { event: event.id, startsAt: event.startsAt, endsAt: event.endsAt, max: event.max });
  }

  function tick(at = now()) {
    if (event && !event.result && at >= event.endsAt) finish("escaped", event.endsAt);
    if (every !== null) {
      // A point with no live queen opens one; a point while she lives is skipped.
      const opening = nextOpening(at);
      if (opening !== null && opening <= at) open(pointId(opening), opening, opening + lifetime * 6e4);
      const coming = nextOpening(at);
      if (coming !== null && coming - at <= WORLD_BOSS_NOTICE_MINUTES * 6e4 && noticed !== pointId(coming)) {
        noticed = pointId(coming);
        notify("soon", { event: noticed, startsAt: coming });
      }
      return;
    }
    const { current } = windowAt(at);
    if (current && current.id !== event?.id) {
      event = { id: current.id, startsAt: current.startsAt, endsAt: current.endsAt, max: pool, left: pool,
        result: null, endedAt: null, lastHit: null, players: new Map(), feed: [], feedSeq: 0, low: false };
      dirty = true;
      log(`world boss ${event.id} opened pool=${pool}`);
      notify("open", { event: event.id, startsAt: event.startsAt, endsAt: event.endsAt, max: event.max });
    }
    // The coming event is announced once, WORLD_BOSS_NOTICE_MINUTES before it.
    const { next } = windowAt(at);
    if (next && next.startsAt - at <= WORLD_BOSS_NOTICE_MINUTES * 6e4 && noticed !== next.id && next.id !== event?.id) {
      noticed = next.id;
      notify("soon", { event: next.id, startsAt: next.startsAt });
    }
  }

  // listener(type, data) for "soon", "open" and "feed"; returns an unsubscribe.
  function subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); }

  function ranking() {
    return [...event.players.values()].filter(player => player.points > 0).sort((a, b) => b.points - a.points || a.firstAt - b.firstAt);
  }

  // The week's ranking: points summed over the finished events of the last
  // WORLD_BOSS_WEEK_DAYS, top ten. Cached until an event ends or the day turns.
  function weekTop(at) {
    const day = Math.floor(at / 864e5);
    if (week?.day === day) return week.top;
    const since = at - WORLD_BOSS_WEEK_DAYS * 864e5, totals = new Map();
    for (const entry of history) if (entry.startsAt >= since)
      for (const [key, [, points, name, job]] of entry.results) {
        const own = resolve(key), total = totals.get(own) ?? { points: 0, events: 0 };
        // The newest event's name and job, as events are oldest first.
        total.points += points; total.events++; total.name = name; total.job = job;
        totals.set(own, total);
      }
    const top = [...totals.values()].sort((a, b) => b.points - a.points).slice(0, 10)
      .map(({ name, job, points, events }) => ({ name, job, points, events }));
    week = { day, top };
    return top;
  }

  // One player's results in the kept events, newest first; each is claimed once.
  function resultsFor(key) {
    const own = resolve(key), list = [];
    for (let i = history.length - 1; i >= 0; i--) {
      const entry = history[i], row = entry.results.get(own) ?? entry.results.get(key);
      if (!row) continue;
      const [rank, points] = row;
      list.push({ event: entry.id, startsAt: entry.startsAt, result: entry.result, rank, players: entry.players, points,
        ...worldBossResultTier({ rank, players: entry.players, points }), lastHit: !!entry.lastHitKey && resolve(entry.lastHitKey) === own });
    }
    return list;
  }

  function view(key = null, at = now()) {
    tick(at);
    const next = every !== null ? nextOpening(at) : windowAt(at).next?.startsAt ?? null;
    // The last finished event and the week's ranking are public; a player's own
    // results (to claim) come with their own status.
    const lastEntry = history.at(-1);
    const last = lastEntry ? (({ results, lastHitKey, ...shown }) => shown)(lastEntry) : null;
    const base = { now: at, active: !!event && !event.result && at >= event.startsAt && at < event.endsAt, next,
      last, week: weekTop(at) };
    if (!event) return { ...base, event: null, me: key ? { points: 0, pooled: 0, rank: null, results: resultsFor(key) } : null };
    const ranked = ranking(), share = worldBossShare(event.left, event.max);
    const own = key ? event.players.get(resolve(key)) : null;
    return { ...base,
      event: { id: event.id, startsAt: event.startsAt, endsAt: event.endsAt, max: event.max, left: Math.round(event.left),
        share, phase: worldBossPhase(share), result: event.result, endedAt: event.endedAt, lastHit: event.lastHit,
        players: ranked.length, top: ranked.slice(0, 10).map(({ name, job, points }) => ({ name, job, points: Math.floor(points) })),
        feed: (event.feed ?? []).slice(-WORLD_BOSS_FEED_SHOWN).map(({ key: who, ...entry }) =>
          key && who !== undefined ? { ...entry, mine: who === resolve(key) } : entry) },
      me: !key ? null : { ...own ? { points: Math.floor(own.points), pooled: Math.floor(own.pooled), rank: ranked.indexOf(own) + 1 || null }
        : { points: 0, pooled: 0, rank: null }, results: resultsFor(key) } };
  }

  // A report: points since the run's last accepted report. Sequence numbers only
  // go up, so a retried report is acknowledged without being counted twice.
  // burrows: how many times the queen burrowed since the last report; it only
  // feeds the event's feed, and needs at least the burrow bonus in accepted points.
  function report({ key, name, job, run: runId, seq, points, burrows = 0 }, at = now()) {
    tick(at);
    if (!event || event.result || at < event.startsAt) return { accepted: 0, pooled: 0, reason: "closed" };
    key = resolve(key);
    let player = event.players.get(key);
    if (!player) {
      if (event.players.size >= 100000) return { accepted: 0, pooled: 0, reason: "full" };
      player = { key, ids: [key], name, job, points: 0, pooled: 0, firstAt: at,
        tokens: WORLD_BOSS_RESERVE, refilledAt: at, active: null, runs: new Map() };
      event.players.set(key, player);
      player.name = name; player.job = job;
      say("join", at, player);
    }
    player.name = name; player.job = job;
    let run = player.runs.get(runId);
    if (!run) {
      if (player.runs.size >= 500) return { accepted: 0, pooled: 0, reason: "runs" };
      run = { seq: 0, points: 0 };
      player.runs.set(runId, run);
      player.active = runId;
    }
    if (seq <= run.seq) return { accepted: 0, pooled: 0, reason: "duplicate" };
    run.seq = seq;
    dirty = true;
    if (player.active !== runId) return { accepted: 0, pooled: 0, reason: "replaced" };
    player.tokens = Math.min(WORLD_BOSS_RESERVE, player.tokens + (at - player.refilledAt) / 1000 * WORLD_BOSS_MAX_POINTS_PER_SEC);
    player.refilledAt = at;
    const accepted = Math.max(0, Math.min(points, player.tokens));
    const pooled = worldBossPoolTake(accepted, player.pooled, event.max, event.left);
    const phase = worldBossPhase(worldBossShare(event.left, event.max));
    player.tokens -= accepted;
    run.points += accepted; player.points += accepted; player.pooled += pooled; event.left -= pooled;
    const burrowed = accepted >= WORLD_BOSS_BURROW_BONUS ? burrows : 0;
    if (burrowed > 0) say("burrow", at, player, { count: burrowed });
    if (event.left <= 1e-6) {
      event.left = 0;
      event.lastHit = { name: player.name, job: player.job };
      finish("defeated", at, player);
    } else {
      const share = worldBossShare(event.left, event.max), next = worldBossPhase(share);
      if (next > phase) say("phase", at, player, { phase: next });
      if (!event.low && share <= WORLD_BOSS_LOW_SHARE) { event.low = true; say("low", at, player); }
    }
    return { accepted, pooled, reason: accepted < points ? "capped" : pooled < accepted ? "ceiling" : "ok" };
  }

  // Accounts, later: once a player signs in, the browser's anonymous key is linked
  // to the account. The current event's entries merge, and the anonymous key keeps
  // counting for the account from then on.
  function link(fromKey, toKey) {
    if (fromKey === toKey || aliases.has(toKey)) return false;
    aliases.set(fromKey, toKey);
    for (const [from, to] of aliases) if (to === fromKey) aliases.set(from, toKey);
    const from = event?.players.get(fromKey);
    if (from) {
      event.players.delete(fromKey);
      const into = event.players.get(toKey);
      if (!into) event.players.set(toKey, { ...from, key: toKey, ids: [toKey, ...from.ids] });
      else {
        into.points += from.points; into.pooled += from.pooled; into.firstAt = Math.min(into.firstAt, from.firstAt);
        into.ids = [...new Set([...into.ids, ...from.ids])];
        into.tokens = Math.min(into.tokens, from.tokens);
        for (const [id, run] of from.runs) into.runs.set(id, run);
      }
    }
    dirty = true;
    return true;
  }

  return { view, report, link, tick, save, subscribe, get pool() { return pool; } };
}
