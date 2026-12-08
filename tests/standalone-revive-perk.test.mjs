import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const build = new URL("../ro-survivors-frontend-2026-12-02/build/", import.meta.url);
const main = readFileSync(new URL("main-B5fPZH1M.js", build), "utf8");
const soul = readFileSync(new URL("soul_linker-JI7_ZzFw.js", build), "utf8");
const DESC = "Al caer, te levantas con toda la vida una vez más por partida.";

function slice(start, end) {
  assert.equal(main.split(start).length - 1, 1, `unique start: ${start}`);
  const from = main.indexOf(start), to = main.indexOf(end, from);
  assert.ok(to > from, `following boundary: ${end}`);
  return main.slice(from, to);
}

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
  const revive = Bi.find(perk => perk.id === "revive");
  assert.deepEqual(JSON.parse(JSON.stringify(revive)), { id: "revive", name: "Revivir", icon: "revive", desc: DESC, cost: [20] });
  assert.equal(Bi.at(-1).id, "revive", "listed after the roll perks");
});

test("Revive needs 20 unspent points and then grants one revive per run", () => {
  const poor = chronicler(19);
  assert.equal(poor.PI("revive"), false);
  assert.equal(poor._I().revive, 0);

  const rich = chronicler(20);
  assert.equal(rich.PI("revive"), true);
  assert.equal(rich.account.perks.revive, 1);
  assert.equal(rich._I().revive, 1);
  assert.equal(rich.kb(rich.account), 0, "the 20 points are spent");
  assert.equal(rich.PI("revive"), false, "only one level");
});

test("a run counts the perk on top of item and talent revives, including the instant-death trap", () => {
  assert.match(main, /if\(this\.hp<=0&&this\.revivesUsed<this\.stats\.revives\+\(this\.perksMax\.revive\?\?0\)\)\{this\.revivesUsed\+\+,this\.hp=this\.stats\.maxHp/);
  assert.match(main, /this\.revivesUsed=this\.stats\.revives\+\(this\.perksMax\.revive\?\?0\),this\.hp=0,this\.player\.die\(\)/);
  assert.equal(main.split("this.revivesUsed<this.stats.revives").length - 1, 1);
});

test("the Endless Tower keeps every Chronicler perk off, Revive included", () => {
  assert.match(main, /W\.perksLeft=c\?\{reroll:0,reroll_card:0,banish:0,banish_up:0,focus:0,revive:0\}:_I\(\),W\.perksMax=\{\.\.\.W\.perksLeft\}/);
});

test("Revive's name and description are translated in every language", () => {
  const expected = [
    ["Revive", "When you fall, get back up at full HP one extra time per run."],
    ["復活", "倒れたとき、1回のランにつき1回多くHP全快で復活します。"],
    ["Reviver", "Ao cair, levante-se com toda a vida uma vez a mais por partida."],
    ["復活", "倒下時以滿血復活，每局多一次。"],
  ];
  const names = [...soul.matchAll(/Revivir:"([^"]*)"/g)].map(m => m[1]);
  const descs = [...soul.matchAll(new RegExp(`"${DESC}":"([^"]*)"`, "g"))].map(m => m[1]);
  assert.deepEqual(names, expected.map(([name]) => name));
  assert.deepEqual(descs, expected.map(([, desc]) => desc));
  assert.match(main, /focus:"🎯",revive:"👼",deity:"🌟"/);
});
