// Downstream QA only. Never write this output into the game's build directory.
export function instrumentQaBundle(source) {
  const edits = [
    [
      "hurtPlayer(e,t,s=!1,magic=false,fire=false){",
      "hurtPlayer(e,t,s=!1,magic=false,fire=false){if(globalThis.__RO_QA__?.lockHp)return;",
    ],
    [
      "tr>0&&W.endless?W.advance(u.deltaMS/1e3*lW(W)):W.advance(u.deltaMS/1e3,qc)",
      "globalThis.__RO_QA__?.speed===5?W.advance(u.deltaMS/1e3,5):tr>0&&W.endless?W.advance(u.deltaMS/1e3*lW(W)):W.advance(u.deltaMS/1e3,qc)",
    ],
  ];
  for (const [anchor, replacement] of edits) {
    if (source.split(anchor).length !== 2) {
      throw new Error(`QA 注入點已改變或不唯一，拒絕啟動：${anchor}`);
    }
    source = source.replace(anchor, replacement);
  }
  return `${source}\n;globalThis.__RO_QA__?.attach();\n`;
}

// Serialized by Playwright into this session only; no game imports or disk writes.
export function installQaPanel({ origin, lockHp, speed, mode = "local", reset }) {
  if (location.origin !== origin || window !== window.top) return;
  const state = { lockHp, speed, attached: false, attach() { state.attached = true; refresh(); } };
  Object.defineProperty(globalThis, "__RO_QA__", { value: state });
  let hp, pace, status, network, retry, clock;
  const cooldown = until => {
    window.__RO_QA_RATE_UNTIL__ = Math.max(window.__RO_QA_RATE_UNTIL__ ?? 0, until);
    if (!clock) clock = setInterval(refresh, 1000);
    refresh();
    network?.closest("details").setAttribute("open", "");
  };
  function refresh() {
    if (!status) return;
    hp.checked = state.lockHp;
    pace.checked = state.speed === 5;
    hp.disabled = pace.disabled = !state.attached;
    status.textContent = state.attached
      ? `鎖血${state.lockHp ? "開" : "關"} · ${state.speed === 5 ? "實際 5 倍速（覆蓋遊戲倍率）" : "遊戲原速"}`
      : "等待 QA 注入；尚未啟用";
    if (network && window.__RO_QA_RATE_UNTIL__) {
      const seconds = Math.max(0, Math.ceil((window.__RO_QA_RATE_UNTIL__ - Date.now()) / 1000));
      network.hidden = retry.hidden = false;
      network.textContent = seconds ? `GitHub Pages 暫時限流。請等 ${seconds} 秒後再試，角色存檔保留。` : "冷卻時間已過，可手動重試；角色存檔保留。";
      retry.disabled = seconds > 0;
      if (!seconds) { clearInterval(clock); clock = undefined; }
    }
  }
  function mount() {
    const host = document.createElement("aside");
    host.id = "ro-qa-panel";
    host.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:2147483647;max-width:calc(100vw - 16px);";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>
        :host{color-scheme:dark;font:14px/1.5 system-ui,sans-serif}
        [hidden]{display:none!important}
        details{box-sizing:border-box;background:#171b24;color:#fff;border:2px solid #ffd369;border-radius:8px;padding:8px 12px;max-width:340px}
        summary{cursor:pointer;font-weight:700;color:#ffd369}
        label{display:block;cursor:pointer;margin-top:6px}
        input{accent-color:#ffd369;margin-right:6px;min-width:18px;min-height:18px;vertical-align:middle}
        input:focus-visible,summary:focus-visible{outline:2px solid #fff;outline-offset:3px}
        p{margin:4px 0 0}small{display:block;color:#e0e4ec}
        button,a{font:inherit;color:#fff;background:#30394b;border:1px solid #b7c5dd;border-radius:4px;padding:6px 9px;margin:8px 6px 0 0;display:inline-block;text-underline-offset:3px}
        button{cursor:pointer}button:hover,a:hover{background:#46536a}button:focus-visible,a:focus-visible{outline:2px solid #ffd369;outline-offset:3px}
        button:disabled{opacity:.55;cursor:wait}
      </style>
      <details open>
        <summary>${mode === "pages" ? "下游 Pages QA" : "QA 測試瀏覽器"}</summary>
        <p role="status" aria-live="polite"></p>
        <label><input id="qa-lock-hp" type="checkbox" disabled>鎖血（免受傷害，不補血）</label>
        <label><input id="qa-speed" type="checkbox" disabled>5 倍速（關閉恢復遊戲原速）</label>
        <small>${mode === "pages" ? "QA 存檔獨立保存；僅測單機玩法。" : "暫存角色，關閉視窗即丟棄。對外連線已阻擋。"}</small>
        ${mode === "pages" ? '<p id="qa-network" role="alert" hidden></p><button id="qa-retry" type="button" hidden disabled>重新載入 QA</button><button id="qa-reset" type="button">清除 QA 存檔</button><a href="../" id="qa-normal">返回正常遊戲</a>' : ""}
      </details>`;
    hp = root.querySelector("#qa-lock-hp");
    pace = root.querySelector("#qa-speed");
    status = root.querySelector('[role="status"]');
    network = root.querySelector("#qa-network"); retry = root.querySelector("#qa-retry");
    retry?.addEventListener("click", () => { if (Date.now() >= (window.__RO_QA_RATE_UNTIL__ ?? 0)) location.reload(); });
    hp.addEventListener("change", () => { state.lockHp = hp.checked; refresh(); });
    pace.addEventListener("change", () => { state.speed = pace.checked ? 5 : 1; refresh(); });
    root.querySelector("#qa-reset")?.addEventListener("click", reset);
    if (mode === "pages") root.querySelector("#qa-normal").href = document.baseURI;
    for (const event of ["keydown", "keyup", "pointerdown", "pointerup", "click"]) {
      host.addEventListener(event, e => e.stopPropagation());
    }
    document.body.append(host);
    if (mode === "pages") {
      const controls = ["skillbar", "runitems"].map(id => document.getElementById(id)).filter(Boolean);
      const details = root.querySelector("details");
      const place = () => {
        const visible = controls.map(control => control.getBoundingClientRect()).filter(rect => rect.width && rect.height);
        const top = matchMedia("(max-width: 980px)").matches && visible.length
          ? Math.min(...visible.map(rect => rect.top)) : innerHeight;
        host.style.bottom = `${Math.max(8, innerHeight - top + 8)}px`;
        details.style.maxHeight = `${Math.max(72, top - 16)}px`;
        details.style.overflowY = "auto";
      };
      const observer = new ResizeObserver(place);
      for (const control of controls) observer.observe(control);
      window.addEventListener("resize", place);
      place();
    }
    refresh();
    if (mode === "pages") {
      window.addEventListener("ro-qa-rate-limited", event => cooldown(event.detail));
      if (window.__RO_QA_RATE_UNTIL__) cooldown(window.__RO_QA_RATE_UNTIL__);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
}
