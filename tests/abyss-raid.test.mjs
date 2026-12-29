import assert from "node:assert/strict";
import test from "node:test";
import { abyssBattle, FLOOR_BREAK, FLOOR_SECS } from "../ro-survivors-frontend-2026-12-02/standalone-abyss-raid.js";
import { ABYSS_BOSS_HIT, ABYSS_FLOORS, ABYSS_LEVELS, ABYSS_STAGE } from "../ro-survivors-frontend-2026-12-02/standalone-abyss-lake.js";
import { ABBEY_FLOORS, ABBEY_STAGE } from "../ro-survivors-frontend-2026-12-02/standalone-nameless-abbey.js";
import { keepPyramidPlayerOnSide } from "../ro-survivors-frontend-2026-12-02/standalone-pyramid.js";
import { RAID_LEVELS, ABBEY_RAID, ABYSS_RAID, DARK_LORD_RAID, PARTY_STAGES, isRaidStage, partyOverTrip, partyRoomLimit, raidTrip, validatePartyTrip } from "../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js";

// The parts of the engine that a raid run touches, without the renderer.
class Engine {
  constructor({ me = 0, mates = [], replica = false, script = ABYSS_STAGE } = {}) {
    Object.assign(this, { time: 0, state: "playing", nextBoss: 0, mvpUntil: -1, mobDmg: 1, hp: 100, stats: { maxHp: 100 },
      script, player: { x: 0, y: 0 }, enemies: [], bosses: [], pickups: [], buffs: new Map(), log: [], hurt: [],
      events: { onAnnounce: text => this.log.push(text) } });
    if (mates.length || replica) this.coop = { me, replica, started: true,
      mates: new Map(mates.map(id => [id, { hp: 1, avatar: { name: "隊友" + id, player: {} } }])) };
  }
  recomputeStats() {}
  // Like the game, which assigns the damage of the run here after prepareRaid.
  setDifficulty(diff) { this.difficulty = { ...diff }; this.mobDmg = diff.damage; }
  step(dt) { this.time += dt; this.coop?.replica || this.spawn(dt); }
  get waveTime() { return this.time; }
  get timeUp() { return this.mvpUntil >= 0 ? this.mvpUntil : this.script.runLength; }
  takeHost() { this.hostLag = 50; }
  spawn() {
    const next = this.script.bosses[this.nextBoss];
    if (next && this.time >= next.t) { this.nextBoss++; this.addBoss(next.id); }
  }
  addBoss(id) {
    const boss = { def: { id, name: id, boss: "mini" }, hp: 1000, maxHp: 1000, damage: 100, setState() {} };
    this.bosses.push(boss); this.enemies.push(boss);
    return boss;
  }
  kill(boss) { boss.dead = true; this.bosses = this.bosses.filter(b => b !== boss); }
  hit(enemy, amount, source) { enemy.hp -= this.raid.damage(this.raid.outgoing(amount), this.raid.me, source, enemy); }
  netHit(enemy, amount) { this.hit(enemy, amount); }
  netKilled(enemy) { this.kill(enemy); }
  takeDealt() { return 0; }
  hurtPlayer(amount) { this.hurt.push(amount); }
  fadeMobs() { this.log.push("fade"); }
  vacuum() { this.log.push("vacuum"); }
  vanishEnemy(enemy) { enemy.removed = true; }
  buffValue(key) { return this.buffs.get(key) ?? 0; }
  addBuff(key, value) { this.buffs.set(key, value); }
}
const Battle = abyssBattle(Engine, () => ({ cell: 32 }));
function run(options, tanks = [], choice) {
  const game = new Battle(options);
  game.prepareRaid("knight", tanks);
  game.setDifficulty(raidTrip(ABYSS_RAID, choice).diff);
  return { game, raid: game.raid, advance: seconds => { for (let i = 0; i < Math.round(seconds * 20); i++) game.step(.05); } };
}

test("the large expeditions take one to five players, outside the regular pickers", () => {
  for (const stage of [DARK_LORD_RAID, ABYSS_RAID, ABBEY_RAID]) {
    assert.ok(isRaidStage(stage));
    assert.equal(PARTY_STAGES.includes(stage), false);
    assert.equal(partyRoomLimit({ trip: { stage } }), 5);
    assert.deepEqual(validatePartyTrip(raidTrip(stage)), raidTrip(stage));
    for (const diff of [{ pace: 4 }, { raid: 4 }, { raid: "1" }, { easy: 1 }, { hp: .5 }, { bossUp: 1 }])
      assert.equal(validatePartyTrip({ stage, diff: { ...raidTrip(stage).diff, ...diff } }), null);
  }
  // An older battle service reports no seats, so the destination still decides.
  assert.equal(partyRoomLimit({ trip: { stage: "gl_prison1" } }), 3);
  assert.equal(partyRoomLimit({ trip: { stage: "gl_prison1" }, seats: 5 }), 5);
  const four = { trip: { stage: "gl_prison1" }, seats: 5, members: [1, 2, 3, 4] };
  assert.equal(partyOverTrip(four), true);
  assert.equal(partyOverTrip(four, raidTrip(ABYSS_RAID)), false);
  assert.equal(partyOverTrip({ ...four, members: [1, 2, 3] }), false);
  assert.equal(partyOverTrip({ ...four, mode: "pvp" }), false);
  // Only the ones with floors let the leader choose. The Dark Lord trial stays as it is.
  for (const stage of [ABYSS_RAID, ABBEY_RAID]) for (const pace of [1, 2, 3]) for (const raid of [0, 1, 2, 3]) for (const bank of [undefined, 0, 1]) {
    const trip = raidTrip(stage, { pace, raid, bank });
    assert.deepEqual([trip.diff.pace, trip.diff.raid, trip.diff.bank], [pace, raid, bank]);
    assert.deepEqual(validatePartyTrip(trip), trip);
  }
  assert.ok(!("bank" in raidTrip(ABYSS_RAID).diff), "legacy immediate trips keep their original shape");
  for (const bank of [-1, 2, true, "1", null])
    assert.equal(validatePartyTrip({ stage: ABYSS_RAID, diff: { ...raidTrip(ABYSS_RAID).diff, bank } }), null);
  assert.equal(validatePartyTrip({ stage: DARK_LORD_RAID, diff: { ...raidTrip(DARK_LORD_RAID).diff, bank: 1 } }), null);
  assert.deepEqual(RAID_LEVELS, ABYSS_LEVELS.map((_, raid) => raid));
  assert.equal(validatePartyTrip({ stage: DARK_LORD_RAID, diff: { ...raidTrip(DARK_LORD_RAID).diff, pace: 2 } }), null);
  assert.equal(validatePartyTrip({ stage: DARK_LORD_RAID, diff: { ...raidTrip(DARK_LORD_RAID).diff, raid: 1 } }), null);
});

test("each level has one strength for any party, from five players up", () => {
  const [easy, standard, hard, nightmare] = ABYSS_LEVELS;
  for (const mates of [[], [2], [2, 3, 4, 5]]) assert.equal(run({ me: 1, mates }).raid.scale, standard);
  // The ordinary table for three players: x2.75 monsters of x2.25 HP, x4 boss HP.
  // The same share per head for five is what the notes on each level compare with.
  const five = { mobs: 2.75 * 2.25 / 3 * 5, boss: 4 / 3 * 5 };
  for (const [level, times] of [[easy, 1.2], [standard, 2], [hard, 2.8], [nightmare, 4]]) {
    assert.ok(Math.abs(level.count * level.hp / five.mobs / times - 1) < .02, level.name);
    assert.ok(Math.abs(level.boss / five.boss / times - 1) < .02, level.name);
  }
  for (const key of ["hp", "boss", "damage", "loot"]) assert.ok(easy[key] < standard[key] && standard[key] < hard[key] && hard[key] < nightmare[key], key);
  assert.deepEqual(ABYSS_LEVELS.map(level => !!level.blink), [false, false, false, true]);
  assert.deepEqual(ABYSS_STAGE.bossDmg, Object.fromEntries(ABYSS_STAGE.bosses.map(({ id }) => [id, ABYSS_BOSS_HIT])));
  ABYSS_LEVELS.forEach((level, raid) => {
    const { game } = run({}, [], { raid });
    assert.deepEqual([game.raid.scale, game.raid.loot, game.mobDmg], [level, level.loot, level.damage]);
  });
});

test("the threat rings show how close each member is to pulling the boss", () => {
  let shown;
  const Shown = abyssBattle(Engine, () => ({ cell: 32, status() {}, standings: rows => { shown = rows; } }));
  const start = options => {
    const game = new Shown(options);
    game.prepareRaid("knight", []);
    game.setDifficulty(raidTrip(ABYSS_RAID).diff);
    return game;
  };
  const read = raid => { raid.render(); return shown.map(({ id, share, kind }) => [id, share, kind]); };
  const game = start({ me: 1, mates: [2, 3] }), { raid } = game;
  assert.deepEqual(read(raid), [], "nothing before a boss");
  game.addBoss("acidus");
  raid.select();
  assert.deepEqual(read(raid), [[1, 100, "target"], [2, 0, "safe"], [3, 0, "safe"]]);
  for (const [id, amount] of [[1, 799], [2, 1000], [3, 800]]) raid.add(id, amount);
  raid.select();
  assert.deepEqual(read(raid), [[1, 79, "safe"], [2, 100, "target"], [3, 80, "near"]]);
  // A taunt holds the boss even when somebody else passes it meanwhile.
  raid.provoke(1);
  raid.add(2, 1000);
  raid.select();
  assert.deepEqual(read(raid), [[1, 100, "target"], [2, 100, "near"], [3, 79, "safe"]]);
  // Teammates see the same from the host's frame.
  const other = start({ me: 2, mates: [1, 3], replica: true });
  other.addBoss("acidus");
  other.raid.sync(raid.frame());
  assert.deepEqual(read(other.raid), [[2, 100, "near"], [1, 100, "target"], [3, 79, "safe"]]);
  game.coop.mates.get(3).hp = 0;
  assert.deepEqual(read(raid).map(row => row[0]), [1, 2], "the fallen lose their ring");
  const solo = start({});
  solo.addBoss("acidus");
  solo.raid.select();
  assert.deepEqual(read(solo.raid), []);
});

for (const [name, script, floors] of [["Abyss Lake", ABYSS_STAGE, ABYSS_FLOORS], ["the abbey", ABBEY_STAGE, ABBEY_FLOORS]])
test("in " + name + " each floor is three minutes of monsters, one boss and a break before everyone moves on", () => {
  assert.equal(script.mvpTime, 300);
  const { game, raid, advance } = run({ script });
  for (let floor = 0; floor < 3; floor++) {
    assert.equal(raid.state.floor, floor);
    assert.ok(Math.abs(game.waveTime - floor * FLOOR_SECS) < .3);
    advance(FLOOR_SECS - .2);
    assert.equal(game.bosses.length, 0);
    assert.ok(game.timeUp > game.time);
    advance(.4);
    assert.equal(game.bosses[0].def.id, script.bosses[floor].id);
    assert.ok(Math.abs(game.mvpUntil - game.time - script.mvpTime) < .4);
    advance(20);
    assert.ok(game.waveTime < (floor + 1) * FLOOR_SECS, "a long boss fight does not raise the monsters");
    const loot = { x: 1, y: 1 };
    game.pickups = [loot];
    game.kill(game.bosses[0]);
    advance(.05);
    if (floor === 2) break;
    assert.deepEqual(game.log.slice(-3, -1), ["fade", "vacuum"]);
    assert.equal(game.mvpUntil, -1);
    advance(FLOOR_BREAK - .2);
    assert.equal(raid.state.floor, floor);
    advance(.4);
    const { start } = floors[floor + 1];
    assert.deepEqual([game.player.x / 32, game.player.y / 32], [start[0] + .5, start[1] + .5]);
    assert.ok(Math.abs(loot.x - game.player.x) < 60 && loot.y === game.player.y, "loot in flight comes along");
  }
  advance(30);
  assert.equal(raid.state.floor, 2);
  assert.equal(raid.state.moveAt, 0, "the last boss ends the run instead");
});

test("Beelzebub's swarm leaves pools that burn a share of max HP and never stack", () => {
  const { game, raid, advance } = run({ script: ABBEY_STAGE });
  const rules = ABBEY_STAGE.raidPools;
  for (let floor = 0; floor < 2; floor++) {
    advance(FLOOR_SECS + .1);
    advance(20);
    assert.equal(raid.pools.length, 0, "only Beelzebub carries the swarm");
    game.kill(game.bosses[0]);
    advance(FLOOR_BREAK + .1);
  }
  advance(FLOOR_SECS - raid.floorTime + .1);
  const boss = game.bosses[0];
  assert.equal(boss.def.id, rules.boss);
  advance(rules.first + .2);
  assert.equal(raid.state.marked, 1);
  assert.equal(raid.pools.length, 0, "the fuse gives time to move");
  game.player.x = 1000;
  game.hurt = [];
  advance(rules.fuse + .1);
  assert.deepEqual(raid.pools.map(({ x, y }) => [x, y]), [[1000, game.player.y]], "set down where the fuse ended");
  advance(2);
  assert.ok(game.hurt.length >= 4 && game.hurt.every(amount => amount === 5));
  assert.equal(game.buffValue("slow"), rules.slow);
  raid.pools.push({ ...raid.pools[0], id: 99 });
  game.hurt = [];
  advance(2);
  assert.ok(game.hurt.length <= 5, "two pools on one spot burn like one");
  game.player.x = 5000;
  game.hurt = [];
  advance(1);
  assert.deepEqual(game.hurt, []);
  advance(rules.every * (rules.max + 3));
  assert.equal(raid.pools.length, rules.max);
  boss.hp = boss.maxHp * .3;
  advance(rules.every);
  const marked = raid.state.nextMark;
  advance(marked - raid.state.time + .1);
  assert.ok(Math.abs(raid.state.nextMark - marked - rules.fast) < .2, "faster below 35%");

  const mate = run({ me: 2, mates: [0], replica: true, script: ABBEY_STAGE });
  mate.raid.state.floor = 2;
  mate.raid.floor = 2;
  mate.game.player.x = raid.pools[0].x;
  mate.game.player.y = raid.pools[0].y;
  mate.raid.sync(JSON.parse(JSON.stringify(raid.frame())));
  assert.deepEqual(mate.raid.pools, raid.pools);
  mate.advance(.1);
  assert.deepEqual(mate.game.hurt, [5], "a teammate's screen burns its own hero");

  game.kill(boss);
  advance(.1);
  assert.deepEqual(raid.pools, []);
});

test("the shield takes 4% of the boss HP, stuns when broken and hits everyone when it is not", () => {
  const { game, raid, advance } = run();
  advance(FLOOR_SECS + .1);
  const boss = game.bosses[0];
  advance(25);
  assert.equal(raid.state.shield, 40);
  assert.ok(boss.busyUntil > game.time);
  const mob = { hp: 100 };
  game.hit(mob, 30);
  assert.deepEqual([mob.hp, raid.state.shield], [70, 40], "monsters never touch the shield");
  game.hit(boss, 100);
  assert.deepEqual([boss.hp, raid.state.shield], [940, 0]);
  assert.ok(raid.state.stun > raid.state.time + 4.9);
  advance(45.1);
  assert.equal(raid.state.shield, 40);
  advance(10);
  assert.equal(raid.state.shield, 0);
  assert.deepEqual(game.hurt, [260]);
});

test("the host counts a teammate's reported hits once, under that teammate", () => {
  const { game, raid, advance } = run({ me: 1, mates: [2, 3] }, [1, 2]);
  advance(FLOOR_SECS + .1);
  const boss = game.bosses[0];
  game.netHit(boss, 100, 2);
  assert.equal(boss.hp, 900, "the tank stance was already applied on the sender's screen");
  assert.equal(raid.threat.get(2), 500);
  game.hit(boss, 100);
  assert.deepEqual([boss.hp, raid.threat.get(1)], [820, 400]);
  raid.state.shield = 40;
  game.netKilled(boss, 3);
  assert.equal(boss.dead, undefined, "a shielded boss cannot have fallen elsewhere");
  raid.state.shield = 0;
  game.netKilled(boss, 3);
  assert.equal(boss.dead, true);
});

test("teammates follow the host to the next floor and stand apart", () => {
  const host = run({ me: 1, mates: [2, 3] }), mate = run({ me: 2, mates: [1, 3], replica: true });
  host.advance(FLOOR_SECS + .1);
  host.game.kill(host.game.bosses[0]);
  host.advance(1);
  mate.raid.sync(host.raid.frame());
  assert.deepEqual(mate.game.log.slice(0, 2), ["fade", "vacuum"]);
  mate.game.mvpUntil = 99;
  host.advance(FLOOR_BREAK);
  mate.raid.sync(host.raid.frame());
  assert.equal(mate.raid.floor, 1);
  assert.equal(mate.game.mvpUntil, -1);
  const gap = Math.hypot(host.game.player.x - mate.game.player.x, host.game.player.y - mate.game.player.y);
  assert.ok(gap > 32 && gap < 150);
  const { player } = mate.game, stale = { ...host.raid.frame(), floor: 9 };
  mate.raid.sync(stale);
  assert.equal(mate.raid.floor, 1);
  assert.equal(player.x, mate.game.player.x);
  // The next host carries on from the same clock.
  mate.game.nextBoss = 1;
  mate.game.coop.replica = false;
  mate.game.takeHost();
  assert.equal(mate.game.hostLag, 0);
  mate.advance(FLOOR_SECS);
  assert.equal(mate.game.bosses[0].def.id, "hydrolancer");
});

test("changing floors is the only jump the wall check lets through", () => {
  const walk = { walkable: () => true, lineClear: () => false, resolveSwept: (x, y) => [x, y] };
  const game = { script: ABYSS_STAGE, walk, player: { x: 900, y: 0 }, time: 5, arrivedAt: 5 };
  assert.equal(keepPyramidPlayerOnSide(game, 0, 0), false);
  game.time = 5.05;
  assert.equal(keepPyramidPlayerOnSide(game, 0, 0), true);
  assert.equal(game.player.x, 0);
});
