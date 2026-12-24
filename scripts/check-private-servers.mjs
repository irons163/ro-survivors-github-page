import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
import {inspectServer, privateServers} from "../ro-survivors-frontend-2026-12-02/standalone-town-servers.js";

const list = "ro-survivors-frontend-2026-12-02/private-servers.json";
const root = fileURLToPath(new URL("../", import.meta.url));

// The game reads this list from dev as soon as a pull request is merged, so a
// new site must already work. Sites that were listed before are not visited:
// one that is offline today must not block unrelated pull requests.
export function newServers(feed, before) {
  const servers = privateServers(feed, null);
  if (feed?.saveCarry !== 1) throw new Error(`${list}：saveCarry 必須是 1。`);
  if (!Array.isArray(feed.servers) || servers.length !== feed.servers.length) {
    throw new Error(`${list}：有格式錯誤或重複的宇宙。name 與 HTTPS 的 url 必填，網址不能有參數。`);
  }
  const known = new Set(privateServers(before, null).map(server => server.url));
  return servers.filter(server => !known.has(server.url));
}

export async function probeServer({name, url}, fetcher = fetch) {
  const get = async address => {
    const response = await fetcher(address, {signal: AbortSignal.timeout(10000)});
    if (!response.ok) throw Object.assign(new Error("HTTP " + response.status), {status: response.status});
    // The player's browser needs this header to read the file from another site.
    if (response.headers.get("access-control-allow-origin") !== "*") throw new Error("CORS");
    return response.json();
  };
  const home = await fetcher(url, {signal: AbortSignal.timeout(10000)}).catch(() => null);
  if (!home?.ok) throw new Error(`${name}（${url}）打不開首頁${home ? `：HTTP ${home.status}` : ""}。請先部署好網站。`);
  const {state, version} = await inspectServer(url, get);
  if (state === "old") throw new Error(`${name}（${url}）的版本不能接收存檔。請先更新網站。`);
  if (state !== "ready") throw new Error(`${name}（${url}）無法讀取 private-servers.json。請確認檔案存在並允許跨來源讀取。`);
  return `${name}（${url}）可接收存檔${version ? `，版本 ${version}` : ""}。`;
}

function previousList() {
  try { return JSON.parse(execFileSync("git", ["show", `HEAD^1:${list}`], {cwd: root, encoding: "utf8", stdio: "pipe"})); }
  catch { return null; } // The list is new, or this checkout has no parent commit.
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    // Pull requests are checked out as a merge commit whose first parent is the base.
    const everything = process.argv.includes("--all"), pull = process.env.GITHUB_EVENT_NAME === "pull_request";
    const feed = JSON.parse(readFileSync(new URL("../" + list, import.meta.url), "utf8"));
    const added = newServers(feed, everything || !pull ? null : previousList());
    if (!everything && !pull) console.log(`Private server list: ${added.length} valid entries.`);
    else {
      const results = await Promise.allSettled(added.map(server => probeServer(server)));
      for (const result of results) {
        if (result.status === "fulfilled") console.log(result.value);
        else { console.error(result.reason.message); process.exitCode = 1; }
      }
      if (!added.length) console.log("Private server list: no new sites to check.");
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
