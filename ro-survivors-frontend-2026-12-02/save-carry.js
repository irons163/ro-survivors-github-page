import {compressSave, decodeSaveCode, encodeSaveCodes} from "./save-code.js";
import {progressDigest} from "./cloud-save-sync.js";

// Private servers are other origins with their own storage. The save travels
// in the URL fragment, which browsers never send to the web server. A same-tab
// navigation also leaves the other site no window handle to this page.
export const carryPrefix = "#ro-carry=";
// Firefox refuses URLs above 1 MiB, the lowest limit among current browsers.
const maxURL = 1000000;
const linksKey = "ro-survivors.private-servers.v1";
const maxLinks = 40;
const maxSeen = 8;
const validDigest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const validTrip = value => typeof value === "string" && /^[a-f0-9-]{36}$/.test(value);
export const local = host => ["localhost", "127.0.0.1", "[::1]"].includes(host);

// The folder that serves index.html identifies a site. Plain HTTP is only for
// a local game and is never accepted in the list of a published site.
export function siteURL(value, page = globalThis.location?.href) {
  let url;
  try { url = new URL(value); } catch { return null; }
  const dev = url.protocol === "http:" && local(url.hostname) && page && local(new URL(page).hostname);
  if ((url.protocol !== "https:" && !dev) || url.username || url.password || url.search || url.hash) return null;
  return new URL(".", url).href;
}

export function currentSite(page = location.href) {
  const url = new URL(page);
  url.search = url.hash = "";
  return new URL(".", url).href;
}

// Every link remembers the saves this slot has exchanged with one site. Only
// digests are kept: enough to tell which side moved on, never a second save.
export function readLinks(storage = localStorage) {
  try {
    const links = JSON.parse(storage.getItem(linksKey) ?? "[]");
    return Array.isArray(links) ? links.filter(link => link && typeof link.site === "string" &&
      typeof link.slot === "string" && validTrip(link.trip) && Array.isArray(link.seen)) : [];
  } catch { return []; }
}

function remember(storage, link, digests) {
  const seen = [...new Set([...digests, ...link.seen])].filter(validDigest).slice(0, maxSeen);
  const next = {...link, seen};
  const others = readLinks(storage).filter(item => item.trip !== link.trip || item.slot !== link.slot);
  // Without this record a later visit asks the player instead of guessing.
  try { storage.setItem(linksKey, JSON.stringify([next, ...others].slice(0, maxLinks))); }
  catch (error) { console.warn("Private server link", error.name); }
  return next;
}

export function originLink(slot, storage = localStorage) {
  return readLinks(storage).find(link => link.slot === slot && link.origin) ?? null;
}

export async function departure({site, slot, save, from = currentSite(), storage = localStorage}) {
  const digest = await progressDigest(save.data);
  const link = readLinks(storage).find(item => item.site === site && item.slot === slot)
    ?? {site, slot, trip: crypto.randomUUID(), seen: [], origin: false};
  const seen = [digest, ...link.seen.filter(value => value !== digest)].slice(0, maxSeen);
  const packed = await compressSave(JSON.stringify({carry: 1, from, trip: link.trip, seen, save}));
  const [code] = encodeSaveCodes(packed);
  const url = site + carryPrefix + code;
  if (url.length > maxURL) throw Object.assign(new Error("Save too large for a link"), {code: "too-large"});
  remember(storage, link, [digest]);
  return url;
}

export async function readArrival(hash) {
  const value = JSON.parse(await decodeSaveCode(hash.slice(carryPrefix.length)));
  // A developer may try a published site from a local game. The way back must
  // then lead to that computer, which nobody else can use as a server.
  const from = siteURL(value?.from, "http://localhost/");
  if (value?.carry !== 1 || !from || !validTrip(value.trip) || !Array.isArray(value.seen) ||
      !value.seen.every(validDigest) || !value.save) throw new Error("Invalid carried save");
  return {from, trip: value.trip, seen: value.seen.slice(0, maxSeen), save: value.save};
}

// Anyone can write a fragment. Its history counts only if this browser already
// shared that trip ID with the same site.
export function findLinks({from, trip}, storage = localStorage) {
  return readLinks(storage).filter(link => link.trip === trip && link.site === from);
}

// "same"     both sides hold this save
// "empty"    nothing here to lose
// "forward"  the sender already had this side's save and then moved on
// "behind"   this side already had the arriving save and then moved on
// "conflict" both moved on, or the relation is unknown: the player decides
export function compareArrival({localDigest, hasLocal, incomingDigest, seen, link}) {
  if (localDigest === incomingDigest) return "same";
  if (!hasLocal) return "empty";
  const senderKnows = Boolean(link) && seen.includes(localDigest);
  const alreadyHere = Boolean(link) && link.seen.includes(incomingDigest);
  // Restoring an old backup makes both true. Never guess in that case.
  if (senderKnows === alreadyHere) return "conflict";
  return senderKnows ? "forward" : "behind";
}

// Keep a link even when the arriving save was declined, so the player can
// still go back. Only an accepted save counts as shared.
export function recordArrival({arrival, slot, digests = [], storage = localStorage}) {
  const link = findLinks(arrival, storage).find(item => item.slot === slot)
    ?? {site: arrival.from, slot, trip: arrival.trip, seen: [], origin: true};
  return remember(storage, link, digests);
}
