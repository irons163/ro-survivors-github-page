import test from "node:test";
import assert from "node:assert/strict";
import { GameAudio, SoundBank } from "../ro-survivors-frontend-2026-12-02/standalone-audio.js";

test("sound requests share one decode and back off on transient errors without caching failures", async () => {
  let now = 0, hits = 0, decodes = 0;
  const bank = new SoundBank(async () => ++hits === 1 ? new Response("", { status: 503 }) : new Response("audio"), () => now);
  const context = { decodeAudioData() { decodes++; return { length: 55 }; } };
  const pending = bank.load("shared.wav", context);
  assert.equal(bank.load("shared.wav", context), pending);
  assert.equal(await pending, null);
  assert.equal(await bank.load("shared.wav", context), null);
  assert.equal(hits, 1);
  now = 5001;
  const buffer = await bank.load("shared.wav", context);
  assert.equal(await bank.load("shared.wav", context), buffer);
  assert.equal(hits, 2);
  assert.equal(decodes, 1);
  assert.equal(bank.pending.size, 0);
});

test("unlock downloads nothing, first hit plays once, mute and voice limits apply to pending audio", async t => {
  const connects = { connect(node) { return node; } };
  const sources = [], calls = [];
  class FakeContext {
    destination = {};
    createDynamicsCompressor() { return { ...connects, threshold: {}, knee: {}, ratio: {}, attack: {}, release: {} }; }
    createGain() { return { ...connects, gain: { setTargetAtTime() {} } }; }
    createBufferSource() { return { ...connects, start() { sources.push(this); } }; }
    decodeAudioData() { return { length: 250000, numberOfChannels: 1 }; }
  }
  for (const [key, value] of Object.entries({ AudioContext: FakeContext, window: new EventTarget(), document: new EventTarget() })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]);
  }
  const settings = { muted: true, master: 1, sfx: 1, ui: 1, ambient: 1 };
  const assets = { sounds: new Map([["a", "hit.wav"], ["b", "hit.wav"], ["c", "other.wav"]]) };
  const audio = new GameAudio(assets, settings, callback => callback(), data => Object.assign(settings, data));
  audio.bank = new SoundBank(async url => { calls.push(url); return new Response("audio"); });
  audio.unlock();
  audio.play("a");
  assert.deepEqual(calls, []);
  audio.toggleMute();
  audio.play("a", 1, 1);
  audio.play("a", 1, 1);
  await audio.bank.pending.get("hit.wav");
  assert.deepEqual(calls, ["hit.wav"]);
  assert.equal(sources.length, 1);
  audio.play("a", 1, 1);
  assert.equal(sources.length, 1);
  sources[0].onended();
  audio.play("b");
  assert.equal(sources.length, 2);
  assert.deepEqual(audio.memory(), { mb: 1, playing: 1 });
  audio.play("c");
  audio.toggleMute();
  await audio.bank.pending.get("other.wav");
  assert.equal(sources.length, 2);
  assert.deepEqual(calls, ["hit.wav", "other.wav"]);
});

test("music waits for unlock and volume, and switching songs cancels the old transfer", t => {
  const events = [];
  class Track {
    dataset = {};
    play() { events.push("play " + this.src); this.paused = false; return Promise.resolve(); }
    pause() { events.push("pause " + this.src); this.paused = true; }
    removeAttribute(name) { assert.equal(name, "src"); delete this.src; }
    load() { assert.equal(this.src, undefined); events.push("cancel"); }
  }
  for (const [key, value] of Object.entries({ Audio: Track, window: new EventTarget(), document: new EventTarget() })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]);
  }
  const settings = { music: 1, master: 1, muted: false };
  const audio = new GameAudio({bgm:new Map([["title","title.mp3"],["town","town.mp3"]])},settings,()=>{},()=>{});
  audio.music("title");
  assert.deepEqual(events, []);
  audio.ctx = {};
  settings.muted = true;
  audio.applyVolumes();
  assert.deepEqual(events, []);
  settings.muted = false;
  audio.applyVolumes();
  audio.music("title");
  audio.music("town");
  assert.equal(audio.bgmEl.preload, "none");
  assert.deepEqual(events, ["play title.mp3","pause title.mp3","cancel","play town.mp3"]);
});
