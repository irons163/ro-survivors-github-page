import {uiText} from "./standalone-pt-br.js";
import {currentSave} from "./save-transfer.js";
import {progressStorage} from "./save-storage.js";
import {guestPrefix, savePrefix} from "./save-slots.js";
import {currentSite, departure, local, originLink, siteURL} from "./save-carry.js";

const guide = "https://github.com/Unknown-ai-game/ro-survivors-github-page#平行宇宙列表";
// Read from dev, so a merged list needs no new game release on any site.
const sharedList = "https://raw.githubusercontent.com/Unknown-ai-game/ro-survivors-github-page/dev/ro-survivors-frontend-2026-12-02/private-servers.json";
const charactersKey = "ro-survivors.characters.v1";

// private-servers.json is public and reviewed by pull request. Every value is
// shown as plain text. One bad entry must not hide the other servers.
export function privateServers(feed, page) {
  const seen = new Set(), servers = [];
  for (const entry of Array.isArray(feed?.servers) ? feed.servers : []) {
    const url = siteURL(entry?.url, page);
    const text = (value, length) => typeof value === "string" ? value.trim().slice(0, length) : "";
    const name = text(entry?.name, 40);
    if (!url || !name || seen.has(url)) {
      console.warn("[private-servers] Skipped an invalid or repeated entry", entry?.name);
      continue;
    }
    seen.add(url);
    servers.push({url, name, owner: text(entry.owner, 40), description: text(entry.description, 120)});
  }
  return servers;
}

async function getJSON(url, timeout = 6000) {
  const response = await fetch(url, {cache: "no-cache", credentials: "omit", referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(timeout)});
  if (!response.ok) throw Object.assign(new Error("HTTP " + response.status), {status: response.status});
  return response.json();
}

// The copy shipped with this site covers a blocked or slow GitHub. A local game
// uses only that copy, so a pull request can be tried before it is merged.
export async function loadServers(page = location.href, get = getJSON) {
  const own = get(new URL("./private-servers.json", import.meta.url));
  own.catch(() => {});
  if (!local(new URL(page).hostname)) {
    const shared = await get(sharedList, 3000).catch(() => null);
    if (Array.isArray(shared?.servers)) return privateServers(shared, page);
  }
  return privateServers(await own, page);
}

// Older sites answer 404 for the list and would silently ignore the save.
// A site that blocks cross-origin reads can still work, so keep it available.
export async function inspectServer(site, get = getJSON) {
  const [feed, release] = await Promise.allSettled([get(site + "private-servers.json"), get(site + "release.json")]);
  const version = release.status === "fulfilled" && typeof release.value?.version === "string"
    ? release.value.version.slice(0, 20) : null;
  if (feed.status === "fulfilled") return {state: feed.value?.saveCarry === 1 ? "ready" : "old", version};
  return {state: feed.reason?.status === 404 || version ? "old" : "unknown", version};
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(text, onClick, primary = false) {
  const node = element("button", "ro-btn" + (primary ? " primary" : ""), text);
  node.type = "button";
  node.onclick = onClick;
  return node;
}

export function createTownServers({root, stop, blocked, navigate = url => location.assign(url)}) {
  let overlay, body, actions, title, restore, visit = 0, ownVersion, leaving = false, disposed = false;
  const opener = button(uiText("平行宇宙"), open);
  opener.id = "town-servers-open";
  opener.title = uiText("查看玩家自架的平行宇宙");
  opener.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") event.stopPropagation();
  });
  root.querySelector(".town-heading-tools").append(opener);

  function close() {
    if (leaving) return;
    visit++;
    overlay?.remove();
    overlay = null;
    if (restore?.isConnected) restore.focus();
  }

  function open() {
    if (overlay || disposed) return;
    stop();
    restore = document.activeElement;
    overlay = element("div", "overlay town-servers-overlay");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "town-servers-title");
    const panel = element("section", "ro-window town-servers-window");
    const bar = element("div", "ro-title");
    title = element("h2");
    title.id = "town-servers-title";
    title.tabIndex = -1;
    body = element("div", "ro-body town-servers-body");
    actions = element("div", "btn-row pad town-servers-actions");
    bar.append(title);
    panel.append(bar, body, actions);
    overlay.append(panel);
    overlay.addEventListener("keydown", event => {
      event.stopPropagation();
      if (event.key === "Escape") { event.preventDefault(); close(); }
    });
    root.append(overlay);
    void showList();
  }

  function row(server, status, onChoose, label = uiText("前往")) {
    const item = element("li", "town-server");
    const info = element("div", "town-server-info");
    info.append(element("strong", "", server.name), element("span", "town-server-host", new URL(server.url).host));
    if (server.owner) info.append(element("small", "", uiText("站長：{0}", server.owner)));
    if (server.description) info.append(element("p", "", server.description));
    if (status) info.append(status);
    const go = button(label, onChoose);
    go.setAttribute("aria-label", `${label}：${server.name}`);
    item.append(info, go);
    return item;
  }

  function describe(status, {state, version}) {
    status.dataset.state = state;
    const label = {ready: uiText("可攜帶存檔"), old: uiText("版本較舊，無法接收存檔"), unknown: uiText("無法確認狀態")}[state];
    status.textContent = version ? uiText("{0} · {1} 版", label, version) : label;
  }

  async function showList() {
    const turn = ++visit, here = currentSite();
    title.textContent = uiText("平行宇宙列表");
    title.focus();
    const close_ = button(uiText("關閉"), close);
    actions.replaceChildren(close_);
    body.replaceChildren(element("p", "town-servers-note", uiText("讀取列表中…")));
    let servers, failed = false;
    try {
      const [list, release] = await Promise.all([
        loadServers(),
        getJSON(new URL("./release.json", import.meta.url)).catch(() => null),
      ]);
      servers = list;
      ownVersion = release?.version;
    } catch { servers = []; failed = true; }
    if (turn !== visit || !overlay) return;
    body.replaceChildren();
    const home = originLink(savePrefix());
    if (home && home.site !== here) {
      body.append(element("h3", "", uiText("返回原本的站點")));
      const list = element("ul", "town-server-list");
      const origin = {url: home.site, name: servers.find(server => server.url === home.site)?.name ?? uiText("出發站點")};
      list.append(row(origin, null, () => confirm(origin, {state: "ready"}, true), uiText("返回")));
      body.append(list, element("h3", "", uiText("其他平行宇宙")));
    }
    body.append(element("p", "town-servers-note", uiText("由玩家自行架設，內容與規則由各站站長決定。")));
    const others = servers.filter(server => server.url !== home?.site);
    if (failed) {
      body.append(element("p", "town-servers-warning", uiText("無法讀取平行宇宙列表，請稍後再試。")));
      actions.append(button(uiText("重試"), () => void showList(), true));
    } else if (!others.length) {
      body.append(element("p", "town-servers-empty", uiText("目前沒有登錄的平行宇宙。")));
    } else {
      const list = element("ul", "town-server-list");
      for (const server of others) {
        const status = element("small", "town-server-status", server.url === here ? uiText("目前所在站點") : uiText("檢查中…"));
        let known = {state: "unknown"};
        const item = row(server, status, () => confirm(server, known));
        if (server.url === here) item.querySelector("button").disabled = true;
        else void inspectServer(server.url).then(result => {
          known = result;
          describe(status, result);
        });
        list.append(item);
      }
      body.append(list);
    }
    const help = element("a", "", uiText("如何登錄自己的平行宇宙"));
    help.href = guide;
    help.target = "_blank";
    help.rel = "noopener noreferrer";
    const footer = element("p", "town-servers-note");
    footer.append(help);
    body.append(footer);
  }

  function confirm(server, {state, version}, returning = false) {
    visit++;
    title.textContent = returning ? uiText("返回 {0}", server.name) : uiText("前往 {0}", server.name);
    const save = currentSave(), characters = save.data[charactersKey];
    const paragraphs = [
      ["town-server-host", server.url],
      ["", uiText("攜帶內容：{0} 個角色，以及共用的倉庫、寵物、外觀與未完成的關卡。", characters.length)],
      ["", returning
        ? uiText("抵達後會先讓你比對兩邊的進度，確認後才會取代。這個站點的存檔仍會保留。")
        : uiText("帶走的是副本，這裡的存檔會保留。抵達後請在選角畫面確認匯入。要帶進度回來時，從該站南門的「平行宇宙」選「返回」。")],
      ["", uiText("如果兩邊都有新進度，只能選擇保留其中一份，無法合併。")],
    ];
    if (savePrefix() !== guestPrefix) paragraphs.push(["",
      uiText("若對方支援 RO Survivors 官方帳號，登入同一帳號就會共用雲端進度，可選「不帶存檔」。")]);
    if (state === "old") paragraphs.push(["town-servers-warning",
      uiText("這個平行宇宙尚未支援攜帶存檔。請先在選角畫面匯出存檔，再到該站匯入。")]);
    if (state === "unknown") paragraphs.push(["town-servers-warning",
      uiText("無法確認這個平行宇宙是否能接收存檔。如果抵達後沒有出現確認視窗，請改用匯出／匯入存檔。")]);
    if (version && ownVersion && version !== ownVersion) paragraphs.push(["town-servers-warning",
      uiText("對方是 {0} 版，這裡是 {1} 版。版本不同時，部分角色或關卡可能無法匯入。", version, ownVersion)]);
    if (!returning) paragraphs.push(["town-servers-warning", uiText("請勿在平行宇宙的頁面直接輸入官方帳號的密碼或驗證碼。")]);
    const status = element("p", "town-servers-error");
    status.setAttribute("role", "alert");
    body.replaceChildren(...paragraphs.map(([name, text]) => element("p", name, text)), status);
    const back = button(uiText("返回列表"), () => void showList());
    const plain = button(uiText("不帶存檔"), () => void leave(server, false, status));
    const carry = button(uiText("攜帶存檔前往"), () => void leave(server, true, status), true);
    carry.disabled = state === "old" || !characters.length;
    actions.replaceChildren(back, plain, carry);
    back.focus();
  }

  async function leave(server, carrying, status) {
    if (leaving) return;
    const reason = blocked();
    if (reason) { status.textContent = reason; return; }
    leaving = true;
    const buttons = [...actions.children], enabled = buttons.filter(node => !node.disabled);
    for (const node of buttons) node.disabled = true;
    status.textContent = carrying ? uiText("正在準備存檔…") : "";
    try {
      // The copy left behind must be on disk before this page unloads.
      await progressStorage.flush?.();
      const url = carrying ? await departure({site: server.url, slot: savePrefix(), save: currentSave()}) : server.url;
      if (!disposed) navigate(url);
    } catch (error) {
      console.error("[private-servers] Could not leave", error);
      status.textContent = error.code === "too-large"
        ? uiText("存檔太大，無法直接攜帶。請先在選角畫面匯出存檔，再到該站匯入。")
        : uiText("無法準備存檔，進度未變更。請稍後再試，或改用匯出／匯入存檔。");
    }
    // Navigation can also be cancelled by the player.
    leaving = false;
    for (const node of enabled) node.disabled = false;
  }

  return {
    get open() { return Boolean(overlay); },
    destroy() {
      disposed = true;
      visit++;
      overlay?.remove();
      overlay = null;
      opener.remove();
    },
  };
}
