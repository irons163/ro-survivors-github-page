// Serialized into downstream-only Pages output before any game code executes.
export async function prepareQaPages({ source, worker }) {
  const qaRoot = new URL("./", worker);
  const fork = location.hostname === "irons163.github.io" && qaRoot.pathname === "/ro-survivors-github-page/qa/";
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
  if ((!fork && !local) || !location.pathname.startsWith(qaRoot.pathname)) {
    throw new Error("QA 入口僅供下游 irons163 測試站使用");
  }

  // A more specific worker owns only /qa/. Its versioned QA caches never write
  // or delete normal caches, and its request queue pauses on HTTP 429.
  const sw = navigator.serviceWorker;
  if (!sw) throw new Error("此瀏覽器無法隔離 QA 載入，請使用支援 HTTPS 的一般瀏覽器重試");
  sw.addEventListener("message", event => {
    if (event.data?.type !== "qa-rate-limited" || !Number.isFinite(event.data.retryAt)) return;
    window.__RO_QA_RATE_UNTIL__ = event.data.retryAt;
    window.dispatchEvent(new CustomEvent("ro-qa-rate-limited", { detail: event.data.retryAt }));
  });
  await sw.register(worker, { scope: qaRoot.href, updateViaCache: "none" });
  if (sw.controller?.scriptURL !== worker) {
    await new Promise((resolve, reject) => {
      const done = () => {
        if (sw.controller?.scriptURL !== worker) return;
        cleanup(); resolve();
      };
      const timer = setTimeout(() => { cleanup(); reject(new Error("QA 載入隔離逾時，請重新整理再試")); }, 15000);
      function cleanup() { clearTimeout(timer); sw.removeEventListener("controllerchange", done); }
      sw.addEventListener("controllerchange", done);
      done();
    });
  }
  sw.controller.postMessage({ type: "qa-warm-entry" });

  const prefix = `qa:ro-survivors:v1:${qaRoot.pathname}:`;
  let resetting = false;
  const nativeStores = [window.localStorage, window.sessionStorage];
  function storage(native) {
    const names = () => Array.from({ length: native.length }, (_, i) => native.key(i))
      .filter(key => key?.startsWith(prefix)).map(key => key.slice(prefix.length));
    const methods = {
      getItem: key => native.getItem(prefix + String(key)),
      setItem: (key, value) => { if (!resetting) native.setItem(prefix + String(key), String(value)); },
      removeItem: key => native.removeItem(prefix + String(key)),
      clear: () => { for (const key of names()) native.removeItem(prefix + key); },
      key: index => names()[Number(index)] ?? null,
    };
    return new Proxy(Object.create(null), {
      get: (_target, key) => key === "length" ? names().length
        : Object.hasOwn(methods, key) ? methods[key] : typeof key === "string" ? methods.getItem(key) ?? undefined : undefined,
      set: (_target, key, value) => { methods.setItem(key, value); return true; },
      deleteProperty: (_target, key) => { methods.removeItem(key); return true; },
      ownKeys: names,
      has: (_target, key) => Object.hasOwn(methods, key) || names().includes(key),
      getOwnPropertyDescriptor: (_target, key) => names().includes(key)
        ? { configurable: true, enumerable: true, writable: true, value: methods.getItem(key) } : undefined,
    });
  }
  for (const [index, name] of ["localStorage", "sessionStorage"].entries()) {
    const wrapped = storage(nativeStores[index]);
    // Fail closed when storage is unavailable, rather than using normal saves.
    wrapped.setItem("__qa_probe__", "1"); wrapped.removeItem("__qa_probe__");
    Object.defineProperty(window, name, { value: wrapped });
  }
  window.addEventListener("storage", event => {
    if (event.key === null || !event.key.startsWith(prefix)) event.stopImmediatePropagation();
    else Object.defineProperty(event, "key", { value: event.key.slice(prefix.length) });
  }, true);
  if (window.BroadcastChannel) {
    const NativeChannel = window.BroadcastChannel;
    window.BroadcastChannel = class extends NativeChannel {
      constructor(name) { super(prefix + String(name)); }
    };
  }
  // Keep module-level database use in the same QA namespace too.
  if (window.indexedDB) {
    const native = window.indexedDB;
    Object.defineProperty(window, "indexedDB", { value: new Proxy(native, {
      get(target, key) {
        if (["open", "deleteDatabase"].includes(key)) return (name, ...args) => target[key](prefix + String(name), ...args);
        if (key === "databases") return async () => (await target.databases()).filter(db => db.name?.startsWith(prefix)).map(db => ({ ...db, name: db.name.slice(prefix.length) }));
        const value = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) });
  }
  // The game's updater is disabled only in the generated QA bundle. This stub
  // cannot update/unregister either the normal or the QA worker.
  window.__RO_QA_WORKER__ = {
    controller: null,
    register: async () => { throw new Error("QA 使用獨立載入，不註冊遊戲離線快取"); },
    addEventListener() {}, getRegistrations: async () => [],
  };
  window.__RO_QA_SOURCE_URL__ = new URL(source, document.baseURI).href;
  const reset = () => {
    if (!window.confirm("清除所有 QA 測試存檔？正常遊戲存檔不會變更。")) return;
    resetting = true;
    window.localStorage.clear(); window.sessionStorage.clear();
    // The scoped IndexedDB wrapper above only deletes this QA profile's
    // progress and history. Open game connections close on versionchange.
    const databases = window.indexedDB ? ["ro-survivors.progress.v1", "ro-survivors.save-history.v1"] : [];
    Promise.all(databases.map(name => new Promise(done => {
      const request = window.indexedDB.deleteDatabase(name);
      request.onsuccess = request.onerror = request.onblocked = done;
    }))).then(() => location.reload());
  };
  // Exports remain usable for QA, but their filenames identify test progress.
  document.addEventListener("click", event => {
    const link = event.target?.closest?.("a[download]");
    if (link && !link.download.startsWith("qa-")) link.download = `qa-${link.download}`;
  }, true);
  return { reset };
}
