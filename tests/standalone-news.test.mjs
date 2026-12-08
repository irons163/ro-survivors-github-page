import assert from "node:assert/strict";
import { test } from "node:test";

const previous = { version: "1.1.0", date: "2026 年 12 月 6 日", changes: ["[新增] 南門多人聊天室"] };
const current = { version: "1.2.0", date: "2026 年 12 月 7 日", changes: ["[新增] 夢羅克金字塔"], history: [previous] };
let nextModule = 0;

async function load(metadata, { ok = true, offline = false } = {}) {
  const originalFetch = globalThis.fetch;
  const module = await import(`../ro-survivors-frontend-2026-12-02/standalone-news.js?test=${++nextModule}`);
  globalThis.fetch = async url => {
    assert.ok(url.pathname.endsWith("/release.json"), "release data stays relative to the shipped module");
    if (offline) throw new Error("offline fixture");
    return { ok, json: async () => metadata };
  };
  try {
    const result = await module.loadStandaloneReleaseNotes();
    return { result, stored: module.standaloneReleaseNotes(), latest: module.standaloneLatestRelease() };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test("a new release preserves the previous version as a separate, older news entry", async () => {
  const { result, stored, latest } = await load(current);
  assert.equal(stored, result);
  assert.ok(result.startsWith("## 1.2.0 — 2026 年 12 月 7 日\n"));
  assert.ok(result.includes("## 1.1.0 — 2026 年 12 月 6 日\n"));
  assert.ok(result.indexOf("夢羅克金字塔") < result.indexOf("南門多人聊天室"));
  assert.equal((result.match(/^## /gm) ?? []).length, 2);
  assert.deepEqual(latest, { version: current.version, date: current.date, changes: current.changes });
});

test("existing release files without an archive still render their player notes", async () => {
  const { result } = await load(previous);
  assert.ok(result.startsWith("## 1.1.0 — 2026 年 12 月 6 日\n"));
  assert.ok(result.includes("[新增] 南門多人聊天室"));
  assert.equal((result.match(/^## /gm) ?? []).length, 1);
});

test("invalid and duplicate archive entries cannot hide or duplicate a valid release", async () => {
  const { result } = await load({ ...current, history: [
    null, {}, { ...previous, changes: [] }, previous, previous,
    { ...current, changes: ["duplicate current entry"] },
  ] });
  assert.equal((result.match(/^## 1\.2\.0 /gm) ?? []).length, 1);
  assert.equal((result.match(/^## 1\.1\.0 /gm) ?? []).length, 1);
  assert.ok(!result.includes("duplicate current entry"));
});

test("missing, offline or invalid current notes leave the native original history available", async () => {
  for (const [metadata, options] of [
    [current, { ok: false }], [current, { offline: true }],
    [null, {}], [{ ...current, changes: [] }, {}],
  ]) {
    const { result, stored, latest } = await load(metadata, options);
    assert.equal(result, "");
    assert.equal(stored, "");
    assert.equal(latest, null);
  }
});
