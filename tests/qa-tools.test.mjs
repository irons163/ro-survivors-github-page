import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import { createQaSession, parseQaArgs } from "./qa-play.mjs";
import { instrumentQaBundle } from "./qa/inject.mjs";

const bundle = await readFile(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");

test("QA arguments require explicit cheats and reject unsupported speeds or remote targets", () => {
  assert.equal(parseQaArgs([]).lockHp, false);
  assert.equal(parseQaArgs([]).speed, 1);
  const enabled = parseQaArgs(["--lock-hp", "--speed", "5"]);
  assert.equal(enabled.lockHp, true);
  assert.equal(enabled.speed, 5);
  assert.throws(() => parseQaArgs(["--speed", "15"]));
  assert.throws(() => parseQaArgs(["--speed"]));
  assert.throws(() => parseQaArgs(["--checkout"]));
  assert.throws(() => parseQaArgs(["--url", "https://ro.philforge.com/"]));
});

test("game updates or repeated instrumentation fail closed", () => {
  assert.throws(() => instrumentQaBundle(bundle.replace("hurtPlayer(e,t,s=!1){", "hurtPlayer(e,t){")), /拒絕啟動/);
  assert.throws(() => instrumentQaBundle(bundle + "Co.STEP*5"), /拒絕啟動/);
  assert.throws(() => instrumentQaBundle(instrumentQaBundle(bundle)), /拒絕啟動/);
});

test("an already-cancelled QA launch does not start a browser or server", async () => {
  const controller = new AbortController();
  controller.abort(new Error("cancelled QA"));
  await assert.rejects(createQaSession({ signal: controller.signal }), /cancelled QA/);
});

test("actual ticker expression sets absolute 5x; disabling QA preserves normal and tower speeds", () => {
  const patched = instrumentQaBundle(bundle);
  const call = patched.match(/W\.advance\(u\.deltaMS\/1e3\*\(globalThis\.__RO_QA__.*?qc\)\)\)/)?.[0];
  assert.ok(call);
  for (const [tr, endless, native, tower, expected] of [
    [0, false, 1, 1, 1], [0, false, 3, 1, 3], [1, true, 1, 4, 4],
  ]) {
    for (const speed of [1, 5]) {
      let elapsed;
      vm.runInNewContext(call, {
        __RO_QA__: { speed }, u: { deltaMS: 100 }, tr, qc: native,
        lW: () => tower, W: { endless, advance: value => { elapsed = value; } },
      });
      assert.ok(Math.abs(elapsed - 0.1 * (speed === 5 ? 5 : expected)) < 1e-10);
    }
  }
});
