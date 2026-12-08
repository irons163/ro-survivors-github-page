import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const build = new URL("../ro-survivors-frontend-2026-12-02/build/", import.meta.url);
const main = readFileSync(new URL("main-B5fPZH1M.js", build), "utf8");
const soul = readFileSync(new URL("soul_linker-JI7_ZzFw.js", build), "utf8");
const DESC = "Al morir, aparece un botón en el resumen para levantarte con toda la vida y seguir la partida. Una vez por partida.";

function slice(start, end) {
  assert.equal(main.split(start).length - 1, 1, `unique start: ${start}`);
  const from = main.indexOf(start), to = main.indexOf(end, from);
  assert.ok(to > from, `following boundary: ${end}`);
  return main.slice(from, to);
}
const plain = value => JSON.parse(JSON.stringify(value));

// The shipped perk catalog and purchase/loadout functions, run verbatim against a stub account.
function chronicler(points, account = { perks: {}, perksOff: [] }) {
  const context = { iC: () => points, wa: () => account, ad() {} };
  vm.createContext(context);
  vm.runInContext([
    slice("const Bi=[", "function Yu("),
    slice("function Yu(", "const bg="),
  ].join("\n").replace("const Bi=", "var Bi="), context);
  return { ...context, account };
}

test("the Chronicler sells Revive as a single 20-point perk", () => {
  const { Bi } = chronicler(0);
  assert.deepEqual(plain(Bi.find(perk => perk.id === "revive")),
    { id: "revive", name: "Revivir", icon: "revive", desc: DESC, cost: [20] });
  assert.equal(Bi.at(-1).id, "revive", "listed after the roll perks");
});

test("Revive needs 20 unspent points and then grants one use per run", () => {
  const poor = chronicler(19);
  assert.equal(poor.PI("revive"), false);
  assert.equal(poor._I().revive, 0);

  const rich = chronicler(20);
  assert.equal(rich.PI("revive"), true);
  assert.equal(rich._I().revive, 1);
  assert.equal(rich.kb(rich.account), 0, "the 20 points are spent");
  assert.equal(rich.PI("revive"), false, "only one level");
});

function element(id) {
  return {
    id, className: "ro-btn primary", textContent: "", onclick: null, removed: false, before: null,
    remove() { this.removed = true; },
  };
}
// The shipped offer, run verbatim with a minimal DOM: the game-over buttons and window listeners.
function run(options = {}) {
  const calls = [], listeners = new Map();
  const restart = element("btn-restart");
  let revive = null;
  restart.before = node => { revive = node; calls.push(["insert", node.id]); };
  const game = {
    perksLeft: { revive: options.revive ?? 1 }, trapAt: options.trapAt ?? -1, state: "playing",
    reviveDeclined: options.reviveDeclined,
    perkRevive() { calls.push(["perkRevive"]); this.state = "playing"; },
  };
  const context = {
    W: game, Ht: { id: options.hero ?? "hero" }, Js: false, Ot: options.Ot ?? null, Ko: null, er: false,
    d: text => text,
    Te: () => restart,
    DC: (_game, win, settled) => calls.push(["DC", win, settled]),
    ve: id => calls.push(["hide", id]),
    Ts: () => calls.push(["save"]),
    Pc: (...args) => calls.push(["Pc", ...args]),
    document: { createElement: () => element("btn-revive") },
    window: {
      addEventListener: (type, fn) => listeners.set(type, fn),
      removeEventListener: (type, fn) => listeners.get(type) === fn && listeners.delete(type),
    },
  };
  vm.createContext(context);
  vm.runInContext(slice("function standaloneReviveOffer(", "function Pc("), context);
  const offered = context.standaloneReviveOffer(options.win ?? false, options.abandon ?? false);
  return { game, calls, listeners, restart, revive: () => revive, offered };
}

test("dying with Revive unused shows the unsettled results with Revive and End run buttons", () => {
  const { offered, calls, restart, revive, listeners, game } = run();
  assert.equal(offered, true);
  assert.equal(game.state, "over");
  assert.deepEqual(calls, [["DC", false, null], ["insert", "btn-revive"]], "nothing is settled yet");
  assert.equal(revive().textContent, "👼 Revivir");
  assert.equal(revive().className, "ro-btn primary");
  assert.equal(restart.textContent, "Terminar partida");
  assert.equal(restart.className, "ro-btn");
  assert.ok(listeners.has("pagehide"), "leaving the page settles instead of keeping the pre-death save");
});

test("Revive spends the perk, brings the player back and saves the resumed run", () => {
  const { calls, game, revive, restart, listeners } = run();
  revive().onclick();
  assert.equal(game.perksLeft.revive, 0);
  assert.deepEqual(calls.slice(2), [["hide", "gameover"], ["perkRevive"], ["save"]]);
  assert.equal(revive().removed, true);
  assert.equal(restart.className, "ro-btn primary");
  assert.equal(listeners.has("pagehide"), false);
});

test("End run, or leaving the page, settles the death normally without offering again", () => {
  for (const leave of [r => r.restart.onclick(), r => r.listeners.get("pagehide")()]) {
    const result = run();
    leave(result);
    assert.equal(result.game.reviveDeclined, true);
    assert.equal(result.game.perksLeft.revive, 1);
    assert.deepEqual(result.calls.at(-1), ["Pc", false]);
    assert.equal(result.listeners.has("pagehide"), false);
  }
});

test("no offer on wins, abandons, co-op, the dev hero, the death trap, or once used or declined", () => {
  for (const options of [
    { win: true }, { abandon: true }, { Ot: {} }, { hero: "dev" }, { trapAt: -2 },
    { revive: 0 }, { reviveDeclined: true },
  ]) {
    const { offered, calls } = run(options);
    assert.equal(offered, false, JSON.stringify(options));
    assert.deepEqual(calls, []);
  }
});

test("the game asks for the offer before settling a death, and revives at full HP", () => {
  assert.match(main, /function Pc\(a,e=!1\)\{var g;if\(!W\|\|!Ht\)return;if\(W\.endless\)return Js\?void 0:dW\(a,e\);if\(standaloneReviveOffer\(a,e\)\)return;/);
  const body = slice("perkRevive(){", "revivePlayer(e){");
  const announced = [], knocked = [];
  const game = {
    player: { dead: true, x: 5, y: 6, revive() { this.dead = false; } },
    stats: { maxHp: 480 }, hp: 0, deathTimer: 0.4, state: "over",
    addFx() {}, events: { onAnnounce: text => announced.push(text) },
    enemiesInRadius: (x, y, r) => (assert.deepEqual([x, y, r], [5, 6, 200]), [{ id: 1 }]),
    applyStatus: (enemy, status) => knocked.push([enemy.id, status.knock]),
  };
  const context = { ze: () => ({}), H: { play() {} }, d: text => text, game };
  vm.createContext(context);
  vm.runInContext(`game.perkRevive=function ${body.slice("perkRevive".length)};game.perkRevive();`, context);
  assert.equal(game.player.dead, false);
  assert.equal(game.hp, 480);
  assert.equal(game.state, "playing");
  assert.deepEqual(announced, ["¡Revives!"]);
  assert.deepEqual(knocked, [[1, 400]]);
});

test("item and talent revives stay automatic and untouched by the perk", () => {
  assert.match(main, /if\(this\.hp<=0&&this\.revivesUsed<this\.stats\.revives\)\{this\.revivesUsed\+\+/);
  assert.match(main, /this\.revivesUsed=this\.stats\.revives,this\.hp=0,this\.player\.die\(\)/);
  assert.doesNotMatch(main, /perksMax\.revive/);
  assert.match(main, /W\.perksLeft=c\?\{reroll:0,reroll_card:0,banish:0,banish_up:0,focus:0,revive:0\}:_I\(\)/);
});

test("Revive's texts are translated in every language", () => {
  const pairs = key => [...soul.matchAll(new RegExp(`"?${key}"?:"([^"]*)"`, "g"))].map(m => m[1]);
  assert.deepEqual(pairs("Revivir"), ["Revive", "復活", "Reviver", "復活"]);
  assert.deepEqual(pairs("Terminar partida"), ["End run", "ランを終了", "Encerrar partida", "結算"]);
  assert.deepEqual(pairs(DESC), [
    "When you die, a button on the results screen brings you back at full HP to keep playing. Once per run.",
    "死亡時、結果画面のボタンでHP全快で復活し、ランを続けられます。1回のランにつき1回。",
    "Ao morrer, um botão no resumo levanta você com toda a vida para continuar a partida. Uma vez por partida.",
    "死亡後，結算畫面會出現復活按鈕，可滿血復活並繼續這局。每局一次。",
  ]);
  assert.match(main, /focus:"🎯",revive:"👼",deity:"🌟"/);
});
