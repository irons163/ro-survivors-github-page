import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, realpath, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { instrumentQaBundle, installQaPanel } from "./qa/inject.mjs";

const repo = fileURLToPath(new URL("../", import.meta.url));
const gameDirectory = "ro-survivors-frontend-2026-12-02";

export function parseQaArgs(args) {
  const options = { checkout: repo, lockHp: false, speed: 1 };
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag === "--help" || flag === "-h") options.help = true;
    else if (flag === "--lock-hp") options.lockHp = true;
    else if (flag === "--speed" && ["1", "5"].includes(args[i + 1])) options.speed = Number(args[++i]);
    else if (flag === "--checkout" && args[i + 1] && !args[i + 1].startsWith("--")) options.checkout = path.resolve(args[++i]);
    else throw new Error(`不支援的參數或參數值：${flag}。使用 --help 查看用法。`);
  }
  return options;
}

async function startServer(checkout, signal) {
  const server = spawn("python3", [path.join(checkout, "serve_local.py"), "--no-browser", "--port", "0"], {
    cwd: checkout, stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "", stderr = "";
  server.stderr.on("data", data => { stderr = (stderr + data).slice(-2000); });
  try {
    const url = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(new Error("QA 本機伺服器未在 10 秒內啟動")), 10000);
      function finish(error, value) {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        server.stdout.off("data", onData);
        server.off("error", onError);
        server.off("exit", onExit);
        error ? reject(error) : resolve(value);
      }
      function onData(data) {
        output += data;
        const match = output.match(/http:\/\/127\.0\.0\.1:\d+\//);
        if (match) finish(null, match[0]);
      }
      function onError(error) { finish(error); }
      function onExit(code) { finish(new Error(`QA 伺服器結束（${code}）：${stderr}`)); }
      function onAbort() { server.kill(); finish(signal.reason); }
      server.stdout.on("data", onData);
      server.once("error", onError);
      server.once("exit", onExit);
      signal?.addEventListener("abort", onAbort, { once: true });
      if (signal?.aborted) onAbort();
    });
    return { server, url };
  } catch (error) {
    server.kill();
    throw error;
  }
}

export async function createQaSession({ checkout = repo, lockHp = false, speed = 1, headless = false, signal } = {}) {
  signal?.throwIfAborted();
  if (typeof lockHp !== "boolean" || ![1, 5].includes(speed)) throw new Error("QA 僅支援原速或 5 倍速，以及布林鎖血開關");
  checkout = await realpath(checkout);
  const gameRoot = await realpath(path.join(checkout, gameDirectory));
  const html = await readFile(path.join(gameRoot, "index.html"), "utf8");
  const modules = [...html.matchAll(/<script\b[^>]*\bsrc=["'](\.\/build\/main-[^"']+\.js)["'][^>]*>/g)];
  if (modules.length !== 1) throw new Error("找不到唯一的遊戲主 bundle，拒絕 QA 注入");
  const bundlePath = await realpath(path.resolve(gameRoot, modules[0][1]));
  if (!bundlePath.startsWith(gameRoot + path.sep)) throw new Error("主 bundle 必須位於遊戲目錄內");
  await stat(path.join(checkout, "serve_local.py"));
  const originalBundle = await readFile(bundlePath, "utf8");
  // Validate before starting a server or browser: never silently run without QA.
  const qaBundle = instrumentQaBundle(originalBundle);
  signal?.throwIfAborted();
  const { server, url } = await startServer(checkout, signal);
  const bundleUrl = new URL(modules[0][1], url);
  const blockedRequests = new Set();
  let browser, closing;
  const onAbort = () => { server.kill(); void browser?.close().catch(() => {}); };
  const onServerExit = () => { void browser?.close().catch(() => {}); };
  const close = () => closing ??= (async () => {
    signal?.removeEventListener("abort", onAbort);
    server.off("exit", onServerExit);
    try { await browser?.close(); }
    finally {
      if (server.exitCode === null && server.signalCode === null) {
        const exited = once(server, "exit");
        server.kill();
        await exited;
      }
    }
  })();
  signal?.addEventListener("abort", onAbort, { once: true });
  server.once("exit", onServerExit);
  try {
    signal?.throwIfAborted();
    const { chromium } = await import("playwright");
    const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
    browser = await chromium.launch({
      ...(existsSync(chrome) ? { executablePath: chrome } : {}),
      handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false,
      headless, args: ["--enable-unsafe-swiftshader"],
    });
    signal?.throwIfAborted();
    // Non-persistent context; never reuse a real profile, storageState or CDP.
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 }, serviceWorkers: "block", acceptDownloads: false,
    });
    await context.addInitScript(installQaPanel, { origin: new URL(url).origin, lockHp, speed });
    await context.routeWebSocket(/.*/, async socket => {
      blockedRequests.add(socket.url());
      await socket.close({ code: 1008, reason: "QA offline session" });
    });
    await context.route("**/*", async route => {
      const request = route.request(), target = new URL(request.url());
      if (target.origin !== bundleUrl.origin || !["GET", "HEAD"].includes(request.method())) {
        blockedRequests.add(`${request.method()} ${target.href}`);
        return route.abort("blockedbyclient");
      }
      if (target.pathname === bundleUrl.pathname) {
        return route.fulfill({ contentType: "text/javascript", body: qaBundle, headers: { "Cache-Control": "no-store" } });
      }
      // Inspect redirects too: continue() would allow redirects to bypass routing.
      const response = await route.fetch({ maxRedirects: 0 });
      if (response.status() >= 300 && response.status() < 400 && response.headers().location) {
        const redirect = new URL(response.headers().location, target);
        if (redirect.origin !== bundleUrl.origin) {
          blockedRequests.add(redirect.href);
          return route.abort("blockedbyclient");
        }
      }
      return route.fulfill({ response });
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => globalThis.__RO_QA__?.attached, undefined, { timeout: 120000 });
    return { browser, context, page, url, checkout, blockedRequests, close };
  } catch (error) {
    await close();
    throw error;
  }
}

async function main() {
  const options = parseQaArgs(process.argv.slice(2));
  if (options.help) {
    console.log(`用法：npm run qa\n  node tests/qa-play.mjs [--lock-hp] [--speed 1|5] [--checkout /path/to/worktree]\n\n預設為正常玩法；npm run qa 明確啟用鎖血與 5 倍速。\n只啟動隔離的本機 QA 瀏覽器，不連線至正式站。關閉視窗或 Ctrl+C 即清除測試資料。`);
    return;
  }
  const controller = new AbortController();
  let session;
  let finish;
  const done = new Promise(resolve => { finish = resolve; });
  const stop = () => { controller.abort(new Error("QA 已停止")); finish(); };
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"];
  for (const signal of signals) process.once(signal, stop);
  try {
    session = await createQaSession({ ...options, signal: controller.signal });
    console.log(`QA checkout：${session.checkout}\nQA 本機站：${session.url}\n隔離暫存角色；對外 HTTP / WebSocket 與下載已阻擋。\n鎖血：${options.lockHp ? "開" : "關"}；倍速：${options.speed === 5 ? "5x" : "遊戲原速"}。可在左下 QA 面板切換。\n關閉 QA 視窗或按 Ctrl+C 結束。`);
    session.browser.once("disconnected", finish);
    session.page.once("close", finish);
    await done;
  } catch (error) {
    if (!controller.signal.aborted) throw error;
  }
  finally {
    for (const signal of signals) process.off(signal, stop);
    await session?.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(`QA 啟動失敗：${error.message}`); process.exitCode = 1; });
}
