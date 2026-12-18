// Historical filename retained for existing registrations. Reuse versioned QA
// caches and bound requests instead of bypassing every cache on every reload.
const NORMAL_ASSETS = "__QA_NORMAL_ASSETS__";
const NORMAL_SHELL = "__QA_NORMAL_SHELL__";
const PACKS = __QA_ASSET_PACKS__;
const scope = new URL(self.registration.scope);
const root = new URL("../", scope);
const collisionPath = new URL("build/collision.wasm", root).pathname;
const collisionHash = "__QA_COLLISION_HASH__";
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
  const stream = request.destination === "audio" || request.headers.has("range");
  const path = new URL(request.url).pathname;
  const timed = !stream && (path === collisionPath || path.startsWith(root.pathname + "assets/") ||
    path.startsWith(scope.pathname + "asset-pack-") || path.startsWith(scope.pathname + "map-"));
  const controller = timed ? new AbortController() : null;
  const deadline = controller?.signal;
  let idleTimer;
  function progress() {
    if (!controller) return;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => controller.abort(), 90000);
  }
  progress();
  const signal = deadline && AbortSignal.any && request.signal
    ? AbortSignal.any([request.signal, deadline]) : deadline;
  fetch(request, signal ? { signal } : undefined).then(async response => {
    if (response.status === 429) {
      const value = response.headers.get("Retry-After");
      const seconds = value && /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value ?? "") - Date.now();
      coolingUntil = Date.now() + Math.max(60000, Number.isFinite(seconds) ? seconds : 0);
      for (const client of await self.clients.matchAll({ type: "window" }).catch(() => [])) {
        if (client.url.startsWith(scope.href)) client.postMessage({ type: "qa-rate-limited", retryAt: coolingUntil });
      }
    } else if (response.body && !stream) {
      // Keep the queue slot until the complete response is available. A
      // slow but active transfer must not trigger hundreds of smaller files.
      const reader = response.clone().body.getReader();
      progress();
      while (!(await reader.read()).done) progress();
    }
    return response;
  }).then(resolve, reject).finally(() => { clearTimeout(idleTimer); active--; drain(); });
  drain();
}
function network(request) {
  const path = new URL(request.url).pathname;
  // Queue limits and 429 cooldown apply to every request. Don't let cosmetic
  // requests in a stage picker time out the map, its index, or the WASM.
  const priority = path === collisionPath || /\/game-[0-9a-f]{16}\.js$/.test(path) ? 0 :
    /\/(?:map|models|manifest|startup-packs)\.json$|\/maps\/[^/]+\/[^/]+\.bin$|\/packs\/startup-/.test(path) ? 1 : 2;
  return new Promise((resolve, reject) => {
    const task = { request, resolve, reject, priority };
    const i = queue.findIndex(next => next.priority > priority);
    if (i === -1) queue.push(task);
    else queue.splice(i, 0, task);
    drain();
  });
}
async function read(cacheName, request) {
  try { return await caches.match(request, { cacheName, ignoreVary: true }); } catch { return undefined; }
}
async function validCollision(response) {
  if (response.status !== 200) return false;
  try {
    const digest = await crypto.subtle.digest("SHA-256", await response.clone().arrayBuffer());
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("") === collisionHash;
  } catch { return false; }
}
async function packedAsset(relative) {
  const slash = relative.indexOf("/"), group = relative.slice(0, slash), file = relative.slice(slash + 1);
  if (slash < 0 || !Object.hasOwn(PACKS, group)) return undefined;
  const catalog = PACKS[group];
  const packName = typeof catalog === "string" ? catalog : catalog[file] ?? catalog.default;
  if (typeof packName !== "string") return undefined;
  let pending = packLoads.get(packName);
  if (!pending) {
    pending = (async () => {
      const request = new Request(new URL(packName, scope));
      const cached = await read(assetsName, request);
      const response = cached ?? await network(request);
      if (response.status !== 200) { packLoads.delete(packName); return { error: response }; }
      const data = await response.clone().json();
      if (!cached) try { await (await caches.open(assetsName)).put(request, response.clone()); } catch { /* quota: keep the in-memory pack */ }
      return { data };
    })().catch(error => { packLoads.delete(packName); throw error; });
    packLoads.set(packName, pending);
  }
  let pack;
  try { pack = await pending; }
  catch (error) { if (group === "maps" || group === "sprites" || group === "parts") return undefined; throw error; }
  if (pack.error) return pack.error.status === 429 ? pack.error.clone() : undefined;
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
  // A map or sprite decoder rejected the previous HTTP 200. Neither cache
  // can repair that response, so bypass them for this request only.
  const reload = asset && request.cache === "reload";
  const collision = url.pathname === collisionPath;
  let cached;
  if (cacheable && !reload) {
    for (const name of [cacheName, normalName]) {
      const hit = await read(name, request);
      if (!hit) continue;
      if (!collision || await validCollision(hit)) { cached = hit; break; }
      // A damaged QA entry must not mask a valid offline copy in the normal cache.
      if (name === cacheName) {
        try { await (await caches.open(name)).delete(request, { ignoreVary: true }); } catch {}
      }
    }
  }
  if (cached && !fresh) return cached;
  if (asset && cacheable && !reload) {
    const packed = await packedAsset(decodeURIComponent(url.pathname.slice(new URL("assets/", root).pathname.length)));
    if (packed) return packed;
  }
  try {
    const response = await network(new Request(request, { cache: collision ? "no-store" : reload ? "reload" : fresh ? "no-cache" : "default" }));
    if (response.status === 429 && cached) return cached;
    if (cacheable && response.status === 200) {
      if (collision && !await validCollision(response)) return Response.error();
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
  // Start title assets with the QA bundle, after the isolated worker owns
  // this tab. A game request arriving mid-transfer shares the same promise.
  const warm = ["manifest.json", "startup-packs.json", ...(PACKS.title ?? [])];
  event.waitUntil(Promise.allSettled(warm.map(path => shared(new Request(new URL("assets/" + path, root),
    { cache: path.endsWith(".json") ? "no-cache" : "default" })))));
  event.waitUntil((async () => {
    const request = new Request(scope.href, { cache: "no-cache" });
    if (await read(shellName, request)) return;
    const response = await network(request);
    if (response.status === 200) await (await caches.open(shellName)).put(request, response);
  })().catch(() => {}));
});
function shared(request) {
  const key = `${request.method}:${request.cache}:${request.url}:${request.headers.get("range") ?? ""}`;
  let pending = inflight.get(key);
  if (!pending) {
    pending = load(request).finally(() => inflight.delete(key));
    inflight.set(key, pending);
  }
  return pending;
}
self.addEventListener("fetch", event => {
  const request = event.request;
  // Streaming media must reach the player at headers, so a scene switch can
  // cancel the previous track. Don't buffer or clone range responses.
  if (request.method === "GET" && (request.destination === "audio" || request.headers.has("range"))
      && new URL(request.url).origin === scope.origin) {
    event.respondWith(network(request));
    return;
  }
  event.respondWith(shared(request).then(response => response.clone()));
});
