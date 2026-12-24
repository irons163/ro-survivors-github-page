import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { canChangeGender, changeGender, changedLook } from "../ro-survivors-frontend-2026-12-02/standalone-gender-npc.js";

const root = new URL("../ro-survivors-frontend-2026-12-02/", import.meta.url);
const { heads, bodies } = JSON.parse(readFileSync(new URL("assets/manifest.json", root))).characters;
const styles = gender => Object.keys(heads[gender]).map(Number).sort((a, b) => a - b);
const look = { gender: "f", hair: 83, hairColor: 2, cloth: 1 };

test("every other job and hairstyle has artwork after the change", () => {
  for (const [job, genders] of Object.entries(bodies)) {
    if (!canChangeGender({ job, look })) continue;
    for (const gender of Object.keys(genders)) for (const hair of styles(gender)) {
      const next = changedLook({ ...look, gender, hair }, styles);
      assert.notEqual(next.gender, gender);
      assert.ok(bodies[job][next.gender], job);
      assert.ok(heads[next.gender][next.hair], String(hair));
    }
  }
});

test("only the chosen character changes, and only its gender and hair", () => {
  const saved = new Map([["a", { id: "a", job: "priest", level: 60, look }], ["b", { id: "b", job: "knight", look }]]);
  const game = { styles, load: id => structuredClone(saved.get(id)), save: character => saved.set(character.id, character) };
  assert.equal(changeGender("a", game), true);
  assert.deepEqual(saved.get("a"), { id: "a", job: "priest", level: 60, look: { ...look, gender: "m", hair: saved.get("a").look.hair } });
  assert.deepEqual(saved.get("b").look, look);
  assert.equal(changeGender("missing", game), false);
  assert.equal(changeGender("b", { ...game, save() {} }), false, "a failed save is reported");
});

test("bards and dancers are refused", () => {
  for (const gender of ["m", "f"]) {
    assert.equal(canChangeGender({ job: "bard", look: { ...look, gender } }), false);
    assert.equal(canChangeGender({ job: "archer", promotion: "bard", look: { ...look, gender } }), false);
    assert.equal(canChangeGender({ job: "archer", look: { ...look, gender } }), true);
  }
});
