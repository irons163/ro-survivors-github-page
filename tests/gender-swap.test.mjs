import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { swapGender } from "../ro-survivors-frontend-2026-12-02/standalone-gender-swap.js";

const root = new URL("../ro-survivors-frontend-2026-12-02/", import.meta.url);
const { heads, bodies } = JSON.parse(readFileSync(new URL("assets/manifest.json", root))).characters;
const performers = ["bard", "clown", "gypsy"];

test("every other job and hairstyle has artwork after the swap", () => {
  for (const [job, genders] of Object.entries(bodies)) {
    if (performers.includes(job)) continue;
    for (const gender of Object.keys(genders)) for (const hair of Object.keys(heads[gender])) {
      const look = swapGender(job, { gender, hair: Number(hair) }, heads);
      assert.notEqual(look.gender, gender);
      assert.ok(bodies[job][look.gender], job);
      assert.ok(heads[look.gender][look.hair], hair);
    }
  }
});

test("bards and dancers keep their own appearance", () => {
  for (const job of performers) for (const gender of ["m", "f"]) {
    const look = { gender, hair: 5, hairColor: 1, cloth: 0 };
    assert.deepEqual(swapGender(job, look, heads), look);
  }
});

test("the saved appearance is not changed", () => {
  const look = Object.freeze({ gender: "f", hair: 83, hairColor: 2, cloth: 1 });
  const swapped = swapGender("priest", look, heads);
  assert.deepEqual([swapped.gender, swapped.hairColor, swapped.cloth], ["m", 2, 1]);
  assert.deepEqual(look, { gender: "f", hair: 83, hairColor: 2, cloth: 1 });
});
