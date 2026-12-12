// World boss client: the player's id, status requests, and a run that batches
// hunt points to the battle service while the player fights their own Maya.
// The service is the party battle service (standalone-party-config.json).
import { WORLD_BOSS_REPORT_SECS, WORLD_BOSS_MAX_BURROWS, WORLD_BOSS_NOTICE_MINUTES, worldBossShare, worldBossPhase } from "./standalone-world-boss-protocol.js";

const PLAYER_KEY = "ro-survivors.world-boss.v1";

// A random id per browser profile; it only ties reports to one ranking entry.
export function worldBossPlayerId(storage = globalThis.localStorage, random = globalThis.crypto) {
  try {
    const saved = JSON.parse(storage.getItem(PLAYER_KEY) ?? "null");
    if (typeof saved?.pid === "string" && /^[A-Za-z0-9_-]{16,40}$/.test(saved.pid)) return saved.pid;
  } catch {}
  const bytes = random.getRandomValues(new Uint8Array(18));
  const pid = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  try { storage.setItem(PLAYER_KEY, JSON.stringify({ pid })); } catch {}
  return pid;
}

export async function worldBossServer(configLoader = () => fetch(new URL("./standalone-party-config.json", import.meta.url)).then(r => r.json())) {
  try {
    const config = await configLoader();
    if (config?.enabled !== true || typeof config.serverUrl !== "string") return null;
    const url = new URL(config.serverUrl);
    if (!(url.protocol === "https:" || url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname))) return null;
    if (!url.pathname.endsWith("/")) url.pathname += "/";
    return new URL("world-boss", url).href;
  } catch { return null; }
}

// One POST: status for this player, optionally with a report. Returns the
// service's view, or null when the service has no world boss or is unreachable.
export async function askWorldBoss(endpoint, body, fetchImpl = globalThis.fetch) {
  if (!endpoint) return null;
  try {
    const response = await fetchImpl(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) return response.status === 400 ? { rejected: true } : null;
    return await response.json();
  } catch { return null; }
}

function runId(random = globalThis.crypto) {
  return Array.from(random.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, "0")).join("");
}

// A world boss run. add() collects points and burrow() counts the times the
// queen burrowed; flush() sends them as one numbered report. A report that got no
// answer is resent with the same number, so the service counts it once. settle()
// waits for a report in flight and sends what is left, for the end of a run.
// endpoint may be a promise (a party battle looks it up as it starts); a run
// made without a view belongs to the first event it hears about.
export function createWorldBossRun({ endpoint, pid, name, job, view = null, fetchImpl = globalThis.fetch, random = globalThis.crypto }) {
  let pending = 0, burrows = 0, batch = null, seq = 0, busy = null;
  const listeners = new Set();
  const run = {
    id: runId(random), state: view, receivedAt: Date.now(), replaced: false, earned: 0, sent: 0, failures: 0, game: null, closed: false,
    // Set by the battle: seconds left in this run, and how it ended ("time",
    // "escaped", "defeated", "dead"), for the HUD and the result screen.
    left: null, ended: null,
    // The event this run belongs to; points never go to a later one.
    eventId: view?.event?.id ?? null,
    add(points) { if (points > 0 && !run.closed) { pending += points; run.earned += points; } },
    burrow() { if (!run.closed) burrows = Math.min(WORLD_BOSS_MAX_BURROWS, burrows + 1); },
    share() { const event = run.state?.event; return event ? event.share ?? worldBossShare(event.left, event.max) : 1; },
    phase() { return worldBossPhase(run.share()); },
    open() { const event = run.state?.event; return !!run.state?.active && !!event && !event.result && run.ours(); },
    ours() { const event = run.state?.event; return !run.eventId || !event || event.id === run.eventId; },
    // How this run's event ended, if it has: a newer event means its time ran out.
    over() { const event = run.state?.event; return !event ? null : !run.ours() ? "escaped" : event.result; },
    onChange(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    flush() {
      busy ??= (async () => {
        if (!batch && pending > 0 && run.open()) {
          batch = { seq: ++seq, points: pending, ...burrows ? { burrows } : {} };
          pending = 0; burrows = 0;
        }
        const who = { kind: "anon", id: pid, name, job };
        const body = batch ? { ...who, run: run.id, ...batch } : who;
        const answer = await askWorldBoss(await endpoint, body, fetchImpl);
        if (!answer) { run.failures++; return; }
        if (answer.rejected) { batch = null; return; }
        run.state = answer; run.failures = 0; run.receivedAt = Date.now();
        run.eventId ??= answer.event?.id ?? null;
        if (batch) { run.sent += answer.report?.accepted ?? 0; run.replaced = answer.report?.reason === "replaced"; batch = null; }
        for (const listener of listeners) listener(run);
      })().finally(() => { busy = null; });
      return busy;
    },
    async settle() {
      await busy;
      if (batch || pending > 0) await run.flush();
      else if (!run.closed) await run.flush();
      return run;
    },
    close() {
      if (run.closed) return;
      const flushed = run.flush();
      run.closed = true;
      listeners.clear();
      return flushed;
    },
  };
  return run;
}

// The next ant_nest battle runs as a world boss run when one is armed. Every
// entry from the special dungeon arms or disarms, so practice never reports.
let armed = null, current = null;
export function armWorldBossRun(run) { armed = run; }
export function disarmWorldBossRun() { armed = null; }
// The next Ant Nest battle is a world run: it starts at the fixed standard
// difficulty, without the difficulty dialog, so every player's queen is the same.
export function worldBossRunArmed() { return armed !== null; }
export function claimWorldBossRun(game) {
  const run = armed;
  armed = null;
  if (run) { run.game = game; current = run; }
  return run;
}
export function currentWorldBossRun() { return current; }
export function closeWorldBossRun() {
  const run = current;
  current = null;
  run?.hud?.remove();
  return run?.close();
}

const format = n => Math.floor(n).toLocaleString("en-US");
// m:ss, or h:mm:ss from an hour (a queen can stay up to a day).
const clock = ms => {
  const s = Math.max(0, Math.ceil(ms / 1000)), pad = n => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
};

// One line of the event feed, or null for kinds this client does not know.
// text(es, en, zh, pt, ja); the name stays as sent (show it with textContent).
export function worldBossFeedText(entry, text) {
  const name = entry.name || "?";
  switch (entry.type) {
    case "join": return text("{name} se une a la caza", "{name} joins the hunt", "{name} 加入討伐", "{name} entra na caçada", "{name} が討伐に参加").replace("{name}", name);
    case "burrow": return text("{name} hace que Maya se esconda en el nido", "{name} drives Maya back underground", "{name} 讓蟻后鑽回地底", "{name} faz Maya se esconder no ninho", "{name} がマヤーを地中に追い返した").replace("{name}", name)
      + (entry.count > 1 ? ` ×${entry.count}` : "");
    case "phase": return entry.phase >= 3
      ? text("¡La Maya de todos entra en furia!", "Everyone's Maya is enraged!", "全服蟻后進入狂怒！", "A Maya de todos entrou em fúria!", "全員のマヤーが怒り狂った！")
      : text("¡La Maya de todos empieza a poner huevos!", "Everyone's Maya starts laying eggs!", "全服蟻后進入產卵期！", "A Maya de todos começou a pôr ovos!", "全員のマヤーが産卵期に入った！");
    case "low": return text("¡A la Maya de todos le queda un 10 %!", "Everyone's Maya is down to 10%!", "全服蟻后只剩 10%！", "A Maya de todos está com 10%!", "全員のマヤー、残り 10%！");
    case "defeated": return text("{name} da el último golpe: ¡Maya ha caído!", "{name} lands the last hit: Maya has fallen!", "{name} 給了最後一擊，蟻后倒下了！", "{name} dá o último golpe: Maya caiu!", "{name} がとどめを刺した！ マヤー撃破！").replace("{name}", name);
    case "escaped": return text("Se acabó el tiempo: Maya vuelve al fondo del nido", "Time is up: Maya retreats into the nest", "時間到：蟻后退回巢穴深處", "Acabou o tempo: Maya volta ao fundo do ninho", "時間切れ：マヤーは巣の奥へ退いた");
    default: return null;
  }
}

// Feed entries not seen yet. Own entries are left out: the battle already says
// those. The first call only marks what is there as seen.
export function worldBossFeedReader() {
  let seen = null;
  return state => {
    const feed = state?.event?.feed ?? [];
    const last = feed.reduce((max, entry) => Math.max(max, entry.id), seen ?? 0);
    if (seen === null) { seen = last; return []; }
    const fresh = feed.filter(entry => entry.id > seen && !entry.mine);
    seen = last;
    return fresh;
  };
}

// Battle HUD: the shared pool under the boss bar, this run's time and the event
// feed. text(es, en, zh, pt, ja).
export function mountWorldBossHud(run, text, doc = globalThis.document) {
  const hud = doc.createElement("div");
  hud.id = "wb-hud";
  hud.setAttribute("role", "status");
  const status = doc.createElement("div"), feed = doc.createElement("ul");
  feed.className = "wb-feed";
  feed.setAttribute("aria-live", "polite");
  hud.append(status, feed);
  const fresh = worldBossFeedReader();
  fresh(run.state);
  const show = () => {
    for (const entry of fresh(run.state).slice(-3)) {
      const line = worldBossFeedText(entry, text);
      if (!line) continue;
      const item = doc.createElement("li");
      item.textContent = line;
      if (["phase", "low", "defeated", "escaped"].includes(entry.type)) item.className = "wb-big";
      feed.append(item);
      while (feed.children.length > 3) feed.firstElementChild.remove();
      setTimeout(() => item.remove(), 7000);
    }
  };
  const render = () => {
    const event = run.state?.event, share = run.share(), over = run.over();
    const pool = over === "defeated" ? text("¡Maya derrotada por todos!", "Maya defeated by everyone!", "全服已擊敗蟻后！", "Maya derrotada por todos!", "全員でマヤーを撃破！")
      : over === "escaped" ? text("Maya volvió al fondo del nido", "Maya retreated into the nest", "蟻后退回巢穴深處", "Maya voltou ao fundo do ninho", "マヤーは巣の奥へ退いた")
      : `${text("Maya mundial", "World Maya", "全服蟻后", "Maya mundial", "ワールドマヤー")} ${Math.ceil(share * 100)}%`;
    const serverNow = (run.state?.now ?? Date.now()) + (Date.now() - run.receivedAt);
    const left = event && !over ? ` · ${clock(event.endsAt - serverNow)}` : "";
    const mine = run.left?.(), runLeft = mine != null && !run.ended ? `<span class="wb-run">${text("Esta partida termina en", "This run ends in", "本場剩餘", "Esta partida termina em", "今回の残り")} ${clock(mine * 1000)}</span>` : "";
    status.innerHTML = `<div class="wb-bar"><i style="width:${(share * 100).toFixed(1)}%"></i></div>`
      + `<span class="wb-pool">${pool}${left}</span>` + runLeft
      + `<span class="wb-me">${text("Esta partida", "This run", "本場", "Esta partida", "今回")} ${format(run.earned)}`
      + ` · ${text("Total", "Total", "累積", "Total", "累計")} ${format(run.state?.me?.points ?? 0)}${run.state?.me?.rank ? ` (#${run.state.me.rank})` : ""}</span>`
      + (run.replaced ? `<span class="wb-off">${text("Otra partida tuya cuenta ahora: esta ya no suma", "Another run of yours is counting now: this one no longer adds", "你在另一個分頁或另一場正在計點，這一場不再計入", "Outra partida sua está contando agora: esta não soma mais", "別のプレイが集計中：このプレイは加算されない")}</span>` : "")
      + (run.failures >= 3 ? `<span class="wb-off">${text("Sin conexión: se enviará al volver", "Offline: will send when back", "連線中斷：恢復後補送", "Sem conexão: será enviado ao voltar", "オフライン：復帰後に送信")}</span>` : "");
  };
  render();
  run.onChange(() => { render(); show(); });
  doc.body.appendChild(hud);
  const timer = setInterval(render, 1000);
  run.hud = { remove() { clearInterval(timer); hud.remove(); } };
  return run.hud;
}

// Special dungeon panel section for the world boss. text(es, en, zh, pt, ja);
// escape for names; jobName for job ids.
export function worldBossPanelHtml(view, { text, escape, jobName = id => id, now = Date.now() }) {
  if (!view) return `<p class="wb-note">${text("El servicio del jefe mundial no está disponible. Puedes practicar igualmente.",
    "The world boss service is unavailable. You can still practise.", "世界王服務目前無法連線，仍可進行練習。",
    "O serviço do chefe mundial está indisponível. Você ainda pode treinar.", "ワールドボスのサービスに接続できません。練習は可能です。")}</p>`;
  const event = view.event, time = at => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const next = view.next ? `${text("Próxima aparición", "Next appearance", "下次出現", "Próxima aparição", "次回出現")} ${new Date(view.next).toLocaleDateString([], { month: "numeric", day: "numeric" })} ${time(view.next)}` : "";
  let head;
  if (view.active) {
    head = `<b>${text("¡Maya está aquí!", "Maya is here!", "蟻后出現中！", "Maya está aqui!", "マヤー出現中！")}</b> ${text("Quedan", "Left", "剩餘", "Restam", "残り")} ${clock(event.endsAt - view.now)}`;
  } else if (event?.result === "defeated") {
    head = `<b>${text("Derrotada por todos", "Defeated by everyone", "全服已擊敗", "Derrotada por todos", "全員で撃破")}</b>${event.lastHit ? ` · ${text("Último golpe", "Last hit", "最後一擊", "Último golpe", "とどめ")} ${escape(event.lastHit.name)}` : ""} · ${next}`;
  } else if (event?.result === "escaped") {
    head = `<b>${text("Escapó", "Escaped", "蟻后已退回巢穴", "Escapou", "逃走")}</b> · ${next}`;
  } else head = next || text("Sin horario", "No schedule", "尚未排定", "Sem horário", "予定なし");
  const share = event ? event.share : 1;
  const bar = event ? `<div class="wb-bar"><i style="width:${(share * 100).toFixed(1)}%"></i></div><small>${format(event.left)} / ${format(event.max)} · ${text("Fase", "Phase", "階段", "Fase", "フェーズ")} ${event.phase} · ${text("{n} jugadores", "{n} players", "{n} 人參與", "{n} jogadores", "{n} 人参加").replace("{n}", event.players)}</small>` : "";
  const me = view.me ? `<p class="wb-me">${text("Tus puntos", "Your points", "你的討伐點", "Seus pontos", "あなたの討伐ポイント")}: <b>${format(view.me.points)}</b>${view.me.rank ? ` · #${view.me.rank}` : ""}</p>` : "";
  const rows = list => list.map(row => `<li><b>${escape(row.name)}</b> <small>${escape(jobName(row.job))}</small> <span>${format(row.points)}</span></li>`).join("");
  const top = event?.top?.length ? `<ol class="wb-top">${rows(event.top.slice(0, 5))}</ol>` : "";
  // The last finished event (when the current one is not it) and the week's ranking.
  const last = view.last && view.last.id !== event?.id ? view.last : null;
  const lastHtml = last ? `<details class="wb-more"><summary>${text("Última caza", "Last hunt", "上一場", "Última caçada", "前回")} · ${new Date(last.startsAt).toLocaleDateString([], { month: "numeric", day: "numeric" })} ${time(last.startsAt)} · ${last.result === "defeated" ? text("Derrotada", "Defeated", "已擊敗", "Derrotada", "撃破") : text("Escapó", "Escaped", "退回巢穴", "Escapou", "逃走")} · ${text("{n} jugadores", "{n} players", "{n} 人", "{n} jogadores", "{n} 人").replace("{n}", last.players)}</summary>`
    + (last.lastHit ? `<p class="wb-note">${text("Último golpe", "Last hit", "最後一擊", "Último golpe", "とどめ")}: <b>${escape(last.lastHit.name)}</b></p>` : "")
    + `<ol class="wb-top">${rows(last.top.slice(0, 5))}</ol></details>` : "";
  const weekHtml = view.week?.length ? `<details class="wb-more"><summary>${text("Clasificación de la semana", "This week's ranking", "本週排行", "Classificação da semana", "今週のランキング")}</summary><ol class="wb-top">${rows(view.week)}</ol></details>` : "";
  return `<p class="wb-head">${head}</p>${bar}${me}${top}${lastHtml}${weekHtml}`;
}

// The world boss part of the result screen: this run's points, the player's
// total and rank, and how the run ended. It refreshes once the last report is
// answered. text(es, en, zh, pt, ja).
export function worldBossResultHtml(run, text) {
  const event = run.state?.event, me = run.state?.me;
  const why = {
    time: text("Se acabó el tiempo de esta partida: Maya se esconde en el nido.", "This run is over: Maya burrows back into the nest.", "本場時間到：蟻后鑽回地底。", "O tempo desta partida acabou: Maya se esconde no ninho.", "今回の時間切れ：マヤーは地中に潜った。"),
    escaped: text("Se acabó el tiempo del evento: Maya vuelve al fondo del nido.", "The event is over: Maya retreats into the nest.", "討伐時間結束：蟻后退回巢穴深處。", "O evento acabou: Maya volta ao fundo do ninho.", "討伐時間終了：マヤーは巣の奥へ退いた。"),
    defeated: text("¡Maya ha caído para todos!", "Maya has fallen for everyone!", "全服已擊敗蟻后！", "Maya caiu para todos!", "全員でマヤーを撃破！"),
  }[run.ended] ?? "";
  const rank = me?.rank ? `#${me.rank}${event?.players ? ` / ${format(event.players)}` : ""}` : "—";
  const capped = run.sent + 1 < run.earned && !run.replaced
    ? `<small>${text("Contados", "Counted", "實際計入", "Contados", "計上")} ${format(run.sent)}</small>` : "";
  return `<h3>${text("Caza de Maya", "Maya hunt", "世界王討伐", "Caçada à Maya", "マヤー討伐")}</h3>`
    + (why ? `<p class="wb-why">${why}</p>` : "")
    + `<div class="wb-result-grid">`
    + `<span>${text("Puntos de esta partida", "This run's points", "本場討伐點", "Pontos desta partida", "今回の討伐ポイント")}</span><b>${format(run.earned)}</b>${capped}`
    + `<span>${text("Tu total", "Your total", "累積討伐點", "Seu total", "累計")}</span><b>${format(me?.points ?? 0)}</b>`
    + `<span>${text("Clasificación", "Rank", "目前名次", "Classificação", "順位")}</span><b>${rank}</b>`
    + `</div>`
    + (run.replaced ? `<p class="wb-off">${text("Otra partida tuya contaba: esta no sumó", "Another run of yours was counting: this one did not add", "你在另一場計點，這一場沒有計入", "Outra partida sua estava contando: esta não somou", "別のプレイが集計中だったため、このプレイは加算されなかった")}</p>` : "")
    + (run.failures ? `<p class="wb-off">${text("Sin conexión: los puntos se enviarán al volver", "Offline: points will be sent when back", "連線中斷：點數恢復連線後補送", "Sem conexão: os pontos serão enviados ao voltar", "オフライン：復帰後に送信")}</p>` : "");
}

export function mountWorldBossResult(run, container, text, doc = globalThis.document) {
  if (!container) return null;
  container.querySelector("#wb-result")?.remove();
  const box = doc.createElement("section");
  box.id = "wb-result";
  const render = () => { box.innerHTML = worldBossResultHtml(run, text); };
  render();
  container.prepend(box);
  run.settle?.().then(render, render);
  return box;
}

// ---- South gate announcements -------------------------------------------------
// The south gate subscribes to the battle service's world boss stream (server-sent
// events): the public state, and notices as they happen. The single-player fountain
// plaza never subscribes. EventSource reconnects by itself (the service spreads the
// retries) and the first message after a reconnect is the current state.
export function subscribeWorldBossNews({ onState, onNotice, serverLoader = worldBossServer, EventSourceImpl = globalThis.EventSource } = {}) {
  let source = null, closed = false;
  void (async () => {
    const endpoint = await serverLoader();
    if (closed || !endpoint || !EventSourceImpl) return;
    source = new EventSourceImpl(`${endpoint}/stream`);
    source.addEventListener("state", event => { try { onState?.(JSON.parse(event.data)); } catch {} });
    source.addEventListener("notice", event => { try { onNotice?.(JSON.parse(event.data)); } catch {} });
  })();
  return { close() { closed = true; source?.close(); } };
}

const hhmm = at => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

// One line for the south gate chat, or null. text(es, en, zh, pt, ja).
export function worldBossNoticeText(notice, text) {
  if (notice?.type === "soon") return text("La jefa mundial Maya aparece a las {t}: entra desde el Calabozo especial.", "World boss Maya appears at {t}: join from the Special Dungeon.", "世界王蟻后將於 {t} 出現，到特殊副本參加討伐！", "A chefe mundial Maya aparece às {t}: entre pelo Calabouço especial.", "ワールドボス・マヤーが {t} に出現。特殊ダンジョンから参加しよう！").replace("{t}", hhmm(notice.startsAt));
  if (notice?.type === "open") return text("¡Maya ha aparecido como jefa mundial! Entra desde el Calabozo especial.", "World boss Maya is here! Join from the Special Dungeon.", "世界王蟻后出現了！到特殊副本參加討伐！", "A chefe mundial Maya apareceu! Entre pelo Calabouço especial.", "ワールドボス・マヤー出現！特殊ダンジョンから参加しよう！");
  return notice ? worldBossFeedText(notice, text) : null;
}

// The ticker line for a state at server time `at`, or null when there is nothing
// to say: the coming event in its last WORLD_BOSS_NOTICE_MINUTES, the open event,
// and for ten minutes after, how it ended.
export function worldBossTickerText(state, at, text) {
  const event = state?.event;
  if (state?.active && event && !event.result)
    return `${text("¡Maya mundial!", "World Maya is here!", "世界王蟻后出現中！", "Maya mundial!", "ワールドマヤー出現中！")} ${Math.ceil(worldBossShare(event.left, event.max) * 100)}% · ${clock(event.endsAt - at)} · ${text("Calabozo especial", "Special Dungeon", "到特殊副本參加", "Calabouço especial", "特殊ダンジョンへ")}`;
  if (event?.result && at - (event.endedAt ?? 0) < 10 * 6e4)
    return event.result === "defeated"
      ? text("¡Maya derrotada por todos!", "Maya defeated by everyone!", "全服已擊敗蟻后！", "Maya derrotada por todos!", "全員でマヤーを撃破！") + (event.lastHit?.name ? ` ${text("Último golpe", "Last hit", "最後一擊", "Último golpe", "とどめ")}: ${event.lastHit.name}` : "")
      : text("Maya volvió al fondo del nido", "Maya retreated into the nest", "蟻后退回巢穴深處", "Maya voltou ao fundo do ninho", "マヤーは巣の奥へ退いた");
  if (state?.next && state.next > at && state.next - at <= WORLD_BOSS_NOTICE_MINUTES * 6e4)
    return text("Maya aparece a las {t} · {left}", "Maya appears at {t} · {left}", "世界王蟻后將於 {t} 出現 · 剩 {left}", "Maya aparece às {t} · {left}", "マヤーは {t} に出現 · 残り {left}")
      .replace("{t}", hhmm(state.next)).replace("{left}", clock(state.next - at));
  return null;
}

// The south gate ticker under the quick party button, plus a chat line for each
// notice. system(line) writes a local system line in the town chat (not posted).
// onEnded() runs when an event ends while the player is here (its results can be claimed).
export function mountWorldBossTicker({ root, system = () => {}, onEnded = () => {}, text = (es, en, zh) => zh, subscribe = subscribeWorldBossNews, doc = globalThis.document }) {
  const ticker = doc.createElement("div");
  ticker.className = "town-wb-ticker";
  ticker.id = "town-wb-ticker";
  ticker.setAttribute("role", "status");
  ticker.hidden = true;
  root.appendChild(ticker);
  let state = null, offset = 0;
  const render = () => {
    const line = worldBossTickerText(state, Date.now() + offset, text);
    ticker.hidden = !line;
    if (line && ticker.textContent !== line) ticker.textContent = line;
  };
  const news = subscribe({
    onState: value => { state = value; offset = (value?.now ?? Date.now()) - Date.now(); render(); },
    onNotice: notice => {
      const line = worldBossNoticeText(notice, text);
      if (line) system(line);
      // Opening and ending change the ticker before the next state arrives.
      if (notice.type === "open" && state) state = { ...state, active: true, event: { ...state.event, id: notice.event, startsAt: notice.startsAt, endsAt: notice.endsAt, max: notice.max, left: notice.max, result: null } };
      if ((notice.type === "defeated" || notice.type === "escaped") && state?.event)
        state = { ...state, active: false, event: { ...state.event, result: notice.type, endedAt: notice.at, ...notice.type === "defeated" ? { left: 0, lastHit: { name: notice.name, job: notice.job } } : {} } };
      if (notice.type === "defeated" || notice.type === "escaped") onEnded();
      render();
    },
  });
  const timer = setInterval(render, 1000);
  return { destroy() { clearInterval(timer); news?.close(); ticker.remove(); } };
}

// ---- Phase three: results and achievements --------------------------------------
// A finished event's result is claimed once (the event id is the receipt) into
// the account's world boss record, which the chronicle's achievements read:
// events taken part in, kills shared, top 10%, first places and last hits.
export const WORLD_BOSS_CLAIMS_KEPT = 60;
export function applyWorldBossResults(record, results = []) {
  const next = { claimed: [], events: 0, wins: 0, top: 0, first: 0, lastHits: 0, best: null, ...record };
  next.claimed = [...next.claimed];
  const fresh = [];
  // Oldest first, so the newest claims are the ones kept.
  for (const result of [...results].reverse()) {
    if (!result?.event || next.claimed.includes(result.event)) continue;
    next.claimed.push(result.event);
    fresh.push(result);
    if (result.joined) { next.events++; if (result.result === "defeated") next.wins++; }
    if (result.top) next.top++;
    if (result.first) next.first++;
    if (result.lastHit) next.lastHits++;
    if (result.rank && (next.best === null || result.rank < next.best)) next.best = result.rank;
  }
  if (next.claimed.length > WORLD_BOSS_CLAIMS_KEPT) next.claimed = next.claimed.slice(-WORLD_BOSS_CLAIMS_KEPT);
  return { record: next, fresh: fresh.reverse() };
}

// The settlement dialog for newly claimed results, newest first.
export function worldBossResultsHtml(fresh, text) {
  const when = at => `${new Date(at).toLocaleDateString([], { month: "numeric", day: "numeric" })} ${hhmm(at)}`;
  return `<ul class="wb-results">${fresh.map(result => {
    const marks = [result.first && text("1.º puesto", "1st place", "第 1 名", "1º lugar", "1位"), !result.first && result.top && text("Top 10 %", "Top 10%", "前 10%", "Top 10%", "上位10%"),
      result.lastHit && text("Último golpe", "Last hit", "最後一擊", "Último golpe", "とどめ")].filter(Boolean);
    return `<li><b>${when(result.startsAt)}</b> · ${result.result === "defeated" ? text("Derrotada", "Defeated", "全服擊敗", "Derrotada", "撃破") : text("Escapó", "Escaped", "退回巢穴", "Escapou", "逃走")}`
      + ` · #${result.rank} / ${format(result.players)} · ${format(result.points)} ${text("puntos", "points", "討伐點", "pontos", "ポイント")}`
      + (marks.length ? ` · <span class="wb-mark">${marks.join(" · ")}</span>` : "")
      + (result.joined ? "" : `<br><small>${text("Menos de 500 puntos: no cuenta como participación", "Under 500 points: not counted as taking part", "未滿 500 點，不算參與", "Menos de 500 pontos: não conta como participação", "500ポイント未満のため参加扱いにならない")}</small>`)
      + `</li>`;
  }).join("")}</ul>`;
}

// ---- Guest mailbox letters -------------------------------------------------------
// Each newly claimed result becomes a letter for the south gate postman
// (standalone-mailbox.js), instead of a dialog. Title, body and sender are kept in
// Spanish, English and Chinese, the languages letters carry; the achievements
// the claim completed (names already in the player's language) go in the newest one.
export function worldBossLetters(fresh, unlocked = []) {
  const when = at => `${new Date(at).toLocaleDateString([], { month: "numeric", day: "numeric" })} ${hhmm(at)}`;
  const versions = build => ({ es: build(0), en: build(1), zh: build(2) });
  return fresh.map((result, index) => {
    const t = (...texts) => i => texts[i];
    const lines = i => {
      const pick = (...texts) => texts[i], colon = pick(": ", ": ", "：");
      const marks = [result.first && pick("1.º puesto", "1st place", "第 1 名"), !result.first && result.top && pick("Top 10 %", "Top 10%", "前 10%"),
        result.lastHit && pick("Último golpe", "Last hit", "最後一擊")].filter(Boolean);
      const out = [
        pick("Caza de Maya (empezó el {t})", "Maya hunt (started {t})", "蟻后討伐（{t} 開始）").replace("{t}", when(result.startsAt)),
        pick("Resultado", "Result", "結果") + colon + (result.result === "defeated" ? pick("derrotada por todos", "defeated by everyone", "全服擊敗") : pick("volvió al fondo del nido", "retreated into the nest", "蟻后退回巢穴深處")),
        pick("Tu puesto", "Your rank", "你的名次") + colon + "#" + result.rank + " / " + format(result.players),
        pick("Puntos", "Points", "討伐點") + colon + format(result.points),
      ];
      if (marks.length) out.push(marks.join(" · "));
      if (!result.joined) out.push(pick("Menos de 500 puntos: no cuenta como participación.", "Under 500 points: not counted as taking part.", "未滿 500 點，不算參與。"));
      if (index === 0 && unlocked.length) out.push("", pick("Logros nuevos", "New achievements", "新成就") + colon + unlocked.join(" · "),
        pick("Míralos con el Cronista de hazañas.", "See them with the Feats Chronicler.", "到事蹟記錄者查看。"));
      return out.join("\n");
    };
    return {
      key: `world-boss:${result.event}`, kind: "notice",
      from: versions(t("Guardia del nido", "Nest Guard", "蟻穴守衛")),
      title: versions(t("Resultado de la caza de Maya", "Maya hunt results", "世界王結算")),
      body: versions(lines),
    };
  });
}
