import assert from "node:assert/strict";
import test from "node:test";
import { advancedOutfit, advancedOutfitPalette, paintAdvancedOutfit } from "../ro-survivors-frontend-2026-12-02/standalone-advanced-outfits.js";
import { glastAdvancement } from "../ro-survivors-frontend-2026-12-02/standalone-glast-heim-story.js";
import { validateLook } from "../ro-survivors-frontend-2026-12-02/standalone-town-protocol.js";
import { validatePartyProfile } from "../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js";

const jobs = [
  "knight", "crusader", "wizard", "sage", "hunter", "bard",
  "priest", "monk", "assassin", "rogue", "blacksmith", "alchemist",
];

test("all advancement routes resolve to their own outfit across both bodies and Peco mounts", () => {
  const outfits = new Set();
  for (const job of jobs) {
    for (const gender of ["m", "f"]) {
      const id = glastAdvancement({ job, look: { gender } }).id;
      assert.equal(advancedOutfit(job, gender), id);
      outfits.add(id);
    }
  }
  assert.equal(outfits.size, 13);
  assert.equal(advancedOutfit("knight_peco", "f"), "lord_knight");
  assert.equal(advancedOutfit("crusader_peco", "m"), "paladin");
  assert.equal(advancedOutfit("swordsman", "m"), undefined);
  assert.equal(advancedOutfit("soul_linker", "f"), undefined);
  assert.equal(advancedOutfit("bard", "unknown"), undefined);
});

test("outfit colors only tint the intended cloth ramp and preserve more of a selected dye", () => {
  const palette = new Uint8ClampedArray(256 * 4).fill(210);
  const outfit = { id: "lord_knight", gender: "m" };
  const normal = advancedOutfitPalette(palette, outfit, false);
  const dyed = advancedOutfitPalette(palette, outfit, true);
  assert.deepEqual(normal.slice(0, 24 * 4), palette.slice(0, 24 * 4));
  assert.deepEqual(normal.slice(32 * 4), palette.slice(32 * 4));
  assert.ok(normal[25 * 4] < dyed[25 * 4] && dyed[25 * 4] < palette[25 * 4]);
  assert.equal(normal[25 * 4 + 3], palette[25 * 4 + 3]);
});

test("an outfit uses each body frame once and compensates for the native rear head anchor", () => {
  const translations = [], operations = [];
  const context = new Proxy({}, {
    get: (_target, key) => (...args) => {
      if (key === "translate") translations.push(args);
      if (key === "save" || key === "restore") operations.push(key);
    },
  });
  const poses = [[[0,0,-60]], [], [], [], [[1,11,-78]], [], [], []];
  const sheet = {
    frames: [[0,0,40,72,20,64], [42,0,40,72,20,64]],
    actions: { idle: { dirs: poses }, walk: { dirs: poses } },
  };
  paintAdvancedOutfit(context, sheet, advancedOutfit("knight", "m"), false);
  assert.deepEqual(translations, [[20,4], [62,3]]);
  assert.deepEqual(operations, ["save","restore","save","restore"]);
});

test("town and party appearance validation preserve only the approved outfit flag format", () => {
  const look = { job: "bard", gender: "f", hair: 1, hairColor: 0, cloth: 2, advancedOutfit: true };
  const allowedJobs = new Set(jobs);
  assert.equal(validateLook(look, allowedJobs).advancedOutfit, true);
  assert.equal(validatePartyProfile({ name: "Luna", look }).look.advancedOutfit, true);
  const invalid = { ...look, advancedOutfit: "gypsy" };
  assert.equal(validateLook(invalid, allowedJobs).advancedOutfit, undefined);
  assert.equal(validatePartyProfile({ name: "Luna", look: invalid }).look.advancedOutfit, undefined);
});
