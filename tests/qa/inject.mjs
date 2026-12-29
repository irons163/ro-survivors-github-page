// Downstream QA only. Never write this output into the game's build directory.
export function instrumentQaBundle(source) {
  const edits = [
    [
      "hurtPlayer(e,t,s=!1,magic=false,fire=false){",
      "hurtPlayer(e,t,s=!1,magic=false,fire=false){if(globalThis.__RO_QA__?.lockHp)return;",
    ],
    [
      "damageEnemy(e,t,s){var M,E,$;",
      "damageEnemy(e,t,s){t*=globalThis.__RO_QA__?.power??1;var M,E,$;",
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
  return `${source}\n;globalThis.__RO_QA__&&Object.assign(globalThis.__RO_QA__,(${testCharacterKit})());\n;globalThis.__RO_QA__?.attach();\n`;
}

// Appended to the game bundle as text, so every free name here is one of the
// bundle's own. The Pages QA browser test presses the button to catch renames.
const testCharacterKit = `() => {
  const level = 99;
  const orders = {mage:["int","dex","vit"], acolyte:["int","vit","dex"], archer:["dex","agi","vit"], thief:["agi","str","dex","vit"]};
  return {
    characters: () => Tn(),
    saved: () => progressSaved(),
    gear: () => Pt().inventory.filter(item => String(item.owner).startsWith("qa-")).map(item => ({...item,
      name:kt(item.itemId), cardNames:item.cards.filter(Boolean).map(id => jt(id)), monsters:item.cards.filter(Boolean).map(id => Zt[id].monster ?? id),})),
    jobs: () => za.map(job => job.id).filter(id => (_e(id).rank ?? 1) === 2).map(id => {
      const hero = {job:id, look:{gender:"m"}}, advancedJob = glastAdvancement(hero)?.id;
      return [id, advancedJob ? Ju({...hero, advancedJob}) : La(_e(id), "m")];
    }),
    makeCharacter(id) {
      const taken = Tn(), slot = [...Array(bg).keys()].find(n => !taken.some(c => c.slot === n));
      if (slot === undefined) return false;
      const base = _e(id).base;
      const character = standaloneSecondJobCharacter({...OI(base), job:base, id:"qa-" + Date.now(), name:"QA" + (slot + 1), slot, promotion:id,
        look:{gender:"m", hair:1, hairColor:0, cloth:0}, record:II(), createdAt:Date.now(), stagesCleared:[], mvpsDefeated:[]});
      // Past the Glast Heim story: the transcendent class, its skills and job levels.
      const advancedJob = glastAdvancement(character)?.id;
      if (advancedJob) Object.assign(character, {advancedJob, glastRescued:true});
      // It brings its own gear, so the game must not add the starter kit.
      Object.assign(character, {level, jobLevel:Wi(character), starterGiven:true});
      let stats = zi(), raised = true;
      while (raised) {
        raised = false;
        for (const key of orders[base] ?? ["str","vit","dex","agi"]) {
          const next = {...stats, [key]:stats[key] + 1};
          if (next[key] <= ul && _r(level, next) >= 0) [stats, raised] = [next, true];
        }
      }
      // The transcendent classes pick two specialisations; Spiral Pierce's comes first.
      const mastery = advancedTalentIdsFor(character);
      const main = It[mastery.find(key => key.startsWith("advanced_spiral")) ?? mastery[0]]?.branch ?? 0;
      Object.assign(character, {spec:main, ...advancedJob ? {secondarySpec:main === 0 ? 1 : 0} : {}});
      const talents = character.talents = {};
      for (raised = true; raised;) {
        raised = false;
        // Spiral Pierce and the other transcendent skills get their points first.
        const rank = id => id.startsWith("advanced_spiral") ? 0 : It[id].advanced ? 1 : 2;
        for (const talent of Object.keys(It).sort((a, b) => rank(a) - rank(b))) if ((talents[talent] ?? 0) < It[talent].maxRank
          && ob(It[talent], character.job, character.jobLevel, talents, Mv(character))) {
          talents[talent] = (talents[talent] ?? 0) + 1;
          raised = true;
        }
      }
      Object.assign(character, {stats, talents});
      // The best wearable piece for each slot, picked like the game's own starter kit.
      const pool = Object.values(Ae).filter(def => !def.starter && !Du(def.id) && Ao(character, def));
      const all = p0(character, pool, "weapon", level), ranged = _e(character.job).scaling === "ranged";
      // A Lord Knight carries a spear, for Spiral Pierce and the other spear skills.
      const spears = advancedJob === "lord_knight" ? all.filter(pick => ["창","양손창"].includes(Ae[pick.g.itemId].wtype)) : [];
      const weapons = spears.length ? spears : all;
      const weapon = weapons.find(pick => Ae[pick.g.itemId].jobs?.includes(character.job))
        ?? (ranged ? weapons.find(pick => Ae[pick.g.itemId].wtype === "활") : undefined) ?? weapons[0];
      const twoHanded = !!weapon && Vo(Ae[weapon.g.itemId]);
      // A prize copy is the same monster's card under another number.
      const stash = Pt(), equipped = {}, counted = new Set(), cardName = id => Zt[id].monster ?? id;
      for (const place of ua) {
        if (place.id === "shield" && twoHanded) continue;
        const best = place.id === "weapon" ? weapon : p0(character, pool, place.gear, level)[0];
        if (!best) continue;
        // Every piece is a relic, fully refined. Two places can take the same kind
        // of item, so each gets its own copy.
        const relic = WORLD_BOSS_RELIC_QUALITY, itemId = best.g.itemId, {slot} = Ae[itemId];
        const item = {...best.g, uid:hC(), owner:character.id, refine:zs, quality:relic,
          affixes:Sh(relic, best.g.tier, itemId, character.job)};
        // No card twice on one character: several of them do not stack.
        item.cards = Array.from({length:ig(itemId, relic)}, () => {
          const card = Object.keys(Zt).map(Number)
            .filter(key => Zt[key].compound === LE(slot) && !counted.has(cardName(key)))
            .sort((a, b) => Wl(b, character.job) - Wl(a, character.job))[0];
          if (card) counted.add(cardName(card));
          return card ?? null;
        });
        // Stat gems in the relic's sockets, the most valuable one each colour allows.
        const gems = ["g","o","b"].filter(color => tx(color, slot))
          .flatMap(color => fw[color].map(what => [color, what, 4].join(".")))
          .sort((a, b) => nI(b, character.job, Eh(itemId), character) - nI(a, character.job, Eh(itemId), character));
        const holes = ub(best.g.tier, relic);
        if (holes && gems.length) item.jewels = Array.from({length:holes}, () => gems[0]);
        stash.inventory.push(item);
        equipped[place.id] = item.uid;
      }
      Yo(stash);
      character.equipped = equipped;
      sd([...taken, character]);
      return true;
    },
  };
}`;

// Serialized by Playwright into this session only; no game imports or disk writes.
export function installQaPanel({ origin, lockHp, speed, mode = "local", reset }) {
  if (location.origin !== origin || window !== window.top) return;
  const state = { lockHp, speed, power: 1, attached: false, attach() { state.attached = true; refresh(); } };
  Object.defineProperty(globalThis, "__RO_QA__", { value: state });
  let hp, pace, status, network, retry, clock, job, make, power;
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
    hp.disabled = pace.disabled = power.disabled = !state.attached;
    if (make && state.attached && state.jobs) {
      if (!job.options.length) job.append(...state.jobs().map(([id, name]) => new Option(name, id)));
      job.disabled = make.disabled = false;
    }
    status.textContent = state.attached
      ? `鎖血${state.lockHp ? "開" : "關"} · ${state.speed === 5 ? "實際 5 倍速（覆蓋遊戲倍率）" : "遊戲原速"}${state.power > 1 ? ` · 傷害 ×${state.power}` : ""}`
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
        <label>傷害倍率 <select id="qa-power" disabled><option value="1">×1（原本）</option><option value="10">×10</option><option value="50">×50</option><option value="200">×200</option></select></label>
        ${mode === "pages" ? '<select id="qa-job" aria-label="測試角色職業" disabled></select><button id="qa-character" type="button" disabled>建立 Lv99 測試角色</button><small id="qa-made" role="status"></small>' : ""}
        <small>${mode === "pages" ? "QA 存檔獨立保存；僅測單機玩法。" : "暫存角色，關閉視窗即丟棄。對外連線已阻擋。"}</small>
        ${mode === "pages" ? '<p id="qa-network" role="alert" hidden></p><button id="qa-retry" type="button" hidden disabled>重新載入 QA</button><button id="qa-reset" type="button">清除 QA 存檔</button><a href="../" id="qa-normal">返回正常遊戲</a>' : ""}
      </details>`;
    hp = root.querySelector("#qa-lock-hp");
    pace = root.querySelector("#qa-speed");
    status = root.querySelector('[role="status"]');
    power = root.querySelector("#qa-power");
    network = root.querySelector("#qa-network"); retry = root.querySelector("#qa-retry");
    retry?.addEventListener("click", () => { if (Date.now() >= (window.__RO_QA_RATE_UNTIL__ ?? 0)) location.reload(); });
    hp.addEventListener("change", () => { state.lockHp = hp.checked; refresh(); });
    pace.addEventListener("change", () => { state.speed = pace.checked ? 5 : 1; refresh(); });
    power.addEventListener("change", () => { state.power = Number(power.value); refresh(); });
    root.querySelector("#qa-reset")?.addEventListener("click", reset);
    job = root.querySelector("#qa-job"); make = root.querySelector("#qa-character");
    make?.addEventListener("click", async () => {
      const made = root.querySelector("#qa-made");
      if (!state.makeCharacter(job.value)) { made.textContent = "角色欄位已滿，請先清除 QA 存檔。"; return; }
      // The character list is read on load, so start again. Saves reach the
      // database a moment later: reloading before that would lose the character.
      made.textContent = "儲存中…";
      if (await state.saved()) location.reload();
      else made.textContent = "角色沒有存成功，請重新整理後再試一次。";
    });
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
