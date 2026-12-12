import { glastAdvancement, hasGlastAdvancement } from "./standalone-glast-heim-story.js";

// The original skill IDs link each adaptation to its RO counterpart.
const skills = {
  lord_knight: {
    id: "advanced_spiral", source: "LK_SPIRALPIERCE", icon: "lk_spiralpierce",
    name: ["Spiral Thrust", "螺旋貫刺"],
    description: ["Pin the target in place and drill it with five quick thrusts.", "短暫定住目標，接著連續突刺五次。"],
    type: "single", tags: ["physical", "melee", "single", "burst", "neutral"],
    range: 210, damage: 18, cooldown: 6, castTime: 0.35, color: 0xfba45f, sound: "hit_sword",
    cast({ enemy, hit, repeat, show, point }) {
      show(point, 36);
      repeat(5, 0.12, index => hit(enemy, 1, index === 0 ? { stun: 0.7 } : {}));
    },
  },
  paladin: {
    id: "advanced_martyr", source: "PA_SACRIFICE", icon: "pa_sacrifice",
    name: ["Blood Oath", "血誓聖擊"],
    description: ["Spend 5% max HP for a holy blast. Max HP adds damage up to a cap. Casts above 35% HP.", "消耗最大生命 5% 引爆聖光。最大生命額外提高傷害，有上限。生命高於 35% 才會施放。"],
    type: "aoe", tags: ["physical", "melee", "area", "holy"],
    range: 175, radius: 106, damage: 78, cooldown: 8, color: 0xffcc67, sound: "ef_endure", noRepeat: true,
    canCast: game => game.hp > game.stats.maxHp * 0.35,
    cast({ game, enemy, point, area, visualOnly }) {
      if (!visualOnly && !game.god) game.hp = Math.max(1, game.hp - game.stats.maxHp * 0.05);
      const strength = 1 + Math.min(30, game.stats.maxHp * 0.018) / 78;
      area(point, target => target === enemy ? strength : strength * 0.7);
    },
  },
  high_wizard: {
    id: "advanced_gravity", source: "HW_GRAVITATION", icon: "hw_gravitation",
    name: ["Gravity Well", "重力陷域"],
    description: ["Create a gravity well at the target's position. Four pulses damage and slow enemies.", "在目標所在處形成重力場，四次脈衝持續傷害並減速敵人。"],
    type: "zone", tags: ["magic", "ground", "area", "persistent", "neutral"],
    ground: true, range: 460, radius: 135, damage: 27, cooldown: 9, castTime: 0.75, color: 0x999afa, sound: "ef_soulstrike",
    cast({ point, field }) {
      field(point, 4, 0.55, 1, { slow: 0.8 });
    },
  },
  professor: {
    id: "advanced_fog", source: "PF_FOGWALL", icon: "pf_fogwall",
    name: ["Veil of Mist", "迷霧之幕"],
    description: ["Leave mist at your feet. It deals light damage, blinds regular enemies and slows enemies inside.", "在腳下留下迷霧，持續造成少量傷害，使一般敵人失明，並減速範圍內的敵人。"],
    type: "zone", tags: ["magic", "ground", "area", "persistent", "water"],
    self: true, range: 180, radius: 145, damage: 15, cooldown: 10, color: 0x80d5c9, sound: "water_spray",
    cast({ point, field }) {
      field(point, 4, 0.65, 1, { blind: 0.75, slow: 0.95 });
    },
  },
  sniper: {
    id: "advanced_sharpshot", source: "SN_SHARPSHOOTING", icon: "sn_sharpshooting",
    name: ["Piercing Arrow Volley", "貫陣箭"],
    description: ["Fire through a long lane of enemies, with 15 percentage points of extra critical chance.", "向目標射出貫穿整條直線的箭矢，額外增加 15 個百分點的暴擊率。"],
    type: "aoe", tags: ["physical", "area", "projectile", "neutral"],
    range: 540, length: 590, width: 92, damage: 74, cooldown: 7.5, color: 0xffdc89, sound: "hit_arrow",
    cast({ point, line }) {
      line(point, { critBonus: 0.15 });
    },
  },
  clown: {
    id: "advanced_marionette", source: "CG_MARIONETTE", icon: "cg_marionette",
    name: ["Puppet Strings", "牽偶之弦"],
    description: ["Bind an enemy with strings. Two pulses strike nearby enemies from where you caught it.", "束縛一名敵人，以牽住它的位置為中心，兩次震擊附近敵人。"],
    type: "zone", tags: ["magic", "ground", "area", "persistent", "neutral"],
    range: 365, radius: 120, damage: 38, cooldown: 8, color: 0xf59cbf, sound: "mc_loud",
    cast({ game, enemy, point, field, visualOnly }) {
      if (!visualOnly) game.applyStatus(enemy, { stun: 1.1 });
      field(point, 2, 0.65, 1);
    },
  },
  gypsy: {
    id: "advanced_tarot", source: "CG_TAROTCARD", icon: "cg_tarotcard",
    name: ["Turning Fate", "命運翻牌"],
    description: ["Hit a group with one of three cards: heavy damage, a slow, or knockback.", "隨機翻出三種牌之一，對敵群造成重擊、緩速或擊退。"],
    type: "aoe", tags: ["magic", "ground", "area", "neutral"],
    range: 395, radius: 126, damage: 59, cooldown: 7.5, color: 0xcc9cf7, sound: "ef_soulstrike",
    cast({ point, area, random, visualOnly }) {
      const roll = visualOnly ? 0 : random();
      if (roll < 1 / 3) area(point, () => 1.35);
      else if (roll < 2 / 3) area(point, () => 0.9, { slow: 2 });
      else area(point, () => 0.9, { knock: 170 });
    },
  },
  high_priest: {
    id: "advanced_assumptio", source: "HP_ASSUMPTIO", icon: "hp_assumptio",
    name: ["Sanctifying Ward", "聖祐護幕"],
    description: ["When enemies approach, take 30% less damage for 5 seconds.", "敵人靠近時展開護幕，5 秒內減少 30% 受到的傷害。"],
    type: "buff", tags: ["buff", "holy"],
    self: true, range: 235, cooldown: 16, duration: 5, color: 0xffeab0, sound: "ef_angelus",
    cast({ game, point, show, duration, id, visualOnly }) {
      show(point, 68);
      if (!visualOnly) game.addBuff("advancedWard", 0.3, duration, id);
    },
  },
  champion: {
    id: "advanced_glacier_fist", source: "CH_TIGERFIST", icon: "ch_tigerfist",
    name: ["Tiger Lock Fist", "伏虎震拳"],
    description: ["Punch a nearby enemy and stun regular enemies in the shockwave.", "重拳震擊近身目標，並暈眩震波內的一般敵人。"],
    type: "aoe", tags: ["physical", "melee", "area", "neutral"],
    range: 165, radius: 108, damage: 73, cooldown: 7, color: 0xf5be7f, sound: "hit_fist1",
    cast({ enemy, point, area }) {
      area(point, target => target === enemy ? 1 : 0.65, { stun: 1.4 });
    },
  },
  assassin_cross: {
    id: "advanced_soul_rend", source: "ASC_BREAKER", icon: "asc_breaker",
    name: ["Soul Rend", "裂魂刃"],
    description: ["Send a blade of mixed physical and magical power that bursts on its target.", "擲出由物理與魔法能力共同強化的裂魂刃，在目標身上爆開。"],
    type: "aoe", tags: ["hybrid", "area", "ghost"],
    range: 375, radius: 95, damage: 102, cooldown: 7.5, castTime: 0.3, color: 0xe19cf0, sound: "ef_soulstrike",
    cast({ enemy, point, area }) {
      area(point, target => target === enemy ? 1 : 0.4);
    },
  },
  stalker: {
    id: "advanced_full_strip", source: "ST_FULLSTRIP", icon: "st_fullstrip",
    name: ["Expose Weakness", "卸甲破綻"],
    description: ["Mark enemies to take 15% more damage for 4 seconds. Bosses take 8% more.", "標記一群敵人，4 秒內受到的傷害增加 15%，首領增加 8%。"],
    type: "aoe", tags: ["physical", "area", "neutral"],
    range: 245, radius: 132, damage: 47, cooldown: 9, color: 0xa6d98e, sound: "hit_sword",
    cast({ point, area }) {
      area(point, () => 1, target => ({ mark: target.def.boss ? 0.08 : 0.15, markTime: 4 }));
    },
  },
  whitesmith: {
    id: "advanced_shatter", source: "WS_MELTDOWN", icon: "ws_meltdown",
    name: ["Shattering Swing", "碎械重擊"],
    description: ["Sweep enemies around you and weaken their attacks by 20% for 4 seconds.", "橫掃周圍敵人，4 秒內降低它們 20% 的攻擊傷害。"],
    type: "aoe", tags: ["physical", "melee", "area", "neutral"],
    self: true, range: 142, radius: 145, damage: 76, cooldown: 8, color: 0xf8a565, sound: "hammerfall",
    cast({ point, area }) {
      area(point, () => 1, { weaken: 0.2, weakenTime: 4 });
    },
  },
  creator: {
    id: "advanced_acid_bomb", source: "CR_ACIDDEMONSTRATION", icon: "cr_aciddemonstration",
    name: ["Corrosive Bomb", "腐蝕火瓶"],
    description: ["Throw a bomb that leaves a pool of acid. The initial blast deals extra damage to elites and bosses.", "投出炸瓶並留下腐蝕酸池，最初的爆炸對菁英和首領造成額外傷害。"],
    type: "zone", tags: ["hybrid", "ground", "area", "persistent", "neutral"],
    ground: true, range: 400, radius: 126, damage: 52, cooldown: 9, castTime: 0.45, color: 0xbbdf71, sound: "ef_poisonattack",
    cast({ point, area, field }) {
      area(point, target => target.elite || target.def.boss ? 1.5 : 1);
      field(point, 3, 0.6, 0.32, {}, 0.6);
    },
  },
};

const byId = new Map(Object.values(skills).map(skill => [skill.id, skill]));

export const isAdvancedSkill = id => byId.has(id);

export function advancedSkillFor(character) {
  return hasGlastAdvancement(character) ? skills[character.advancedJob] : undefined;
}

export const ADVANCED_TALENT_BRANCH = 3;
const talentId = skill => `${skill.id}.mastery`;

export function advancedTalentIdFor(character) {
  const skill = advancedSkillFor(character);
  return skill && talentId(skill);
}

export function registerAdvancedTalents(registry, jobs, text) {
  for (const { id: job } of jobs) {
    for (const gender of job === "bard" ? ["m", "f"] : ["m"]) {
      const advancement = glastAdvancement({ job, look: { gender } });
      if (!advancement) continue;
      const skill = skills[advancement.id];
      const ward = skill.type === "buff";
      const id = talentId(skill);
      registry[id] = {
        id, job, branch: ADVANCED_TALENT_BRANCH, row: 0, col: 1, icon: skill.icon, maxRank: 5,
        get name() { return text(...skill.name); },
        mod: { skill: skill.id, per: ward ? { duration: 0.1, cd: 0.03 } : { dmg: 0.08, cd: 0.03 } },
        desc(rank) {
          const bonus = (ward ? 10 : 8) * rank;
          return text(
            `${ward ? "Duration" : "Damage"} +${bonus}% and cooldown haste +${3 * rank} for this skill.`,
            `此技能${ward ? "持續時間" : "傷害"} +${bonus}%，冷卻加速 +${3 * rank}。`,
          );
        },
      };
    }
  }
}

function canHit(game, origin, enemy) {
  return !enemy.dead && !enemy.removed && enemy.hiddenUntil <= game.time &&
    (!game.walk || game.walk.lineClear(origin.x, origin.y, enemy.x, enemy.y));
}

function nearestVisible(game, range) {
  let nearest = null;
  let distance = range ** 2;
  const player = game.player;
  for (const enemy of game.enemiesInRadius(player.x, player.y, range)) {
    const squared = (enemy.x - player.x) ** 2 + (enemy.y - player.y) ** 2;
    if (squared >= distance || !canHit(game, player, enemy)) continue;
    nearest = enemy;
    distance = squared;
  }
  return nearest;
}

export function registerAdvancedSkills(registry, Weapon, { text, ring, decal, sound, random }) {
  class AdvancedWeapon extends Weapon {
    constructor(skill) {
      super(skill.id);
      this.skill = skill;
      this.type = skill.type;
      this.tags = skill.tags;
      this.element = skill.tags.at(-1);
      this.castTime = skill.castTime ?? 0;
      this.castKind = skill.radius ? "area" : "single";
      this.noRepeat = skill.noRepeat ?? false;
      if (skill.damage) this.cfg = { dmg: level => skill.damage * (1 + 0.16 * (level - 1)) };
    }

    aspects() {
      if (this.type === "buff") return ["cd", "duration"];
      return this.skill.radius || this.skill.width ? ["dmg", "cd", "area"] : ["dmg", "cd"];
    }

    cooldown() {
      return this.skill.cooldown;
    }

    aim(game) {
      const { skill } = this;
      if (skill.canCast && !skill.canCast(game)) return null;
      const enemy = nearestVisible(game, skill.range);
      if (!enemy) return null;
      if (skill.self) return { kind: "self", r: skill.radius ?? 0 };
      if (skill.ground) return { kind: "ground", x: enemy.x, y: enemy.y, r: skill.radius };
      return { kind: "enemy", e: enemy, all: [enemy] };
    }

    fire(game, aim = null, visualOnly = false) {
      const { skill } = this;
      aim ??= visualOnly ? null : this.aim(game);
      if (!aim || (!visualOnly && skill.canCast && !skill.canCast(game))) return false;
      const enemy = aim.kind === "enemy" ? aim.e : null;
      if (!visualOnly && enemy && !canHit(game, game.player, enemy)) return false;
      const source = aim.kind === "ground" ? aim : enemy ?? game.player;
      const point = { x: source.x, y: source.y };
      const origin = { x: game.player.x, y: game.player.y };
      const mod = this.mod(game);
      const scale = game.stats.areaMult * (1 + mod.area);
      const radius = (skill.radius ?? 0) * scale;
      const damage = (this.cfg?.dmg(this.level) ?? 0) * (1 + mod.dmg);
      this.shot = aim;
      if (aim.kind !== "self") {
        game.player.facingX = point.x - origin.x;
        game.player.facingY = point.y - origin.y;
      }
      game.player.cast();
      sound(skill.sound);

      const show = (at, size) => {
        if (game.fxRoom()) ring(game, at, size, skill.color, 340);
      };
      const hit = (target, ratio, status, from = origin) => {
        if (!visualOnly && canHit(game, from, target)) {
          game.damageEnemy(target, damage * ratio, { ...mod.hit, ...status, fromX: from.x, fromY: from.y });
        }
      };
      const repeat = (count, spacing, pulse, delay = 0) => {
        for (let index = 0; index < count; index++) {
          const time = index * spacing + delay;
          if (!time) pulse(index);
          else if (!visualOnly) game.schedule(time, () => {
            if (!game.player.dead) pulse(index);
          });
        }
      };
      const area = (at, ratio, status = {}, flash = true) => {
        if (flash) show(at, radius);
        if (visualOnly) return;
        for (const target of game.enemiesInRadius(at.x, at.y, radius)) {
          hit(target, ratio(target), typeof status === "function" ? status(target) : status, at);
        }
      };
      const field = (at, count, spacing, ratio, status = {}, delay = 0) => {
        const duration = (count - 1) * spacing + delay + 0.35;
        decal(game, { kind: "circle", ...at, r: radius }, skill.color, duration);
        if (!visualOnly) repeat(count, spacing, () => area(at, () => ratio, status, false), delay);
      };
      const line = (at, status) => {
        const dx = at.x - origin.x, dy = at.y - origin.y;
        const angle = dx || dy ? Math.atan2(dy, dx) : Math.atan2(game.player.facingY, game.player.facingX);
        const cos = Math.cos(angle), sin = Math.sin(angle);
        const { length } = skill, width = skill.width * scale;
        decal(game, { kind: "line", ...origin, ang: angle, len: length, w: width }, skill.color, 0.3);
        if (visualOnly) return;
        for (const target of game.enemiesInRadius(origin.x, origin.y, Math.hypot(length, width / 2))) {
          const x = target.x - origin.x, y = target.y - origin.y;
          const forward = x * cos + y * sin, side = Math.abs(y * cos - x * sin);
          if (forward >= 0 && forward <= length && side <= width / 2 + target.def.radius * 0.5) {
            hit(target, 1, status);
          }
        }
      };
      skill.cast({ game, id: this.id, duration: (skill.duration ?? 0) * (1 + mod.duration),
        enemy, point, show, hit, repeat, area, field, line, random, visualOnly });
      return true;
    }
  }

  for (const skill of byId.values()) {
    registry[skill.id] = {
      id: skill.id, icon: skill.icon, kind: "weapon", type: skill.type, tags: skill.tags, maxLevel: 8,
      get name() { return text(...skill.name); },
      desc: () => text(...skill.description),
      create: () => new AdvancedWeapon(skill),
    };
  }
}
