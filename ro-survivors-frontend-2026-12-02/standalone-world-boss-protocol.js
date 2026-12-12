// World boss rules shared by the browser and the battle service
// (server/world-boss.mjs). Everyone fights their own Maya; the damage each
// player deals, as "討伐點" (hunt points), comes off one server-wide pool.
// Design: docs/world-boss-design.md.

// Taking a whole bar off your own queen is 1000 points, whatever her HP.
export const WORLD_BOSS_POINTS_PER_BAR = 1000;
// When her bar empties she burrows, comes back at full HP, and this is added.
export const WORLD_BOSS_BURROW_BONUS = 200;
// Points one player may add per second of real time, across all their tabs and
// runs, plus a small reserve (five seconds and two burrows). Above that a report is
// cut, not refused: no anti-cheat beyond plausibility.
export const WORLD_BOSS_MAX_POINTS_PER_SEC = 120;
export const WORLD_BOSS_RESERVE = 5 * 120 + 2 * 200;
// Soft ceiling per player and event: up to this share of the pool counts in full;
// beyond it a player's points still rank but take only this rate off the pool. One
// very strong player cannot finish the queen alone; a small group still can.
export const WORLD_BOSS_PLAYER_SHARE = .1;
export const WORLD_BOSS_OVERFLOW_RATE = .25;
// Who reports: an anonymous id per browser profile now; accounts later. The
// service turns {kind, id} into its player key ("anon:…", "account:…").
export const WORLD_BOSS_KINDS = Object.freeze(["anon", "account"]);
export const WORLD_BOSS_REPORT_SECS = 2;
// One world run lasts this long from the queen's arrival; then she burrows away
// and the run is settled. Another run can start straight away.
export const WORLD_BOSS_RUN_SECS = 300;
// The service keeps the latest happenings of an event (who made the queen burrow,
// phase changes, the last hit) so every player sees that others are fighting too.
export const WORLD_BOSS_FEED_KEEP = 30;
export const WORLD_BOSS_FEED_SHOWN = 12;
// The south gate subscribes to announcements from the battle service: the coming
// event this many minutes ahead, its start, and these feed entries (not every join
// or burrow). The single-player fountain plaza does not subscribe.
export const WORLD_BOSS_NOTICE_MINUTES = 10;
export const WORLD_BOSS_NOTICES = Object.freeze(["phase", "low", "defeated", "escaped"]);
// The stream's state is sent at most this often, and only when it changed.
export const WORLD_BOSS_STREAM_SECS = 5;
// Phase three, rewards that resetting an anonymous id cannot farm: each finished
// event is kept (see WORLD_BOSS_HISTORY_DAYS) with every player's rank and points; a
// player claims their results once per event (the event id is the receipt) for
// achievements, and the panel shows the last event and the week's ranking.
// Settlements are kept by time, not by count: a queen can appear every half hour,
// so "the last 14 events" could be a few hours. Kept for WORLD_BOSS_HISTORY_DAYS
// (two weeks to come back and claim), at most WORLD_BOSS_HISTORY_MAX events.
export const WORLD_BOSS_HISTORY_DAYS = 14;
export const WORLD_BOSS_HISTORY_MAX = 1000;
export const WORLD_BOSS_WEEK_DAYS = 7;
// An event counts as taken part in from this many points; the top share of
// the ranking (at least one player) is the "top 10%".
export const WORLD_BOSS_JOIN_POINTS = 500;
export const WORLD_BOSS_TOP_SHARE = .1;

// What a finished event gave one player.
export function worldBossResultTier({ rank, players, points }) {
  return {
    joined: points >= WORLD_BOSS_JOIN_POINTS,
    top: rank >= 1 && rank <= Math.max(1, Math.ceil(players * WORLD_BOSS_TOP_SHARE)),
    first: rank === 1,
  };
}

// The shared pool is announced once when it drops to this share.
export const WORLD_BOSS_LOW_SHARE = .1;
// Burrows one report may claim; each needs a full bar of damage, so a couple per
// two-second report is already generous.
export const WORLD_BOSS_MAX_BURROWS = 3;
// Phases of the shared pool, the same thresholds as the practice queen's HP.
export const WORLD_BOSS_PHASES = Object.freeze({ eggs: .66, enraged: .33 });
export const WORLD_BOSS_FIRST_POOL = 100000;
// Taiwan time; the service may be configured with other times.
export const WORLD_BOSS_DEFAULT_TIMES = Object.freeze(["12:30", "21:00"]);
export const WORLD_BOSS_DEFAULT_MINUTES = 60;

const ID = /^[A-Za-z0-9_-]{16,64}$/, RUN = /^[A-Za-z0-9_-]{8,40}$/;

export function worldBossShare(left, max) {
  return max > 0 ? Math.max(0, Math.min(1, left / max)) : 0;
}

export function worldBossPhase(share) {
  return share <= WORLD_BOSS_PHASES.enraged ? 3 : share <= WORLD_BOSS_PHASES.eggs ? 2 : 1;
}

// Points for damage on one's own queen: a share of her bar, scaled to 1000.
export function worldBossPoints(damage, maxHp) {
  return maxHp > 0 && damage > 0 ? damage / maxHp * WORLD_BOSS_POINTS_PER_BAR : 0;
}

export function cleanName(value, length = 16) {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, length) : "";
}

// Points of one report taken off the pool: in full up to the player's ceiling,
// at the overflow rate beyond it, and never more than is left.
export function worldBossPoolTake(points, pooled, max, left) {
  const full = Math.max(0, Math.min(points, max * WORLD_BOSS_PLAYER_SHARE - pooled));
  return Math.max(0, Math.min(left, full + (points - full) * WORLD_BOSS_OVERFLOW_RATE));
}

// A status request says who asks ({kind, id}); a report adds a run, a sequence
// number and the points earned since the last accepted report. Null if invalid.
export function validWorldBossRequest(value) {
  if (!value || typeof value !== "object" || !WORLD_BOSS_KINDS.includes(value.kind) || !ID.test(value.id ?? "")) return null;
  const request = { kind: value.kind, id: value.id, name: cleanName(value.name), job: cleanName(value.job, 24) };
  if (value.run === undefined) return request;
  if (!RUN.test(value.run) || !Number.isSafeInteger(value.seq) || value.seq < 1 || value.seq > 1e6) return null;
  if (typeof value.points !== "number" || !Number.isFinite(value.points) || value.points < 0 || value.points > 1e6) return null;
  if (!request.name) return null;
  const burrows = value.burrows ?? 0;
  if (!Number.isSafeInteger(burrows) || burrows < 0 || burrows > WORLD_BOSS_MAX_BURROWS) return null;
  return { ...request, run: value.run, seq: value.seq, points: value.points, burrows };
}

// The next event's pool follows how the last one went: a quick kill makes the
// queen tougher, a miss makes her weaker (at most 20% at a time).
export function nextWorldBossPool(pool, { result, minutes, share }, length = WORLD_BOSS_DEFAULT_MINUTES) {
  let next = pool;
  if (result === "defeated" && minutes <= length / 2) next = pool * 1.25;
  else if (result === "escaped") next = pool * Math.max(.8, 1 - share);
  return Math.max(1000, Math.round(next / 100) * 100);
}

// The production schedule: an appearance point every WORLD_BOSS_DEFAULT_EVERY
// minutes (on the hour and half past). At a point the queen appears unless one is
// still alive: then the point is skipped and she stays. A queen leaves after at most
// WORLD_BOSS_LIFETIME_MINUTES. (The timed windows below remain for other settings.)
export const WORLD_BOSS_DEFAULT_EVERY = 30;
export const WORLD_BOSS_LIFETIME_MINUTES = 24 * 60;

// Appearance points: the one at or before `at` and the next, `every` minutes apart.
export function worldBossPoint(at, every = WORLD_BOSS_DEFAULT_EVERY) {
  const length = every * 6e4, start = Math.floor(at / length) * length;
  return { start, next: start + length };
}

// The next queen's pool under the appearance-point schedule follows how long the
// last one lived: killed within half an hour she comes back a quarter stronger, after
// six hours a tenth weaker, and a queen nobody finished in a day comes back weaker by
// the share she had left (at most by half).
export function nextPointWorldBossPool(pool, { result, minutes, share }) {
  let next = pool;
  if (result === "defeated") next = minutes <= 30 ? pool * 1.25 : minutes > 360 ? pool * .9 : pool;
  else if (result === "escaped") next = pool * Math.max(.5, 1 - share);
  return Math.max(1000, Math.round(next / 100) * 100);
}

// Event windows: times are "HH:MM" in the given UTC offset (minutes), each
// lasting `minutes`. Returns the window containing `at`, or null, and the next start.
export function worldBossWindow(at, { times = WORLD_BOSS_DEFAULT_TIMES, minutes = WORLD_BOSS_DEFAULT_MINUTES, offset = 480 } = {}) {
  const day = 864e5, local = at + offset * 6e4, midnight = Math.floor(local / day) * day - offset * 6e4;
  const starts = [];
  for (const dayStart of [midnight - day, midnight, midnight + day]) for (const time of times) {
    const [h, m] = time.split(":").map(Number);
    starts.push(dayStart + (h * 60 + m) * 6e4);
  }
  starts.sort((a, b) => a - b);
  const current = starts.find(start => start <= at && at < start + minutes * 6e4) ?? null;
  const next = starts.find(start => start > at) ?? null;
  const id = start => new Date(start + offset * 6e4).toISOString().slice(0, 16).replace(/[-:T]/g, "");
  return {
    current: current === null ? null : { id: id(current), startsAt: current, endsAt: current + minutes * 6e4 },
    next: next === null ? null : { id: id(next), startsAt: next, endsAt: next + minutes * 6e4 },
  };
}
