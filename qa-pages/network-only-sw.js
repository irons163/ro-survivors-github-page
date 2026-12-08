// Historical filename retained for existing registrations. Reuse versioned QA
// caches and bound requests instead of bypassing every cache on every reload.
const NORMAL_ASSETS = "__QA_NORMAL_ASSETS__";
const NORMAL_SHELL = "__QA_NORMAL_SHELL__";
const PACKS = __QA_ASSET_PACKS__;
const scope = new URL(self.registration.scope);
const root = new URL("../", scope);
const prefix = `qa-pages:${scope.href}:`;
const assetsName = prefix + NORMAL_ASSETS;
const shellName = prefix + NORMAL_SHELL;
const inflight = new Map();
const packLoads = new Map();
const queue = [];
let active = 0, nextStart = 0, coolingUntil = 0, timer;

function limitedResponse() {
  return new Response("GitHub Pages temporarily rate limited QA requests", {
    status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil((coolingUntil - Date.now()) / 1000))) },
  });
}
function drain() {
  if (active >= 4 || !queue.length) return;
  const delay = coolingUntil > Date.now() ? 0 : Math.max(0, nextStart - Date.now());
  if (delay) { clearTimeout(timer); timer = setTimeout(drain, delay); return; }
  const { request, resolve, reject } = queue.shift();
  if (coolingUntil > Date.now()) { resolve(limitedResponse()); drain(); return; }
  active++; nextStart = Date.now() + 125; // At most 8 starts/second, 4 concurrent.
  fetch(request).then(async response => {
    if (response.status === 429) {
      const value = response.headers.get("Retry-After");
      const seconds = value && /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value ?? "") - Date.now();
      coolingUntil = Date.now() + Math.max(60000, Number.isFinite(seconds) ? seconds : 0);
      for (const client of await self.clients.matchAll({ type: "window" }).catch(() => [])) {
        if (client.url.startsWith(scope.href)) client.postMessage({ type: "qa-rate-limited", retryAt: coolingUntil });
      }
    } else if (response.body) {
      await response.clone().arrayBuffer(); // Keep a slot until the body arrives.
    }
    return response;
  }).then(resolve, reject).finally(() => { active--; drain(); });
  drain();
}
function network(request) {
  return new Promise((resolve, reject) => { queue.push({ request, resolve, reject }); drain(); });
}
async function read(cacheName, request) {
  try { return await caches.match(request, { cacheName, ignoreVary: true }); } catch { return undefined; }
}
async function packedAsset(relative) {
  const slash = relative.indexOf("/"), group = relative.slice(0, slash), file = relative.slice(slash + 1);
  if (slash < 0 || !Object.hasOwn(PACKS, group)) return undefined;
  let pending = packLoads.get(group);
  if (!pending) {
    pending = (async () => {
      const request = new Request(new URL(PACKS[group], scope));
      const cached = await read(assetsName, request);
      const response = cached ?? await network(request);
      if (response.status !== 200) { packLoads.delete(group); return { error: response }; }
      const data = await response.clone().json();
      if (!cached) try { await (await caches.open(assetsName)).put(request, response.clone()); } catch { /* quota: keep the in-memory pack */ }
      return { data };
    })().catch(error => { packLoads.delete(group); throw error; });
    packLoads.set(group, pending);
  }
  const pack = await pending;
  if (pack.error) return pack.error.clone();
  if (!Object.hasOwn(pack.data, file)) return undefined;
  const entry = pack.data[file], bytes = Uint8Array.from(atob(entry.body), char => char.charCodeAt(0));
  return new Response(bytes, { headers: { "Content-Type": entry.type } });
}
async function load(request) {
  const url = new URL(request.url);
  if (url.origin !== scope.origin || !["GET", "HEAD"].includes(request.method)) return Response.error();
  const asset = url.pathname.startsWith(new URL("assets/", root).pathname);
  const cacheName = asset ? assetsName : shellName;
  const normalName = asset ? NORMAL_ASSETS : NORMAL_SHELL;
  const fresh = request.mode === "navigate" || url.pathname.endsWith("/") || /\/(?:index\.html|status\.json)$/.test(url.pathname);
  const cacheable = request.method === "GET" && !request.headers.has("range");
  const cached = cacheable && (await read(cacheName, request) || await read(normalName, request));
  if (cached && !fresh) return cached;
  if (asset && cacheable) {
    const packed = await packedAsset(decodeURIComponent(url.pathname.slice(new URL("assets/", root).pathname.length)));
    if (packed) return packed;
  }
  try {
    const response = await network(new Request(request, { cache: fresh ? "no-cache" : "default" }));
    if (response.status === 429 && cached) return cached;
    if (cacheable && response.status === 200) {
      try { await (await caches.open(cacheName)).put(request, response.clone()); } catch { /* quota: keep normal saves and keep playing */ }
    }
    return response;
  } catch (error) { if (cached) return cached; throw error; }
}
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil((async () => {
  // Only this QA scope's outdated caches; never delete or write normal caches.
  for (const name of await caches.keys()) if (name.startsWith(prefix) && ![assetsName, shellName].includes(name)) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener("message", event => {
  if (event.data?.type !== "qa-warm-entry" || !event.source?.url?.startsWith(scope.href)) return;
  if (coolingUntil > Date.now()) event.source.postMessage({ type: "qa-rate-limited", retryAt: coolingUntil });
  event.waitUntil((async () => {
    const request = new Request(scope.href, { cache: "no-cache" });
    if (await read(shellName, request)) return;
    const response = await network(request);
    if (response.status === 200) await (await caches.open(shellName)).put(request, response);
  })().catch(() => {}));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const key = `${request.method}:${request.url}:${request.headers.get("range") ?? ""}`;
  let pending = inflight.get(key);
  if (!pending) {
    pending = load(request).finally(() => inflight.delete(key));
    inflight.set(key, pending);
  }
  event.respondWith(pending.then(response => response.clone()));
});
