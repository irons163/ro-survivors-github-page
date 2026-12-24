import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { swapGender } from "../ro-survivors-frontend-2026-12-02/standalone-gender-swap.js";

const root = new URL("../ro-survivors-frontend-2026-12-02/", import.meta.url);
const { characters, equipment } = JSON.parse(readFileSync(new URL("assets/manifest.json", root)));
const { heads, bodies } = characters;

test("every job and hairstyle has artwork after the swap", () => {
  for (const [job, genders] of Object.entries(bodies)) for (const gender of Object.keys(genders)) {
    for (const hair of Object.keys(heads[gender])) {
      const swapped = swapGender(job, { gender, hair: Number(hair) }, {}, heads);
      assert.notEqual(swapped.look.gender, gender);
      assert.ok(bodies[swapped.job][swapped.look.gender], job);
      assert.ok(heads[swapped.look.gender][swapped.look.hair], hair);
    }
  }
});

test("bard weapons follow the visible gender", () => {
  for (const gender of ["m", "f"]) for (const weapon of Object.keys(equipment.weapons.bard[gender])) {
    const { look, equip } = swapGender("bard", { gender, hair: 1 }, { weapon: Number(weapon) }, heads);
    assert.ok(equipment.weapons.bard[look.gender][equip.weapon], weapon);
  }
});

test("the saved appearance and equipment are not changed", () => {
  const look = Object.freeze({ gender: "f", hair: 83, hairColor: 2, cloth: 1 }), equip = Object.freeze({ weapon: 1950, shield: 2101 });
  const swapped = swapGender("bard", look, equip, heads);
  assert.deepEqual(look, { gender: "f", hair: 83, hairColor: 2, cloth: 1 });
  assert.deepEqual(equip, { weapon: 1950, shield: 2101 });
  assert.equal(swapped.look.hairColor, 2);
  assert.equal(swapped.equip.shield, 2101);
});
