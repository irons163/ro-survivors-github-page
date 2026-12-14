// Use the fully registered tables, including stage copies and appended weapons.
// Probe both sides of each probability boundary without sampling noise.
export async function verifyGearDrops(page) {
  return page.evaluate(() => {
    const { Xe, Ae, gearDrops, gearRate, dropEnemyGear } = window.__roTest;
    const counts = { mvp: 0, mini: 0, mob: 0 };
    const epsilon = 1e-9;
    try {
      for (const [source, table] of Object.entries(gearDrops)) {
        const def = Xe[source], rolls = def.lootRolls ?? 1;
        counts[def.boss ?? "mob"]++;
        const weights = table.map(({ id, rate }) => {
          const weight = gearRate(id, rate, !!def.boss);
          if (!Ae[id] || !(weight > 0)) throw Error(`Invalid gear ${source}/${id}`);
          return weight;
        });
        for (const multiplier of [1, 2, 2.5]) {
          function check(roll, pick, expected) {
            window.__roGearDropRoll = roll;
            window.__roGearPick = pick;
            const actual = [];
            const world = {
              mobLoot: 0, rollGearQuality: () => 1,
              dropPickup(kind, x, y, value, id, quality, src) {
                if (kind !== "loot" || src !== source) throw Error(`Invalid pickup from ${source}`);
                actual.push(id);
              },
            };
            dropEnemyGear.call(world, { def, x: 0, y: 0 }, 0, multiplier, rolls);
            if (actual.join() !== expected.join() || world.mobLoot !== (def.boss ? 0 : expected.length)) {
              throw Error(`${source} ×${multiplier} roll ${roll} pick ${pick}: expected [${expected}], got [${actual}]`);
            }
          }
          if (!def.boss) {
            const chances = weights.map(w => w * multiplier * 2);
            for (const chance of chances) for (const roll of [chance - epsilon, chance + epsilon]) {
              check(roll, 0, table.filter((_, i) => roll < chances[i]).map(item => item.id));
            }
            continue;
          }
          // Sum the old first-success probabilities. Only their total should survive.
          let chance = 0;
          for (const w of weights) chance += (1 - chance) * Math.min(1, w * multiplier);
          if (chance < 1 - epsilon) check(chance + epsilon, 0, []);
          const total = weights.reduce((a, b) => a + b, 0);
          let lower = 0;
          for (const [index, { id }] of table.entries()) {
            const upper = lower + weights[index] / total;
            for (const pick of [lower + epsilon, upper - epsilon]) {
              check(chance - epsilon, pick, Array(rolls).fill(id));
            }
            lower = upper;
          }
        }
      }
      return counts;
    } finally {
      delete window.__roGearDropRoll;
      delete window.__roGearPick;
    }
  });
}
