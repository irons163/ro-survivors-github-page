import { mkdir, readdir, readFile, realpath, writeFile } from "node:fs/promises";
import { stagePages as stageGame, renderWorker } from "./stage-pages.mjs";
import { GAME_DIRECTORY } from "./game-content.mjs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { QA_REPOSITORY, qaTarget } from "./qa-target.mjs";
import { actionsContext } from "./actions-context.mjs";
import { instrumentQaBundle, installQaPanel } from "../tests/qa/inject.mjs";
import { prepareQaPages } from "../qa-pages/runtime.mjs";

export { QA_REPOSITORY };
const root = fileURLToPath(new URL("../", import.meta.url));
const hash = source => createHash("sha256").update(source).digest("hex").slice(0, 16);

export async function buildQaPages({ gameRoot, output, repository, testHook = "", normalWorker }) {
  if (repository !== QA_REPOSITORY) throw new Error("QA Pages 只允許建立於 irons163 下游");
  const { build, transform } = await import("esbuild");
  let html = await readFile(path.join(gameRoot, "index.html"), "utf8");
  const modules = [...html.matchAll(/<script\b[^>]*src=["'](\.\/build\/main-[^"']+\.js)["'][^>]*><\/script>/g)];
  if (modules.length !== 1) throw new Error("QA 找不到唯一遊戲入口，拒絕產生發布檔案");
  const source = modules[0][1];
  const bundle = await realpath(path.resolve(gameRoot, source));
  gameRoot = await realpath(gameRoot);
  if (!bundle.startsWith(gameRoot + path.sep)) throw new Error("QA 主 bundle 超出遊戲目錄");
  const patched = instrumentQaBundle(await readFile(bundle, "utf8")) + testHook;
  const compiled = await build({
    entryPoints: [bundle],
    bundle: true, write: false, format: "esm", target: "es2022", minify: true, charset: "utf8", treeShaking: false,
    define: { "navigator.serviceWorker": "globalThis.__RO_QA_WORKER__", "import.meta.queuedAssetDownloads": "true" },
    plugins: [{ name: "qa-contained-module-graph", setup(builder) {
      builder.onLoad({ filter: /\.[cm]?js$/ }, async args => {
        const relative = path.relative(gameRoot, args.path).split(path.sep).join("/");
        if (relative.startsWith("../") || path.isAbsolute(relative)) throw new Error("QA import 超出遊戲目錄");
        let contents = args.path === bundle ? patched : await readFile(args.path, "utf8");
        // Renderers import back into main. Bundle the complete graph so a QA
        // renderer can never initialize the normal main as a second game.
        // Both engine chunks include preload lists. Every listed renderer
        // is already inside this bundle, so fetching its source is redundant.
        contents = contents.replace(/^const __vite__mapDeps=.*$/m, "const __vite__mapDeps=()=>[];");
        if (contents.includes("import.meta.url")) {
          const result = await transform(contents, { loader: "js", define: { "import.meta.url": "__qaModuleUrl" } });
          // The upstream WebP encoder assigns a fallback to import.meta.url.
          contents = `let __qaModuleUrl=new URL(${JSON.stringify(relative)},document.baseURI).href;\n` + result.code;
        }
        return { contents, loader: "js", resolveDir: path.dirname(args.path) };
      });
    } }],
  });
  const game = compiled.outputFiles[0].text;
  const gameName = `game-${hash(game)}.js`;
  // The character picker and first stage need a small subset of these two
  // catalogs. Avoid downloading every item and skill just to draw that UI.
  const early = {
    icons: new Set(["sm_bash","mg_firebolt","ac_double","al_heal","tf_poison","mc_mammonite",
      "tk_stormkick","nj_syuriken","gs_tripleaction","sm_magnum","kn_brandishspear","sm_shieldbash",
      "sm_provoke","dc_scream","sm_endure","sm_recovery","zeny"].map(id => id + ".png")),
    items: new Set([1101,501,2220,2116,5035,2257,2355,2250,2244,2424,2607,2245,2420,2247].map(id => id + ".png")),
  };
  const packs = {}, packFiles = [];
  const types = { ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".json": "application/json" };
  for (const folder of ["icons", "items"]) {
    const directory = path.join(gameRoot, "assets", folder), entries = {};
    const files = (await readdir(directory, { recursive: true, withFileTypes: true }))
      .filter(file => file.isFile() && !file.name.startsWith("."))
      .map(file => path.join(file.parentPath, file.name)).sort();
    for (const file of files) entries[path.relative(directory, file).split(path.sep).join("/")] = {
      type: types[path.extname(file)] ?? "application/octet-stream", body: (await readFile(file)).toString("base64"),
    };
    const first = {};
    for (const file of early[folder]) {
      if (!Object.hasOwn(entries, file)) continue;
      first[file] = entries[file];
      delete entries[file];
    }
    const emit = group => {
      const body = JSON.stringify(group), name = `asset-pack-${folder}-${hash(body)}.json`;
      packFiles.push({name, body});
      return name;
    };
    const initial = emit(first);
    packs[folder] = { default: emit(entries), ...Object.fromEntries(Object.keys(first).map(file => [file, initial])) };
  }
  // Cold QA entry otherwise puts hundreds of separate texture requests
  // through the worker's rate limiter before the first battle can start.
  const images = {};
  const mapRoot = path.join(gameRoot, "assets", "maps");
  for (const map of ["prontera_plaza", "prt_fild08"]) {
    const folder = path.join(mapRoot, map);
    const files = (await readdir(folder, { recursive: true, withFileTypes: true }))
      .filter(file => file.isFile() && /\.(?:png|jpg|webp)$/.test(file.name))
      .map(file => path.join(file.parentPath, file.name)).sort();
    let batch = {}, bytes = 0;
    function flush() {
      if (!bytes) return;
      const body = JSON.stringify(batch), name = `map-${map}-${hash(body)}.json`;
      for (const key of Object.keys(batch)) images[key] = name;
      packFiles.push({ name, body });
      batch = {};
      bytes = 0;
    }
    for (const file of files) {
      const image = await readFile(file);
      if (image.length > 128 * 1024) continue; // Large atlases stay independent.
      if (bytes + image.length > 384 * 1024) flush();
      const key = path.relative(mapRoot, file).split(path.sep).join("/");
      batch[key] = { type: types[path.extname(file)], body: image.toString("base64") };
      bytes += image.length;
    }
    flush();
  }
  packs.maps = images;
  // A character part is always decoded from a descriptor, an image and a
  // palette. Fetch the trio together without loading other classes or dyes.
  const assetRoot = path.join(gameRoot, "assets");
  const manifest = JSON.parse(await readFile(path.join(assetRoot, "manifest.json"), "utf8"));
  async function packTogether(group, files) {
    const entries = {};
    for (const file of files) {
      const bytes = await readFile(path.join(assetRoot, group, file));
      entries[file] = { type: types[path.extname(file)], body: bytes.toString("base64") };
    }
    const body = JSON.stringify(entries), name = `asset-pack-${group}-${hash(body)}.json`;
    packFiles.push({name,body});
    const lookup = packs[group] ??= {};
    for (const file of files) lookup[file] = name;
  }
  const parts = path.join(assetRoot, "parts");
  const firstJobs = new Set(["swordsman","mage","archer","acolyte","thief","merchant","taekwon","ninja","gunslinger","priest"]);
  for (const file of (await readdir(parts, {recursive:true})).sort()) {
    if (!file.endsWith(".json")) continue;
    const key = file.split(path.sep).join("/");
    const job = /^(?:body_|equip\/(?:wpn|sh)_)([a-z]+)_[mf](?:_|\.)/.exec(key)?.[1];
    if (!firstJobs.has(job) && !/^head_(?:1|4)_[mf]\.json$/.test(key)) continue;
    const info = JSON.parse(await readFile(path.join(parts, file), "utf8"));
    const members = [info.image,info.palette].filter(Boolean).map(name=>path.posix.join(path.posix.dirname(key),name));
    if (members.length) await packTogether("parts", [key, ...members]);
  }
  // Group just the first expedition's combat atlases. Its menu portraits
  // live in a separate, much smaller lossless pack.
  for (const ids of [
    ["fabre","drops","lunatic","picky","roda_frog","condor","savage_babe"],
    ["creamy","hornet","mandragora","fx_mandragora_atk","baby_desert_wolf","rocker"],
    ["eclipse","toad","dragon_fly","vocal","mastering"],
    ["fx_angelwing","fx_angelfeather","fx_coin"],
  ]) {
    const files = await Promise.all(ids.map(async id=>{
      const file = manifest.sprites[id];
      const sheet = JSON.parse(await readFile(path.join(assetRoot,file),"utf8"));
      return path.posix.relative("sprites", path.posix.join(path.posix.dirname(file),sheet.image));
    }));
    await packTogether("sprites", files);
  }
  const index = JSON.parse(await readFile(path.join(gameRoot, "assets/startup-packs.json"), "utf8"));
  packs.title = index.startup.packs.map(pack => pack.file);
  // sw.js in git keeps placeholders; QA reuses the cache versions the published copy gets.
  normalWorker ??= renderWorker(gameRoot);
  const assets = normalWorker.match(/const ASSETS = '(ro-assets-[a-f0-9]+)'/)?.[1];
  const shell = normalWorker.match(/const SHELL = '(ro-shell-[a-f0-9]+)'/)?.[1];
  if (!assets || !shell) throw new Error("QA 找不到正常遊戲的快取版本，拒絕產生未分版快取");
  const collisionHash = createHash("sha256").update(await readFile(path.join(gameRoot, "build/collision.wasm"))).digest("hex");
  const worker = (await readFile(new URL("../qa-pages/network-only-sw.js", import.meta.url), "utf8"))
    .replaceAll("__QA_NORMAL_ASSETS__", assets).replaceAll("__QA_NORMAL_SHELL__", shell)
    .replaceAll("__QA_COLLISION_HASH__", collisionHash)
    .replaceAll("__QA_ASSET_PACKS__", JSON.stringify(packs));
  const workerVersion = hash(worker);
  const runtime = `const prepare=${prepareQaPages.toString()};\nconst panel=${installQaPanel.toString()};\ntry {\n const {reset}=await prepare({source:${JSON.stringify(source)},worker:new URL('./network-only-sw.js?v=${workerVersion}',import.meta.url).href});\n panel({origin:location.origin,lockHp:false,speed:1,mode:'pages',reset});\n await import('./${gameName}');\n} catch(error) {\n if(globalThis.__RO_QA_RATE_UNTIL__>Date.now()){const play=document.getElementById('sp-play');if(play){play.disabled=true;play.textContent='GitHub Pages 暫時限流，請稍候';}}\n else {const message=document.createElement('div');message.id='qa-error';message.setAttribute('role','alert');message.textContent='QA 無法啟動：'+error.message+'。請稍後再試；正常角色存檔未變更。';message.style.cssText='position:fixed;inset:20px;z-index:2147483647;background:#171b24;color:#fff;padding:24px;font:16px/1.6 system-ui;';document.body.append(message);}console.error(error);\n}\n`;
  const runtimeName = `runtime-${hash(runtime)}.js`;
  const csp = "default-src 'self'; connect-src 'self' data:; script-src 'self' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob:; worker-src 'self' blob:; form-action 'self'; object-src 'none'; base-uri 'self'";
  html = html.replace(modules[0][0], `<script type="module" src="./qa/${runtimeName}"></script>`)
    .replace(/<link\b[^>]*(?:rel=["'](?:canonical|manifest|preconnect|modulepreload|preload)["']|href=["']https?:)[^>]*>/g, "")
    .replace(/<meta\b[^>]*(?:property=["']og:|name=["'](?:description|twitter:))[^>]*>/g, "")
    .replace(/<title>[\s\S]*?<\/title>/, "<title>下游 QA · RO Survivors</title>")
    .replace("<head>", `<head>\n    <base href="../">\n    <meta http-equiv="Content-Security-Policy" content="${csp}">\n    <meta name="robots" content="noindex,nofollow">`);
  await mkdir(output, { recursive: true });
  await Promise.all([
    writeFile(path.join(output, "index.html"), html),
    writeFile(path.join(output, gameName), game),
    writeFile(path.join(output, runtimeName), runtime),
    writeFile(path.join(output, "network-only-sw.js"), worker),
    ...packFiles.map(({ name, body }) => writeFile(path.join(output, name), body)),
  ]);
  return { gameName, runtimeName };
}

export async function stagePages({ output, repository = "", branch = "", qa = false, sourceRoot = root }) {
  if (!output) throw new Error("必須指定 Pages 輸出目錄");
  if (qa && (repository !== QA_REPOSITORY || branch !== "dev")) throw new Error("QA 部署只允許 irons163/dev");
  const gameRoot = await realpath(path.join(sourceRoot, GAME_DIRECTORY));
  output = path.resolve(output);
  if (output === gameRoot || output.startsWith(gameRoot + path.sep)) throw new Error("不能把發布檔案寫入正常遊戲目錄");
  await mkdir(output, { recursive: true });
  if ((await readdir(output)).length) throw new Error("Pages 輸出目錄必須為空，避免覆寫既有檔案");
  stageGame(output, { root: sourceRoot });
  if (qa) await addQa(output, repository);
}

async function addQa(output, repository) {
  const normalWorker = await readFile(path.join(output, "sw.js"), "utf8");
  return buildQaPages({ gameRoot: output, output: path.join(output, "qa"), repository, normalWorker });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const context = actionsContext();
  if (!qaTarget(context) || context.eventName === "pull_request") throw Error("QA 部署只允許 irons163/dev");
  await addQa(path.join(process.env.RUNNER_TEMP, "pages"), context.repository);
}
