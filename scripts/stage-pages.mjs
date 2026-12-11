import { execFileSync } from "node:child_process";
import { cp, mkdir, readdir, readFile, realpath, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { instrumentQaBundle, installQaPanel } from "../tests/qa/inject.mjs";
import { prepareQaPages } from "../qa-pages/runtime.mjs";

export const QA_REPOSITORY = "irons163/ro-survivors-github-page";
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
    bundle: true, write: false, format: "esm", target: "es2022", minify: false, treeShaking: false,
    define: { "navigator.serviceWorker": "globalThis.__RO_QA_WORKER__" },
    plugins: [{ name: "qa-contained-module-graph", setup(builder) {
      builder.onLoad({ filter: /\.[cm]?js$/ }, async args => {
        const relative = path.relative(gameRoot, args.path).split(path.sep).join("/");
        if (relative.startsWith("../") || path.isAbsolute(relative)) throw new Error("QA import 超出遊戲目錄");
        let contents = args.path === bundle ? patched : await readFile(args.path, "utf8");
        // Renderers import back into main. Bundle the complete graph so a QA
        // renderer can never initialize the normal main as a second game.
        if (args.path === bundle) contents = contents.replace(/^const __vite__mapDeps=.*$/m, "const __vite__mapDeps=()=>[];");
        if (contents.includes("import.meta.url")) {
          const result = await transform(contents, { loader: "js", define: { "import.meta.url": "__qaModuleUrl" } });
          contents = `const __qaModuleUrl=new URL(${JSON.stringify(relative)},document.baseURI).href;\n` + result.code;
        }
        return { contents, loader: "js", resolveDir: path.dirname(args.path) };
      });
    } }],
  });
  const game = compiled.outputFiles[0].text;
  const gameName = `game-${hash(game)}.js`;
  // These two tiny-image catalogs account for over two thousand startup URLs.
  // Serve each catalog as one versioned QA pack, retaining original asset URLs.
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
    const body = JSON.stringify(entries), name = `asset-pack-${folder}-${hash(body)}.json`;
    packs[folder] = name; packFiles.push({ name, body });
  }
  // sw.js in git keeps placeholders; QA reuses the cache versions the published copy gets.
  normalWorker ??= renderWorker(gameRoot);
  const assets = normalWorker.match(/const ASSETS = '(ro-assets-[a-f0-9]+)'/)?.[1];
  const shell = normalWorker.match(/const SHELL = '(ro-shell-[a-f0-9]+)'/)?.[1];
  if (!assets || !shell) throw new Error("QA 找不到正常遊戲的快取版本，拒絕產生未分版快取");
  const worker = (await readFile(new URL("../qa-pages/network-only-sw.js", import.meta.url), "utf8"))
    .replaceAll("__QA_NORMAL_ASSETS__", assets).replaceAll("__QA_NORMAL_SHELL__", shell)
    .replaceAll("__QA_ASSET_PACKS__", JSON.stringify(packs));
  const workerVersion = hash(worker);
  const runtime = `const prepare=${prepareQaPages.toString()};\nconst panel=${installQaPanel.toString()};\ntry {\n const {reset}=await prepare({source:${JSON.stringify(source)},worker:new URL('./network-only-sw.js?v=${workerVersion}',import.meta.url).href});\n panel({origin:location.origin,lockHp:false,speed:1,mode:'pages',reset});\n await import('./${gameName}');\n} catch(error) {\n if(globalThis.__RO_QA_RATE_UNTIL__>Date.now()){const play=document.getElementById('sp-play');if(play){play.disabled=true;play.textContent='GitHub Pages 暫時限流，請稍候';}}\n else {const message=document.createElement('div');message.id='qa-error';message.setAttribute('role','alert');message.textContent='QA 無法啟動：'+error.message+'。請稍後再試；正常角色存檔未變更。';message.style.cssText='position:fixed;inset:20px;z-index:2147483647;background:#171b24;color:#fff;padding:24px;font:16px/1.6 system-ui;';document.body.append(message);}console.error(error);\n}\n`;
  const runtimeName = `runtime-${hash(runtime)}.js`;
  const csp = "default-src 'self'; connect-src 'self' data:; script-src 'self' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob:; worker-src 'self' blob:; form-action 'self'; object-src 'none'; base-uri 'self'";
  html = html.replace(modules[0][0], `<script type="module" src="./qa/${runtimeName}"></script>`)
    .replace(/<link\b[^>]*(?:rel=["'](?:canonical|manifest|preconnect|modulepreload)["']|href=["']https?:)[^>]*>/g, "")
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
  const gameRoot = await realpath(path.join(sourceRoot, "ro-survivors-frontend-2026-12-02"));
  output = path.resolve(output);
  if (output === gameRoot || output.startsWith(gameRoot + path.sep)) throw new Error("不能把發布檔案寫入正常遊戲目錄");
  await mkdir(output, { recursive: true });
  if ((await readdir(output)).length) throw new Error("Pages 輸出目錄必須為空，避免覆寫既有檔案");
  await cp(gameRoot, output, { recursive: true, mode: constants.COPYFILE_FICLONE,
    filter: entry => entry !== path.join(gameRoot, "backup-info") });
  // sw.js in git keeps placeholders; fill in the cache versions from the files
  // actually published, before /qa/ is added so QA files never enter the precache.
  const normalWorker = renderWorker(output);
  await writeFile(path.join(output, "sw.js"), normalWorker);
  if (qa) await buildQaPages({ gameRoot, output: path.join(output, "qa"), repository, normalWorker });
}

export function renderWorker(gameRoot) {
  const script = fileURLToPath(new URL("./precache.py", import.meta.url));
  return execFileSync("python3", [script, "--root", gameRoot], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const { values } = parseArgs({ options: { output: { type: "string" }, qa: { type: "boolean", default: false } } });
    await stagePages({ output: values.output, qa: values.qa, repository: process.env.GITHUB_REPOSITORY,
      branch: process.env.RO_QA_TARGET_BRANCH ?? process.env.GITHUB_REF_NAME });
    console.log(`Pages staged${values.qa ? ' with downstream /qa/' : ' without QA'}: ${values.output}`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
