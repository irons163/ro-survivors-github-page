import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { ADVANCED_TALENT_BRANCH, advancedSkillFor, advancedTalentIdFor, isAdvancedSkill, registerAdvancedSkills,
  registerAdvancedTalents } from
  "../ro-survivors-frontend-2026-12-02/standalone-advanced-skills.js";

const routes = [
  ["knight", "lord_knight"], ["crusader", "paladin"], ["wizard", "high_wizard"],
  ["sage", "professor"], ["hunter", "sniper"], ["bard", "clown", "m"], ["bard", "gypsy", "f"],
  ["priest", "high_priest"], ["monk", "champion"], ["assassin", "assassin_cross"],
  ["rogue", "stalker"], ["blacksmith", "whitesmith"], ["alchemist", "creator"],
];
const character = ([job, advancedJob, gender = "m"]) => ({ job, advancedJob, look: { gender } });

function fixture(route, roll = 0) {
  const registry = {};
  registerAdvancedSkills(registry, class {
    constructor(id) { this.level = 1; this.id = id; }
    mod() { return { dmg: 0, area: 0, duration: 0, hit: { src: this.id } }; }
  }, {
    text: (_english, chinese) => chinese, ring() {}, decal() {}, sound() {}, random: () => roll,
  });
  const skill = advancedSkillFor(character(route));
  const weapon = registry[skill.id].create();
  const enemy = (x, y, boss = false) => ({ x, y, hiddenUntil: 0, def: { radius: 12, boss } });
  const [target, nearby, far, flank] = [enemy(90, 0), enemy(104, 32), enemy(380, 0, true), enemy(108, 170)];
  const hits = [], statuses = [], buffs = [], scheduled = [];
  const game = {
    player: { x: 0, y: 0, cast() {} }, hp: 1000, time: 1, stats: { maxHp: 1000, areaMult: 1 },
    enemiesInRadius: (x, y, r) => [target, nearby, far, flank].filter(e => Math.hypot(e.x - x, e.y - y) <= r),
    damageEnemy: (enemy, damage, status) => hits.push({ enemy, damage, ...status }),
    applyStatus: (enemy, status) => statuses.push({ enemy, ...status }),
    addBuff: (...buff) => buffs.push(buff),
    schedule: (delay, fn) => scheduled.push({ delay, fn }),
    fxRoom: () => true,
  };
  const run = () => {
    assert.equal(weapon.fire(game), true);
    scheduled.sort((a, b) => a.delay - b.delay).forEach(({ fn }) => fn());
  };
  return { weapon, game, run, hits, statuses, buffs, target, nearby, far, flank };
}

test("each Glast Heim promotion unlocks one matching skill with an available icon", () => {
  const { icons } = JSON.parse(readFileSync(new URL(
    "../ro-survivors-frontend-2026-12-02/assets/manifest.json", import.meta.url,
  )));
  const ids = new Set();
  for (const route of routes) {
    const hero = character(route);
    const { id, icon } = advancedSkillFor(hero);
    assert.ok(isAdvancedSkill(id));
    assert.ok(icons[icon], icon);
    assert.equal(advancedSkillFor({ ...hero, advancedJob: undefined }), undefined);
    assert.equal(advancedSkillFor({ ...hero, dev: true }), undefined);
    ids.add(id);
  }
  assert.equal(ids.size, routes.length);
  assert.equal(advancedSkillFor({ job: "bard", advancedJob: "clown", look: { gender: "f" } }), undefined);
  assert.equal(advancedSkillFor({ job: "star_gladiator", advancedJob: "lord_knight" }), undefined);
});

test("each advancement has one five-rank talent that modifies its own skill", () => {
  const talents = {};
  const jobs = [...new Set(routes.map(([id]) => id)), "soul_linker"].map(id => ({ id }));
  registerAdvancedTalents(talents, jobs, english => english);
  assert.equal(Object.keys(talents).length, 13);
  for (const route of routes) {
    const hero = character(route);
    const skill = advancedSkillFor(hero);
    const talent = talents[advancedTalentIdFor(hero)];
    assert.equal(talent.job, hero.job);
    assert.equal(talent.branch, ADVANCED_TALENT_BRANCH);
    assert.equal(talent.maxRank, 5);
    assert.equal(talent.mod.skill, skill.id);
    assert.equal(talent.mod.per.cd, 0.03);
    assert.equal(advancedTalentIdFor({ ...hero, advancedJob: undefined }), undefined);
  }
  assert.equal(talents["advanced_assumptio.mastery"].mod.per.duration, 0.1);
});

test("all thirteen skills cast their advertised damage, control or protection", () => {
  const outcomes = routes.map(route => {
    const f = fixture(route, 0.5);
    f.run();
    assert.ok(f.hits.every(hit => hit.src === f.weapon.id && hit.damage > 0), route.join("/"));
    assert.ok(f.hits.length || f.buffs.length, route.join("/"));
    return f;
  });
  const [knight, paladin, wizard, sage, sniper, clown, gypsy, priest, monk, assassin, rogue, smith, creator] = outcomes;
  assert.equal(knight.hits.length, 5);
  assert.ok(knight.hits.every(hit => hit.enemy === knight.target));
  assert.equal(paladin.game.hp, 950);
  assert.equal(wizard.hits.filter(hit => hit.enemy === wizard.target).length, 4);
  assert.ok(sage.hits.every(hit => hit.blind > 0 && hit.slow > 0));
  assert.ok(sniper.hits.some(hit => hit.enemy === sniper.far && hit.critBonus === 0.15));
  assert.ok(!sniper.hits.some(hit => hit.enemy === sniper.flank));
  assert.equal(clown.statuses[0].enemy, clown.target);
  assert.equal(clown.hits.filter(hit => hit.enemy === clown.target).length, 2);
  assert.ok(gypsy.hits.every(hit => hit.slow === 2));
  assert.deepEqual(priest.buffs, [["advancedWard", 0.3, 5, priest.weapon.id]]);
  assert.ok(monk.hits.every(hit => hit.stun > 0));
  assert.ok(assassin.hits.find(hit => hit.enemy === assassin.target).damage >
    assassin.hits.find(hit => hit.enemy === assassin.nearby).damage);
  assert.ok(rogue.hits.every(hit => hit.mark === 0.15));
  assert.ok(smith.hits.every(hit => hit.weaken === 0.2));
  assert.equal(creator.hits.filter(hit => hit.enemy === creator.target).length, 4);
});

test("solid walls block a shot and remote visuals cannot apply effects or spend life", () => {
  const sniper = fixture(routes[4]);
  sniper.game.walk = { lineClear: (_x, _y, targetX) => targetX < 200 };
  sniper.run();
  assert.ok(!sniper.hits.some(hit => hit.enemy === sniper.far));

  const paladin = fixture(routes[1]);
  paladin.game.hp = 350;
  assert.equal(paladin.weapon.fire(paladin.game), false);
  assert.equal(paladin.weapon.fire(paladin.game, { kind: "enemy", e: paladin.target }, true), true);
  assert.equal(paladin.game.hp, 350);
  assert.deepEqual(paladin.hits, []);

  const priest = fixture(routes[7]);
  assert.equal(priest.weapon.fire(priest.game, { kind: "self", r: 0 }, true), true);
  assert.deepEqual(priest.buffs, []);
});
