// Ant Hell: Maya's floor (anthell02), the first world boss. Phase one of the
// world boss is "Ant Nest Practice" (巢穴練習), a local run from the special
// dungeon NPC: same map, same queen and her three phases, driven by her own HP
// instead of a server-wide pool. It is not part of the expedition list and gives
// normal EXP only: no gear, cards or world boss rewards.
// Design: docs/world-boss-design.md.

export const ANT_NEST_STAGE = "ant_nest";

// The enraged queen of the last phase uses the client's darker Illusion Maya
// (ill_maya). Naming it in Maya's definition also makes the stage preload it.
export const MAYA_ENRAGED_SPRITE = "maya_enraged";

// Ant Hell residents, a Lv 44–50 band between Orc Village and Labyrinth Forest.
// Monster strength still comes from the stage's own scaling.
export const ANT_HELL_MONSTERS = Object.freeze([
  { id: "andre", name: "Andre", level: 44, hp: 5000, speed: 95, damage: 42, exp: 24, radius: 15 },
  { id: "piere", name: "Piere", level: 45, hp: 5100, speed: 105, damage: 42, exp: 25, radius: 15 },
  { id: "deniro", name: "Deniro", level: 45, hp: 5300, speed: 95, damage: 44, exp: 25, radius: 15 },
  { id: "vitata", name: "Vitata", level: 46, hp: 4700, speed: 80, damage: 38, exp: 26, radius: 16 },
  { id: "giearth", name: "Giearth", level: 47, hp: 5900, speed: 90, damage: 46, exp: 27, radius: 16 },
  { id: "soldier_andre", name: "Soldier Andre", level: 48, hp: 6800, speed: 100, damage: 48, exp: 29, radius: 17 },
  // Eggs never move or bite: break them before they hatch.
  { id: "ant_egg", name: "Ant Egg", level: 44, hp: 2600, speed: 0, damage: 0, exp: 6, radius: 15 },
  // The queen is drawn at twice a usual MVP's size (they show about 130–175 px
  // tall at scale 1.5; her own sprite is already 166 px), with a body to match.
  { id: "maya", name: "Maya", level: 50, hp: 26e5, speed: 100, damage: 120, exp: 3400, radius: 72, scale: 2, boss: "mvp",
    phaseSprite: MAYA_ENRAGED_SPRITE, summons: Object.freeze(["ant_egg", "soldier_andre"]) },
].map(Object.freeze));

// Race, element and size, as in the original client: every ant is an insect.
export const ANT_HELL_TRAITS = Object.freeze({
  andre: ["insect", "earth", "small"], piere: ["insect", "earth", "small"], deniro: ["insect", "earth", "small"],
  vitata: ["insect", "earth", "small"], giearth: ["demon", "earth", "small"], soldier_andre: ["insect", "earth", "medium"],
  ant_egg: ["formless", "neutral", "small"], maya: ["insect", "earth", "large"],
});

// Kills count at these levels for Base EXP, like the other native stages.
export const ANT_HELL_MOB_LEVELS = Object.freeze({
  andre: 44, piere: 45, deniro: 45, vitata: 46, giearth: 47, soldier_andre: 48, ant_egg: 44,
});

// Workers first, then the guards; the queen arrives at 2:00 and the waves thin
// out around her so the fight stays about her.
export const ANT_HELL_WAVES = Object.freeze([
  { from: 0, to: 60, pool: ["andre", "piere", "deniro"], perSecond: 1.4, maxAlive: 60 },
  { from: 60, to: 120, pool: ["andre", "piere", "deniro", "vitata", "giearth"], perSecond: 2.4, maxAlive: 110 },
  { from: 120, to: 300, pool: ["andre", "deniro", "giearth", "soldier_andre"], perSecond: 1.6, maxAlive: 80 },
  { from: 300, to: 600, pool: ["soldier_andre", "giearth", "vitata", "piere"], perSecond: 2.2, maxAlive: 110 },
].map(wave => Object.freeze({ ...wave, pool: Object.freeze(wave.pool) })));

// Scaling follows Orc Village's tier-3 curve one step up; the queen sits between
// Orc Hero and Baphomet in HP. The native map keeps its own lighting, and the run
// starts in the widest chamber (collision cells; the map centre is a cliff edge).
// A plain object like the game's other stage scripts, which runtime code may extend.
export const ANT_NEST_SCRIPT = {
  map: "anthell02", bgm: "ant_hell", start: [234, 241], waves: ANT_HELL_WAVES, mobLevels: ANT_HELL_MOB_LEVELS,
  runLength: 600, mobExp: 1.5, jobCap: 46, jobExp: 3.5,
  bosses: [{ t: 120, id: "maya" }],
  ramp: { hp: .104, damage: .3, gems: .25, full: 450, early: { hp: .24, until: 60 } },
  climb: 2.059, hpClimb: 2.091, mobHp: .791, mobAtk: .857, mobDmg: .75,
  mobCurve: { like: "payon_cave", mult: 1.3 * 1.15 * 1.1 * 1.12 * 1.12 * 1.12 },
  bossHp: { maya: Math.round(32e5 / .95) }, gemExp: 1.3,
};

// A world boss run is about the queen, but a fresh character starts at level 1:
// it needs a short, dense warm-up to pick up skills, and fodder and chests for
// the rest of the run. So in a world run (practice is unchanged):
// - the ants come at full speed from the start (no half-speed opening), many and
//   weak (mobHp), and the queen arrives at 0:30;
// - spawning goes on after she arrives (keepWaves), at a calmer rate;
// - an elite, which drops a chest, every 15 s (eliteEvery) instead of from 0:45.
// The player starts in the middle of the map, the large chamber whose south edge
// is the map centre (collision cells; the centre itself is the mouth of a narrow
// passage), and she emerges in the same chamber.
export const ANT_NEST_WORLD_WAVES = Object.freeze([
  { from: 0, to: 30, pool: ["andre", "piere", "deniro"], perSecond: 5, maxAlive: 90 },
  { from: 30, to: 1e9, pool: ["andre", "piere", "deniro", "giearth", "vitata", "soldier_andre"], perSecond: 2.5, maxAlive: 60 },
].map(wave => Object.freeze({ ...wave, pool: Object.freeze(wave.pool) })));
export const ANT_NEST_WORLD_LAYOUT = Object.freeze({
  start: Object.freeze([150, 136]), mvpAt: Object.freeze([162, 135]), bosses: Object.freeze([{ t: 30, id: "maya" }]),
  waves: ANT_NEST_WORLD_WAVES, mobHp: .35, fullStart: true, keepWaves: true, eliteEvery: 15,
});

// The queen's phases, by the share of HP she has left. In the world boss they
// will follow the server-wide pool; in practice they follow her own HP.
export const MAYA_PHASES = Object.freeze({ eggs: .66, enraged: .33 });
export const MAYA_ENRAGE = Object.freeze({ damage: 1.3, speed: 1.3, haste: .7 });
// Eggs hatch into Soldier Andre unless they are broken in time.
// The ring starts outside her (doubled) body.
export const MAYA_EGGS = Object.freeze({ count: 4, opening: 6, hatchSecs: 8, hatchInto: "soldier_andre", spread: [150, 270] });

export function mayaPhase(hp, maxHp) {
  const share = maxHp > 0 ? hp / maxHp : 0;
  return share <= MAYA_PHASES.enraged ? 3 : share <= MAYA_PHASES.eggs ? 2 : 1;
}

// Where the queen lays her eggs: a broken ring around her, so they surround the
// fight without landing on top of her.
export function mayaEggSpots(x, y, count, random) {
  const [near, far] = MAYA_EGGS.spread;
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2 + random() * .6;
    const distance = near + random() * (far - near);
    return { x: x + Math.cos(angle) * distance, y: y + Math.sin(angle) * distance };
  });
}

// Entering the practice: only solo for now. Party play comes with the world
// boss server (phase two).
export function antNestBlock(inParty) {
  return inParty ? "巢穴練習目前只能單人進行，請先離開隊伍。" : null;
}

// Text for the stage, its monsters and the queen's skills. The game's keys are
// its Spanish source strings.
export const ANT_HELL_TEXT = Object.freeze({
  "zh-TW": Object.freeze({
    "Jefe mundial": "世界王",
    "Expedición al nido": "蟻穴遠征",
    "Consigue 500 puntos en una caza de Maya (jefe mundial).": "在一場世界王蟻后討伐中拿到 500 討伐點。",
    "La reina ha caído": "女王倒下",
    "Participa en una caza en la que Maya cae para todos.": "參與一場全服擊敗蟻后的討伐（500 點以上）。",
    "Élite del hormiguero": "蟻穴精銳",
    "Termina una caza de Maya entre el 10 % mejor.": "在一場世界王討伐中進入前 10%。",
    "Azote de la reina": "蟻后剋星",
    "Termina una caza de Maya en 1.er puesto.": "在一場世界王討伐中拿下第 1 名。",
    "Golpe de gracia": "最後一擊",
    "Da el último golpe a la Maya de todos.": "給全服蟻后最後一擊。",
    "Veterano del nido": "蟻穴老兵",
    "Participa en 10 cazas de Maya.": "參與 10 場世界王討伐（每場 500 點以上）。",
    "Nido de hormigas": "螞蟻地獄", "Práctica del nido": "巢穴練習", "Práctica del nido: Maya": "巢穴練習：蟻后",
    Maya: "蟻后", Andre: "工蟻", Piere: "皮爾", Deniro: "迪尼羅", Vitata: "維塔塔", Giearth: "吉爾斯",
    "Soldier Andre": "兵蟻", "Ant Egg": "蟻卵",
    "Mandíbulas de la reina": "女王之顎", "Temblor del hormiguero": "天地震動", "Asalto subterráneo": "地底突襲",
    "¡Soldados, a mí!": "兵蟻，到我身邊！", "Puesta de huevos": "產卵", "Carga de la reina": "女王衝鋒",
    "Época de puesta": "產卵期", "Furia de la reina": "狂怒女王",
  }),
  en: Object.freeze({
    "Jefe mundial": "World boss",
    "Expedición al nido": "Nest Expedition",
    "Consigue 500 puntos en una caza de Maya (jefe mundial).": "Score 500 points in a Maya world boss hunt.",
    "La reina ha caído": "The Queen Has Fallen",
    "Participa en una caza en la que Maya cae para todos.": "Take part (500+ points) in a hunt where everyone defeats Maya.",
    "Élite del hormiguero": "Nest Elite",
    "Termina una caza de Maya entre el 10 % mejor.": "Finish a Maya hunt in the top 10%.",
    "Azote de la reina": "Bane of the Queen",
    "Termina una caza de Maya en 1.er puesto.": "Finish a Maya hunt in 1st place.",
    "Golpe de gracia": "Finishing Blow",
    "Da el último golpe a la Maya de todos.": "Land the last hit on everyone's Maya.",
    "Veterano del nido": "Nest Veteran",
    "Participa en 10 cazas de Maya.": "Take part in 10 Maya hunts (500+ points each).",
    "Nido de hormigas": "Ant Hell", "Práctica del nido": "Ant Nest Practice", "Práctica del nido: Maya": "Ant Nest Practice: Maya",
    "Soldier Andre": "Soldier Andre", "Ant Egg": "Ant Egg",
    "Mandíbulas de la reina": "Queen's Jaws", "Temblor del hormiguero": "Nest Tremor", "Asalto subterráneo": "Underground Assault",
    "¡Soldados, a mí!": "Soldiers, to me!", "Puesta de huevos": "Egg Laying", "Carga de la reina": "Queen's Charge",
    "Época de puesta": "Laying Season", "Furia de la reina": "Queen's Fury",
  }),
  "pt-BR": Object.freeze({
    "Jefe mundial": "Chefe mundial",
    "Expedición al nido": "Expedição ao Ninho",
    "Consigue 500 puntos en una caza de Maya (jefe mundial).": "Faça 500 pontos em uma caçada à Maya (chefe mundial).",
    "La reina ha caído": "A Rainha Caiu",
    "Participa en una caza en la que Maya cae para todos.": "Participe (500+ pontos) de uma caçada em que todos derrotam a Maya.",
    "Élite del hormiguero": "Elite do Ninho",
    "Termina una caza de Maya entre el 10 % mejor.": "Termine uma caçada à Maya entre os 10% melhores.",
    "Azote de la reina": "Flagelo da Rainha",
    "Termina una caza de Maya en 1.er puesto.": "Termine uma caçada à Maya em 1º lugar.",
    "Golpe de gracia": "Golpe de Misericórdia",
    "Da el último golpe a la Maya de todos.": "Dê o último golpe na Maya de todos.",
    "Veterano del nido": "Veterano do Ninho",
    "Participa en 10 cazas de Maya.": "Participe de 10 caçadas à Maya (500+ pontos cada).",
    "Nido de hormigas": "Formigueiro Infernal", "Práctica del nido": "Treino do Ninho", "Práctica del nido: Maya": "Treino do Ninho: Maya",
    "Soldier Andre": "Andre Soldado", "Ant Egg": "Ovo de Formiga",
    "Mandíbulas de la reina": "Mandíbulas da Rainha", "Temblor del hormiguero": "Tremor do Formigueiro", "Asalto subterráneo": "Ataque Subterrâneo",
    "¡Soldados, a mí!": "Soldados, comigo!", "Puesta de huevos": "Postura de Ovos", "Carga de la reina": "Investida da Rainha",
    "Época de puesta": "Época de Postura", "Furia de la reina": "Fúria da Rainha",
  }),
  ja: Object.freeze({
    "Jefe mundial": "ワールドボス",
    "Expedición al nido": "巣への遠征",
    "Consigue 500 puntos en una caza de Maya (jefe mundial).": "ワールドボス・マヤー討伐で500ポイントを獲得する。",
    "La reina ha caído": "女王陥落",
    "Participa en una caza en la que Maya cae para todos.": "全員でマヤーを撃破した討伐に参加する（500ポイント以上）。",
    "Élite del hormiguero": "巣の精鋭",
    "Termina una caza de Maya entre el 10 % mejor.": "マヤー討伐で上位10%に入る。",
    "Azote de la reina": "女王の天敵",
    "Termina una caza de Maya en 1.er puesto.": "マヤー討伐で1位になる。",
    "Golpe de gracia": "とどめの一撃",
    "Da el último golpe a la Maya de todos.": "全員のマヤーにとどめを刺す。",
    "Veterano del nido": "巣の古参",
    "Participa en 10 cazas de Maya.": "マヤー討伐に10回参加する（各500ポイント以上）。",
    "Nido de hormigas": "蟻地獄", "Práctica del nido": "巣の練習", "Práctica del nido: Maya": "巣の練習：マヤー",
    Maya: "マヤー", Andre: "アンドレ", Piere: "ピエール", Deniro: "デニーロ", Vitata: "ヴィタタ", Giearth: "ギアース",
    "Soldier Andre": "ソルジャーアンドレ", "Ant Egg": "蟻の卵",
    "Mandíbulas de la reina": "女王の顎", "Temblor del hormiguero": "巣の震動", "Asalto subterráneo": "地中強襲",
    "¡Soldados, a mí!": "兵隊よ、来い!", "Puesta de huevos": "産卵", "Carga de la reina": "女王の突撃",
    "Época de puesta": "産卵期", "Furia de la reina": "女王の怒り",
  }),
});

export function antHellText(lang, key) {
  const table = ANT_HELL_TEXT[lang];
  return table && Object.hasOwn(table, key) ? table[key] : undefined;
}
