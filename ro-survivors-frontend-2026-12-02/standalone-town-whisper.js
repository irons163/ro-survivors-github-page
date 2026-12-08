import { TOWN_MAP, cleanText, validPeerId, validWhisperKey } from "./standalone-town-protocol.js";

import {validTownPartyMessage} from "./standalone-town-party-protocol.js";

const encode = value => btoa(String.fromCharCode(...new Uint8Array(value))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const decode = value => Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), character => character.charCodeAt(0));
const utf8 = new TextEncoder();
const header = (packet, room) => utf8.encode(JSON.stringify([1, TOWN_MAP, room, packet.from, packet.to, packet.messageId, packet.kind]));
const receipts = new WeakMap();
async function peerId(publicKey) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", utf8.encode(`ro-town-whisper-key-v1:${publicKey}`)));
  const hex = Array.from(digest.slice(0, 16), value => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// Standard Web Crypto ECDH + AES-GCM. Only the ephemeral public key is placed
// in Presence; the private key stays non-extractable and in browser memory.
// https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey
// https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams
export async function createWhisperIdentity() {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveKey"]);
  const publicKey = encode(await crypto.subtle.exportKey("raw", pair.publicKey));
  // Bind a guest session to its key, so advertising somebody else's session ID
  // with a substituted public key cannot redirect their private messages.
  const id = await peerId(publicKey);
  const keys = new Map();
  async function key(value) {
    if (!validWhisperKey(value)) throw new Error("Invalid whisper key");
    if (!keys.has(value)) {
      const promise = crypto.subtle.importKey("raw", decode(value), { name: "ECDH", namedCurve: "P-256" }, false, [])
        .then(async peer => ({ id: await peerId(value), aes: await crypto.subtle.deriveKey({ name: "ECDH", public: peer }, pair.privateKey, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]) }));
      keys.set(value, promise);
      if (keys.size > 500) keys.delete(keys.keys().next().value);
    }
    return keys.get(value);
  }
  return Object.freeze({
    id, publicKey,
    async seal(peerKey, packet, room, text = "") {
      const peer = await key(peerKey);
      if (packet.from !== id || packet.to !== peer.id) throw new Error("Whisper session key mismatch");
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const body = utf8.encode(JSON.stringify(packet.kind === "party" ? {party: validTownPartyMessage(text)} : { text: cleanText(text) }));
      const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: header(packet, room), tagLength: 128 }, peer.aes, body);
      return { ...packet, iv: encode(iv), body: encode(ciphertext) };
    },
    async open(peerKey, packet, room) {
      if (!packet || !validPeerId(packet.from) || !validPeerId(packet.to) || !validPeerId(packet.messageId)
          || !["message", "ack", "party", "party-ack"].includes(packet.kind) || typeof packet.iv !== "string" || !/^[A-Za-z0-9_-]{16}$/.test(packet.iv)
          || typeof packet.body !== "string" || !/^[A-Za-z0-9_-]{24,1024}$/.test(packet.body)) throw new Error("Invalid whisper packet");
      const peer = await key(peerKey);
      if (packet.to !== id || packet.from !== peer.id) throw new Error("Whisper session key mismatch");
      const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(packet.iv), additionalData: header(packet, room), tagLength: 128 }, peer.aes, decode(packet.body));
      const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plaintext));
      return packet.kind === "party" ? validTownPartyMessage(value.party) : cleanText(value.text);
    },
  });
}

export function createWhisperTransport({ id, room, identity, getPeer, online, sendInbox, onWhisper, onParty = () => {}, timeout = 6000 }) {
  const pending = new Map(), received = receipts.get(identity) ?? new Set();
  receipts.set(identity, received);
  let closed = false, receiving = 0;
  const packet = (to, messageId, kind) => ({ from: id, to, messageId, kind });
  const finish = (messageId, value) => {
    const request = pending.get(messageId);
    if (!request) return;
    clearTimeout(request.timer); pending.delete(messageId); request.resolve(value);
  };
  return {
    async send(peer, text, kind = "message") {
      if (!["message", "party"].includes(kind) || kind === "party" && !validTownPartyMessage(text)) return {ok: false, reason: "invalid"};
      if (closed || !online()) return { ok: false, reason: "offline" };
      if (!validWhisperKey(peer?.whisperKey)) return { ok: false, reason: "unsupported" };
      if (pending.size >= 8) return { ok: false, reason: "wait" };
      const messageId = crypto.randomUUID();
      let encrypted;
      try { encrypted = await identity.seal(peer.whisperKey, packet(peer.id, messageId, kind), room, text); }
      catch { return { ok: false, reason: "unsupported" }; }
      if (closed || !online()) return { ok: false, reason: "offline" };
      return new Promise(resolve => {
        pending.set(messageId, { peer: peer.id, ack: kind === "party" ? "party-ack" : "ack", resolve, timer: setTimeout(() => finish(messageId, { ok: false, reason: "timeout" }), timeout) });
        void sendInbox(peer.id, encrypted).then(ok => {
          if (!ok) finish(messageId, { ok: false, reason: "offline" });
        }).catch(() => finish(messageId, { ok: false, reason: "offline" }));
      });
    },
    async receive(value) {
      if (closed || !online() || receiving >= 16 || value?.to !== id || value.from === id) return;
      const peer = getPeer(value.from);
      if (!peer?.whisperKey) return;
      receiving++;
      try {
        const text = await identity.open(peer.whisperKey, value, room);
        if (closed || !online() || getPeer(peer.id)?.whisperKey !== peer.whisperKey) return;
        if (["ack", "party-ack"].includes(value.kind)) {
          if (pending.get(value.messageId)?.peer === peer.id && pending.get(value.messageId)?.ack === value.kind) finish(value.messageId, { ok: true });
          return;
        }
        if (!text) return;
        const seen = `${peer.id}:${value.messageId}`;
        if (!received.has(seen)) {
          received.add(seen);
          if (received.size > 500) received.delete(received.values().next().value);
          if (value.kind === "party") onParty({ id: peer.id, name: peer.name, data: text });
          else onWhisper({ id: peer.id, name: peer.name, text, messageId: value.messageId });
        }
        const ack = await identity.seal(peer.whisperKey, packet(peer.id, value.messageId, value.kind === "party" ? "party-ack" : "ack"), room);
        if (!closed && online()) await sendInbox(peer.id, ack);
      } catch { /* Reject undecryptable, forged or malformed inbox messages. */ }
      finally { receiving--; }
    },
    disconnect() {
      for (const messageId of pending.keys()) finish(messageId, { ok: false, reason: "offline" });
    },
    close() {
      closed = true;
      for (const messageId of pending.keys()) finish(messageId, { ok: false, reason: "offline" });
    },
  };
}
