// Native Pyramid monsters use the preceding wave roles' combat budget. Stage
// level scaling remains local to Pyramid and never alters shared definitions.
export const PYRAMID_MONSTERS = Object.freeze([
  { id: "mummy", name: "Mummy", level: 26, hp: 2875, speed: 55, damage: 28, exp: 15, radius: 18, undead: true },
  { id: "ancient_mummy", name: "Ancient Mummy", level: 27, hp: 3385, speed: 90, damage: 31, exp: 17, radius: 18, undead: true },
  { id: "isis", name: "Isis", level: 28, hp: 3600, speed: 82, damage: 33, exp: 19, radius: 18 },
  { id: "matyr", name: "Matyr", level: 7, hp: 150, speed: 118, damage: 11, exp: 5, radius: 15 },
  { id: "mimic", name: "Mimic", level: 27, hp: 2640, speed: 110, damage: 26, exp: 16, radius: 17 },
].map(Object.freeze));

export const PYRAMID_NAMES_ZH = Object.freeze({
  "Mummy": "木乃伊", "Ancient Mummy": "邪惡木乃伊", "Isis": "蛇女",
  "Matyr": "黑狐", "Mimic": "寶箱怪",
});

// Retain the replaced wave roles' gear rewards and rates. Cards are not aliased:
// a Mummy must never award an unrelated monster's card.
export const PYRAMID_GEAR_SOURCES = Object.freeze({
  mummy: "zombie", ancient_mummy: "skel_soldier", isis: "orc_skeleton",
  matyr: "baby_desert_wolf", mimic: "skel_archer",
});

export function registerPyramidGearDrops(table) {
  for (const [id, source] of Object.entries(PYRAMID_GEAR_SOURCES)) {
    if (Object.hasOwn(table, id)) continue;
    if (!Array.isArray(table[source])) throw new TypeError(`Missing Pyramid gear source: ${source}`);
    table[id] = table[source].map(entry => ({ ...entry }));
  }
}

export function canPyramidMeleeHit(game, enemy, target) {
  return game.stageId !== "pyramid" || !game.walk
    || game.walk.lineClear(enemy.x, enemy.y, target.x, target.y);
}

// Each swept movement/visibility sample is shorter than one collision cell.
// Match the flow field: a diagonal step needs both adjoining cardinal cells.
export function canPyramidStep(walk, x, y, nextX, nextY, cellSize = 32) {
  if (!walk.walkable(nextX, nextY)) return false;
  return Math.floor(x / cellSize) === Math.floor(nextX / cellSize)
    || Math.floor(y / cellSize) === Math.floor(nextY / cellSize)
    || walk.walkable(nextX, y) && walk.walkable(x, nextY);
}

export function pyramidSummonId(game, boss, id) {
  return game.stageId === "pyramid" && boss.def.id === "osiris" && id === "zombie" ? "mummy" : id;
}

export function pyramidChargeDistance(game, x, y, angle, requested) {
  if (game.stageId !== "pyramid" || !game.walk) return requested;
  if (!Number.isFinite(requested) || requested <= 0) return 0;
  const dx = Math.cos(angle), dy = Math.sin(angle), bounds = game.bounds;
  let distance = 0, previousX = x, previousY = y;
  while (distance < requested) {
    const next = Math.min(requested, distance + 8);
    const nextX = x + dx * next, nextY = y + dy * next;
    if (bounds && (nextX <= bounds.x0 || nextX >= bounds.x1 || nextY <= bounds.y0 || nextY >= bounds.y1)) break;
    if (!canPyramidStep(game.walk, previousX, previousY, nextX, nextY)) break;
    distance = next; previousX = nextX; previousY = nextY;
  }
  return distance;
}

export function pyramidLootProtected(game) {
  if (game.stageId !== "pyramid") return false;
  if (game.closeAt >= 0 || game.lootUntil >= 0) return true;
  // Protect the frame in which the last boss dies, before the countdown starts.
  const schedule = game.script?.bosses, lastBoss = schedule?.at(-1)?.id;
  return !!lastBoss && game.nextBoss >= schedule.length && game.mvpsKilled.includes(lastBoss)
    && !game.enemies.some(enemy => enemy.def.boss && !enemy.dead && !enemy.removed);
}

const pyramidResourceKinds = new Set(["gem_blue", "gem_yellow", "gem_red", "zeny", "meat", "magnet"]);

export function capturePyramidResource(game, pickup) {
  if (game.stageId !== "pyramid" || pickup.dead || !pyramidResourceKinds.has(pickup.kind)) return;
  if (![pickup.x, pickup.y, pickup.value].every(Number.isFinite) || pickup.value < 0) return;
  return { kind: pickup.kind, x: pickup.x, y: pickup.y, value: pickup.value,
    magnet: pickup.magnet === true, vacuum: pickup.vacuum === true };
}

export function restorePyramidResource(game, saved) {
  if (game.stageId !== "pyramid" || !pyramidResourceKinds.has(saved.kind)) return false;
  if (![saved.x, saved.y, saved.value].every(Number.isFinite) || saved.value < 0) return true;
  const index = game.pickups.length;
  game.dropPickup(saved.kind, saved.x, saved.y, saved.kind === "zeny" ? 1 : saved.value);
  const pickup = game.pickups[index];
  if (pickup) {
    // Saved currency already includes drop bonuses; do not multiply it again.
    pickup.value = saved.value;
    pickup.magnet = saved.magnet === true;
    pickup.vacuum = saved.vacuum === true;
  }
  return true;
}

export function pyramidMoveDistance(game, x, y, distance) {
  const point = game.stageId === "pyramid" ? game.movePath?.[0] : null;
  return point ? Math.min(distance, Math.hypot(point.x - x, point.y - y)) : distance;
}

export const PYRAMID_WAVES = Object.freeze([
  { from: 0, to: 90, pool: ["mummy", "skeleton", "familiar"], perSecond: 1.2, maxAlive: 55 },
  { from: 90, to: 180, pool: ["mummy", "skeleton", "isis", "drainliar"], perSecond: 2, maxAlive: 97 },
  { from: 180, to: 330, pool: ["skeleton", "isis", "ancient_mummy", "whisper"], perSecond: 2.8, maxAlive: 138 },
  { from: 330, to: 480, pool: ["isis", "ancient_mummy", "mimic", "mummy", "matyr"], perSecond: 3.6, maxAlive: 193 },
  { from: 480, to: 600, pool: ["ancient_mummy", "mimic", "isis", "whisper", "mummy"], perSecond: 4.6, maxAlive: 248 },
  { from: 600, to: 720, pool: ["ancient_mummy", "isis", "mimic", "skeleton", "mummy"], perSecond: 5.6, maxAlive: 300 },
].map(wave => Object.freeze({ ...wave, pool: Object.freeze(wave.pool) })));
