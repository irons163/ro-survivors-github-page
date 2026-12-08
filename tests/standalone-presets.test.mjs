import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const main = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");
const start = main.indexOf("const STANDALONE_PRESETS_KEY=");
const end = main.indexOf("let Wr=", start);
assert.ok(start > 0 && end > start);
const source = main.slice(start, end);
const key = "ro-survivors.presets.v1";
const data = { v: 1, j: "swordsman", s: [10, 1, 1, 1, 1, 1], t: {}, e: {}, d: 0, p: "" };
const plain = value => JSON.parse(JSON.stringify(value));

function fixture({ storage = new Map(), standalone = true, prefix = "", failWrites = false } = {}) {
  const requests = [];
  class ApiError extends Error {}
  const context = {
    isStandaloneGame: () => standalone,
    ds: {
      getItem: name => storage.get(name) ?? null,
      setItem(name, value) {
        if (failWrites) throw new Error("Quota exceeded");
        storage.set(name, value);
      },
    },
    xa: name => prefix + name,
    d: text => text,
    en: () => true,
    Rt: ApiError,
    Zs: error => error.message,
    async et(method, path, body) {
      requests.push({ method, path, body });
      return { presets: [{ slot: 0, data }], name: "Online" };
    },
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return { ...context, requests, storage };
}

test("three slots survive a new session and remain isolated per character and storage namespace", async () => {
  const f = fixture();
  for (const slot of [2, 0, 1]) await f.OB("alice", slot, { ...data, d: slot });
  await f.OB("bob", 0, data);
  const reloaded = fixture({ storage: f.storage });
  assert.deepEqual(plain(await reloaded.NB("alice")).map(entry => entry.slot), [0, 1, 2]);
  assert.equal((await reloaded.NB("bob")).length, 1);
  assert.deepEqual(plain(await reloaded.NB("new-character")), []);
  const otherNamespace = fixture({ storage: f.storage, prefix: "test." });
  assert.deepEqual(plain(await otherNamespace.NB("alice")), []);
  assert.equal(f.requests.length, 0);
});

test("rename, overwrite and clear preserve the other slots and characters", async () => {
  const f = fixture();
  await f.OB("alice", 0, data);
  await f.OB("alice", 1, data);
  await f.OB("bob", 0, data);
  assert.equal(await f.FB("alice", 0, "  Boss build  "), "Boss build");
  await f.OB("alice", 0, { ...data, d: 2 });
  let entries = await f.NB("alice");
  assert.equal(entries[0].name, "Boss build");
  assert.equal(entries[0].data.d, 2);
  assert.equal(await f.FB("alice", 0, " "), null);
  assert.equal(Object.hasOwn((await f.NB("alice"))[0], "name"), false);
  await f.OB("alice", 0, null);
  entries = await f.NB("alice");
  assert.deepEqual(plain(entries).map(entry => entry.slot), [1]);
  f.zB("alice");
  assert.deepEqual(plain(await f.NB("alice")), []);
  assert.equal((await f.NB("bob")).length, 1);
});

test("missing or malformed storage opens as empty rather than requiring an account", async () => {
  for (const raw of ["{broken", "null", "[]", "42"]) {
    const f = fixture({ storage: new Map([[key, raw]]) });
    assert.deepEqual(plain(await f.NB("alice")), []);
  }
});

test("storage failures, missing rename targets and oversized presets report failure without replacing saved data", async () => {
  const storage = new Map([[key, JSON.stringify({ alice: [{ slot: 0, data }] })]]);
  const before = storage.get(key);
  const f = fixture({ storage, failWrites: true });
  await assert.rejects(f.OB("alice", 0, { ...data, d: 2 }), /No se ha podido guardar/);
  await assert.rejects(f.FB("alice", 0, "Renamed"), /No se ha podido guardar/);
  await assert.rejects(f.FB("alice", 1, "Missing"), /No se ha podido guardar/);
  await assert.rejects(f.OB("alice", 0, { text: "x".repeat(4097) }), /demasiado grande/);
  assert.equal(storage.get(key), before);
});

test("online mode keeps using the preset API without reading or writing local presets", async () => {
  const f = fixture({ standalone: false });
  await f.NB("hero one");
  await f.OB("hero one", 1, data);
  await f.FB("hero one", 1, " Online ");
  f.zB("hero one");
  assert.deepEqual(plain(f.requests), [
    { method: "GET", path: "presets?char=hero%20one" },
    { method: "POST", path: "presets/save", body: { char: "hero one", slot: 1, data } },
    { method: "POST", path: "presets/rename", body: { char: "hero one", slot: 1, name: "Online" } },
    { method: "POST", path: "presets/forget", body: { char: "hero one" } },
  ]);
  assert.equal(f.storage.size, 0);
});
