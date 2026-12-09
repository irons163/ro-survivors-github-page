// Audited, fully registered items that had no local acquisition route when the
// shop opened. The knuckles and katars now also drop (standalone-weapon-drops.js).
// Waghnak (1801), retired ores and the in-run Artifact identities stay excluded.
export const STANDALONE_GEAR_IDS = Object.freeze([
  5038, 2299, 2256, 5013, 2234, 2311, 2353, 2367, 2515, 2507, 2418,
  2419, 2115, 2614, 2678, 2679, 1124, 1131, 1138, 1466, 1722, 1734,
  1504, 1519, 1528, 1222, 1250, 1253, 1261, 1265, 1304, 1370, 13301,
  13303, 13001, 13156, 13160, 1252, 1254, 1256, 1262, 1803, 1805, 1809,
  1812, 1813, 1550, 1553, 1555, 1557, 1558, 1901, 1905, 1909, 1913,
  1950, 1954, 1958, 1964, 1217, 13006, 2322, 2527,
]);
export const STANDALONE_CARD_IDS = Object.freeze([4003, 4007, 4085, 4143, 4144]);
// Baphomet Card [Prize]: handed out by the Ms008 challenge, never dropped by a stage.
export const MS008_PRIZE_CARD_ID = 4147;
// Evil Snake Lord: not part of the stage's boss list; it appears when incense is burned.
export const FESTIVAL_SECRET_BOSS_ID = "dark_snake_lord";

const gearIds = new Set(STANDALONE_GEAR_IDS);
const cardIds = new Set(STANDALONE_CARD_IDS);
const gearSlots = new Set([
  "head_top", "head_mid", "head_low", "weapon", "shield", "armor", "garment", "shoes", "acc",
]);
const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isAmount = (value) => Number.isSafeInteger(value) && value >= 0;

export class StandaloneCollectionError extends Error {
  constructor(code) {
    super(`Standalone collection: ${code}`);
    this.name = "StandaloneCollectionError";
    this.code = code;
  }
}

/** Synchronous adapters keep each paid operation in one fresh account commit.
 * No inventory is changed by browsing. Unlock rewards stay outside this shop. */
export function createStandaloneCollectionStore(adapters) {
  const {
    isStandalone, getCharacter, getStash, saveStash, canEquip, makeItem,
    cardSlots, gearSellPrice, cardSellPrice,
  } = adapters;
  const getGear = adapters.getGear ?? ((id) => adapters.gearDefinitions?.[id]);
  const getCard = adapters.getCard ?? ((id) => adapters.cardDefinitions?.[id]);
  for (const fn of [
    isStandalone, getCharacter, getStash, saveStash, canEquip, makeItem,
    cardSlots, gearSellPrice, cardSellPrice,
  ]) {
    if (typeof fn !== "function") throw new TypeError("Synchronous collection adapters are required.");
  }
  const fail = (code) => { throw new StandaloneCollectionError(code); };
  const sync = (fn, ...args) => {
    const result = fn(...args);
    if (result && typeof result.then === "function") fail("invalid");
    return result;
  };
  const character = (id) => {
    if (sync(isStandalone) !== true) fail("standalone");
    if (typeof id !== "string" || !id) fail("character");
    const current = sync(getCharacter, id);
    if (!isRecord(current) || current.id !== id || !["m", "f"].includes(current.look?.gender)) {
      fail("character");
    }
    return current;
  };
  const stash = () => {
    const current = sync(getStash);
    if (!isRecord(current) || !isAmount(current.kafra) || !Array.isArray(current.inventory)
        || !isRecord(current.cards)) fail("invalid");
    return current;
  };
  const validBonuses = (definition) => Array.isArray(definition?.bonuses)
    && definition.bonuses.every((bonus) => typeof bonus?.apply === "function" && typeof bonus?.text === "function");
  const price = (sellValue, factor) => {
    if (!isAmount(sellValue) || sellValue > Math.floor(Number.MAX_SAFE_INTEGER / factor)) fail("overflow");
    return Math.max(60, sellValue * factor);
  };
  const gearOffer = (current, id) => {
    if (!gearIds.has(id)) fail("invalid");
    const definition = sync(getGear, id);
    if (!isRecord(definition) || !gearSlots.has(definition.slot) || definition.starter
        || !validBonuses(definition) || (definition.slot === "weapon" && !definition.wtype)) fail("unavailable");
    if ((definition.gender && definition.gender !== current.look.gender)
        || sync(canEquip, current, definition) !== true) fail("unavailable");
    const slots = sync(cardSlots, id, 0);
    if (!isAmount(slots) || slots > 8) fail("invalid");
    const prototype = {
      itemId: id, quality: 0, tier: 1, affixes: [],
      cards: Array.from({ length: slots }, () => null),
    };
    return { id, prototype, price: price(sync(gearSellPrice, prototype), 5) };
  };
  const cardOffer = (id) => {
    if (!cardIds.has(id)) fail("invalid");
    const definition = sync(getCard, id);
    if (!isRecord(definition) || !validBonuses(definition)) fail("unavailable");
    return { id, price: price(sync(cardSellPrice, id), 2) };
  };
  let busy = false;
  const transaction = (run) => {
    if (busy) fail("busy");
    busy = true;
    try { return run(); } finally { busy = false; }
  };
  const offers = (ids, quote) => ids.flatMap((id) => {
    try { return [quote(id)]; } catch (error) {
      if (error instanceof StandaloneCollectionError && error.code === "unavailable") return [];
      throw error;
    }
  });
  return Object.freeze({
    catalog(characterId) {
      const current = character(characterId);
      return {
        balance: stash().kafra,
        gear: offers(STANDALONE_GEAR_IDS, (id) => gearOffer(current, id)),
        cards: offers(STANDALONE_CARD_IDS, cardOffer),
      };
    },
    buyGear(characterId, id) {
      return transaction(() => {
        const offer = gearOffer(character(characterId), id);
        const current = stash();
        if (current.kafra < offer.price) fail("funds");
        const generated = sync(makeItem, id, offer.prototype.cards.length);
        if (!isRecord(generated) || typeof generated.uid !== "string" || !generated.uid
            || current.inventory.some((entry) => entry.uid === generated.uid)) fail("invalid");
        const item = {
          ...offer.prototype, uid: generated.uid, affixes: [],
          cards: [...offer.prototype.cards], isNew: true,
        };
        sync(saveStash, {
          ...current, kafra: current.kafra - offer.price,
          inventory: [...current.inventory, item],
        });
        return { kind: "gear", id, price: offer.price, item };
      });
    },
    buyCard(characterId, id) {
      return transaction(() => {
        character(characterId);
        const offer = cardOffer(id);
        const current = stash();
        const count = current.cards[id] ?? 0;
        if (!isAmount(count) || count === Number.MAX_SAFE_INTEGER) fail("overflow");
        if (current.kafra < offer.price) fail("funds");
        sync(saveStash, {
          ...current, kafra: current.kafra - offer.price,
          cards: { ...current.cards, [id]: count + 1 },
        });
        return { kind: "card", id, price: offer.price };
      });
    },
  });
}

const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g,
  (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

/** Render inside the existing NPC dialog. Names, icons and translation come
 * from the game; this module does not create sprites or a second modal. */
export function showStandaloneCollection({ characterId, onBack, ...adapters }) {
  const store = createStandaloneCollectionStore(adapters);
  const tr = typeof adapters.translate === "function" ? adapters.translate : (_es, en) => en;
  const root = () => adapters.getDialogRoot?.() ?? globalThis.document?.getElementById("npc-text");
  const amount = (value) => adapters.formatAmount?.(value) ?? value.toLocaleString();
  const names = {
    gear: () => tr("Equipo", "Gear", "裝備", "Equipamento", "装備"),
    card: () => tr("Cartas", "Cards", "卡片", "Cartas", "カード"),
  };
  const title = () => tr("Colección", "Collection", "收藏商店", "Coleção", "コレクション");
  const errors = {
    standalone: () => tr("Solo disponible en modo individual.", "Available in standalone mode only.", "僅限單機模式使用。", "Disponível apenas no modo individual.", "ソロモード専用です。"),
    character: () => tr("El personaje ya no está disponible.", "This character is no longer available.", "此角色已無法使用。", "Este personagem não está mais disponível.", "このキャラクターは利用できません。"),
    unavailable: () => tr("Este personaje no puede usarlo.", "This character cannot use this item.", "此角色無法使用這件物品。", "Este personagem não pode usar este item.", "このキャラクターは装備できません。"),
    funds: () => tr("No tienes suficientes Puntos Kafra.", "Not enough Kafra Points.", "卡普拉點數不足。", "Pontos Kafra insuficientes.", "カプラポイントが足りません。"),
    busy: () => tr("Otra compra está en curso.", "Another purchase is in progress.", "另一筆交易正在處理。", "Outra compra está em andamento.", "別の購入を処理中です。"),
    failed: () => tr("No se pudo completar la operación.", "The transaction could not be completed.", "無法完成這筆交易。", "Não foi possível concluir a operação.", "処理を完了できませんでした。"),
  };
  const errorText = (error) => (errors[error?.code] ?? errors.failed)();
  let category = "gear", query = "", active = true;
  const label = (kind, id) => kind === "gear" ? (adapters.itemName?.(id) ?? String(id))
    : kind === "card" ? (adapters.cardName?.(id) ?? String(id))
      : id;
  const icon = (kind, id) => kind === "gear" ? adapters.itemIcon?.(id)
    : kind === "card" ? adapters.cardIcon?.(id) : null;
  const buy = (kind, id) => {
    if (!active) return;
    try {
      if (kind === "gear") store.buyGear(characterId, id);
      else if (kind === "card") store.buyCard(characterId, id);
      else return;
      render(tr("Añadido a tu colección.", "Added to your collection.", "已加入收藏。", "Adicionado à sua coleção.", "コレクションに追加しました。"));
    } catch (error) { render(errorText(error), true); }
  };
  const render = (message = "", error = false) => {
    if (!active) return;
    let catalog;
    try { catalog = store.catalog(characterId); } catch (failure) {
      adapters.showDialog(title(), `<div class="standalone-collection"><p class="error">${escapeHTML(errorText(failure))}</p></div>`, backOptions());
      return;
    }
    const entries = category === "gear" ? catalog.gear.filter((entry) =>
      `${label("gear", entry.id)} ${entry.id}`.toLocaleLowerCase().includes(query.toLocaleLowerCase().trim()))
      : catalog.cards;
    const tabs = Object.entries(names).map(([id, name]) =>
      `<button class="inv-chip${category === id ? " active" : ""}" data-sc-category="${id}">${escapeHTML(name())}</button>`).join("");
    const search = category === "gear" ? `<p><input type="search" data-sc-search value="${escapeHTML(query)}" placeholder="${escapeHTML(tr("Buscar equipo", "Search gear", "搜尋裝備", "Buscar equipamento", "装備を検索"))}" aria-label="${escapeHTML(tr("Buscar equipo", "Search gear", "搜尋裝備", "Buscar equipamento", "装備を検索"))}"></p>` : "";
    const note = category === "gear" ? tr("Equipo común de tier 1 para este personaje.", "Common tier 1 gear this character can use.", "此角色可使用的普通品質、第 1 階裝備。", "Equipamento comum do tier 1 para este personagem.", "このキャラクターが使えるTier 1のコモン装備です。") : "";
    const rows = entries.map((entry) => {
      const picture = icon(category, entry.id);
      const disabled = catalog.balance < entry.price;
      const text = `${tr("Comprar", "Buy", "購買", "Comprar", "購入")} · ${amount(entry.price)}`;
      return `<div class="ore-row sc-item-row${picture ? "" : " sc-item-row--text"}">${picture ? `<img src="${escapeHTML(picture)}" alt="">` : ""}<div class="cand-info"><b>${escapeHTML(label(category, entry.id))}</b><small>${escapeHTML(category === "gear" ? "Tier 1" : names.card())}</small></div><div class="ore-buy"><button class="ro-btn small" data-sc-buy="${escapeHTML(entry.id)}"${disabled ? " disabled" : ""}>${escapeHTML(text)}</button></div></div>`;
    }).join("");
    const empty = tr("Nada para este filtro.", "No matching items.", "沒有符合條件的物品。", "Nenhum item correspondente.", "該当するアイテムがありません。");
    adapters.showDialog(title(), `<div class="standalone-collection"><div class="inv-filters">${tabs}</div>${search}${note ? `<p class="muted">${escapeHTML(note)}</p>` : ""}<div class="ore-list">${rows || `<p>${escapeHTML(empty)}</p>`}</div><p>${escapeHTML(tr("Puntos Kafra", "Kafra Points", "卡普拉點數", "Pontos Kafra", "カプラポイント"))}: <b>${escapeHTML(amount(catalog.balance))}</b></p>${message ? `<p${error ? ' class="error"' : ""}>${escapeHTML(message)}</p>` : ""}</div>`, backOptions());
    const dialog = root();
    dialog?.querySelectorAll("[data-sc-category]").forEach((button) => {
      button.onclick = () => {
        if (!Object.hasOwn(names, button.dataset.scCategory)) return;
        category = button.dataset.scCategory;
        render();
      };
    });
    dialog?.querySelectorAll("[data-sc-buy]").forEach((button) => {
      const kind = category;
      button.onclick = () => buy(kind, Number(button.dataset.scBuy));
    });
    const input = dialog?.querySelector("[data-sc-search]");
    if (input) input.oninput = () => {
      query = input.value;
      const selection = input.selectionStart;
      render();
      const replacement = root()?.querySelector("[data-sc-search]");
      replacement?.focus();
      // Search inputs do not support setSelectionRange in every browser.
      try { replacement?.setSelectionRange(selection, selection); } catch {}
    };
  };
  const cleanup = () => {
    active = false;
    root()?.querySelector(".standalone-collection")?.remove();
  };
  const backOptions = () => [{
    label: tr("Volver", "Back", "返回", "Voltar", "戻る"), primary: true,
    run: () => { cleanup(); onBack?.(); },
  }];
  render();
  return { close: cleanup, store };
}

/** Wiki section for gear that only the collection shop sells. The wiki's
 * "Gear by slot" page lists stage drops, so these items (such as the Ninja's
 * Huuma Shuriken) would otherwise be missing from the Librarian entirely. */
export function createStandaloneWikiSection(adapters) {
  const tr = adapters.translate;
  const getGear = adapters.getGear ?? ((id) => adapters.gearDefinitions?.[id]);
  const entries = () => {
    const dropped = adapters.droppedIds();
    return STANDALONE_GEAR_IDS.flatMap((id) => {
      const definition = getGear(id);
      if (!isRecord(definition) || definition.starter || dropped.has(id)
          || !gearSlots.has(definition.slot)) return [];
      return [{ id, definition }];
    });
  };
  const jobNames = (definition) => {
    const jobs = adapters.jobs();
    const names = jobs.filter((job) => adapters.canEquip(
      { job: job.key, look: { gender: definition.gender ?? "m" } }, definition,
    )).map((job) => job.name);
    return names.length === jobs.length
      ? tr("Todos los jobs", "All jobs", "所有職業", "Todas as classes", "全職業")
      : [...new Set(names)].join(" / ");
  };
  const cardEntries = () => {
    const dropped = adapters.droppedCardIds();
    return [...STANDALONE_CARD_IDS, MS008_PRIZE_CARD_ID].flatMap((id) => {
      const definition = adapters.cardDefinitions?.[id];
      return isRecord(definition) && !dropped.has(id) ? [{ id, definition }] : [];
    });
  };
  const cardSource = (id) => id === MS008_PRIZE_CARD_ID
    ? tr("Premio del desafío de Ms008", "Ms008 challenge prize", "Ms008 挑戰獎勵", "Prêmio do desafio de Ms008", "Ms008チャレンジの報酬")
    : tr("Tienda de colección", "Collection shop", "收藏商店", "Loja da coleção", "コレクションショップ");
  const cardGroups = () => {
    const list = cardEntries();
    return adapters.cardGroupOrder.flatMap((group) => {
      const items = list.filter((entry) => entry.definition.compound === group);
      return items.length ? [{ title: adapters.cardGroupName(group), items }] : [];
    });
  };
  const cardHtml = ({ id }) => `<div class="wk-gear wk-card">${adapters.image(adapters.cardImage(id))}<div>`
    + `<b>${escapeHTML(adapters.cardName(id))}</b>`
    + `<span class="wk-star">${escapeHTML(adapters.cardBonusText(id))}</span>`
    + `<small>${escapeHTML(cardSource(id))}</small></div></div>`;
  const card = ({ id, definition }) => {
    const picture = adapters.itemIcon(id);
    return `<div class="wk-gear">${picture ? adapters.image(picture) : ""}<div><b>${escapeHTML(adapters.itemName(id))}</b>`
      + `<small>${escapeHTML(jobNames(definition))}</small></div></div>`;
  };
  const groups = (list) => {
    const map = new Map();
    for (const entry of list) {
      const { slot, wtype } = entry.definition;
      const key = slot === "weapon" ? `weapon:${wtype ?? ""}` : slot;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(entry);
    }
    return [...map.entries()].map(([key, items]) => ({
      title: key.startsWith("weapon:")
        ? (adapters.weaponTypeName(key.slice(7)) ?? tr("Otras", "Other", "其他", "Outras", "その他"))
        : adapters.slotName(key),
      items,
    }));
  };
  return {
    id: "collection",
    name: () => tr("Colección", "Collection", "收藏商店專屬", "Coleção", "コレクション"),
    sub: () => tr("Equipo que no cae en los stages", "Gear that doesn't drop in stages", "不會從關卡掉落的裝備", "Equipamento que não cai nas fases", "ステージでドロップしない装備"),
    face: () => { const first = entries()[0]; return first ? adapters.image(adapters.itemIcon(first.id)) : ""; },
    render: () => {
      const list = entries();
      const note = tr(
        "Equipo y cartas que no caen en los stages. Se compran con Puntos Kafra en el Colección del comerciante de armas de la plaza (equipo común de tier 1); la Baphomet Card [Premio] viene del desafío de Ms008. Cada pieza muestra los jobs que pueden llevarla.",
        "Gear and cards that don't drop in stages. Bought with Kafra Points in the weapon merchant's Collection shop in the plaza (common tier 1 gear); the Baphomet Card [Prize] comes from the Ms008 challenge. Each piece lists the jobs that can wear it.",
        "不會從關卡掉落的裝備與卡片。在廣場的武器商人處用卡普拉點數於「收藏商店」購買（第 1 階普通品質裝備）；巴風特卡片 [獎勵] 來自 Ms008 挑戰。每件裝備下方列出可使用的職業。",
        "Equipamento e cartas que não caem nas fases. Compram-se com Pontos Kafra na Coleção do comerciante de armas da praça (equipamento comum do tier 1); a Baphomet Card [Prêmio] vem do desafio de Ms008. Cada peça mostra as classes que podem usá-la.",
        "ステージでドロップしない装備とカード。広場の武器商人のコレクションでカプラポイントで購入します（Tier 1のコモン装備）。バフォメットカード［報酬］はMs008チャレンジの報酬です。各装備を使える職業を表示します。",
      );
      return `${adapters.banner(
        tr("Colección", "Collection", "收藏商店專屬", "Coleção", "コレクション"),
        tr("Equipo que no cae en los stages", "Gear that doesn't drop in stages", "不會從關卡掉落的裝備", "Equipamento que não cai nas fases", "ステージでドロップしない装備"),
        tr("Botín", "Loot", "戰利品", "Saque", "戦利品"),
      )}${adapters.paragraph(note)}${groups(list).map((group) => adapters.box(
        `${escapeHTML(group.title)} <span class="wk-count">${group.items.length}</span>`,
        `<div class="wk-gears">${group.items.map(card).join("")}</div>`,
      )).join("")}${cardGroups().map((group) => adapters.box(
        `${escapeHTML(tr("Cartas", "Cards", "卡片", "Cartas", "カード"))} · ${escapeHTML(group.title)} <span class="wk-count">${group.items.length}</span>`,
        `<div class="wk-gears">${group.items.map(cardHtml).join("")}</div>`,
      )).join("")}`;
    },
  };
}

/** Wiki section for the seasonal Lantern Festival stage. The wiki's stage list
 * skips it, so its bosses (Bacsojin, the Snake Lord…), their traits, attacks and
 * the capsule balls and cards they give were documented nowhere in the Librarian. */
export function createStandaloneFestivalWikiSection(adapters) {
  const tr = adapters.translate;
  const stage = () => adapters.stage();
  const bosses = () => {
    const current = stage();
    return current ? [...(current.minis ?? []), current.mvp].filter((boss) => boss?.id) : [];
  };
  const cardsLine = (ball) => {
    const ids = adapters.cardsOfBall(ball);
    if (!ids.length) return "";
    const withBonus = ids.length === 1;
    return ids.map((id) => `<li>${adapters.image(adapters.cardImage(id))} ${escapeHTML(adapters.cardName(id))}`
      + `${withBonus ? ` <span class="wk-star">${escapeHTML(adapters.cardBonusText(id))}</span>` : ""}</li>`).join("");
  };
  const bossHtml = (boss, note = "") => {
    const ball = adapters.ballOf(boss.id);
    const skills = adapters.skillNames(boss.id);
    const traits = adapters.traits(boss.id);
    const reward = ball === undefined ? "" : `<ul><li>${adapters.image(adapters.ballIcon(ball))} <b>${escapeHTML(adapters.ballName(ball))}</b></li>${cardsLine(ball)}</ul>`;
    return `<div class="wk-gear"><div><b>👑 ${escapeHTML(adapters.monsterName(boss.id))}</b>`
      + `${traits ? `<small>${escapeHTML(traits)}</small>` : ""}`
      + `${skills.length ? `<small>${escapeHTML(tr("Ataques", "Attacks", "技能", "Ataques", "攻撃"))}: ${escapeHTML(skills.join(" · "))}</small>` : ""}`
      + `${note ? `<small>${escapeHTML(note)}</small>` : ""}${reward}</div></div>`;
  };
  const secretNote = tr(
    "Aparece al quemar incienso (en grupo siempre aparece, sin gastar incienso). La primera vez que lo derrotas desbloqueas el tinte Shadow, y tiene un 1% de base de soltar su huevo de pet.",
    "Appears when incense is burned (in a party it always appears, without using incense). Defeating it once unlocks the Shadow dye, and it has a 1% base chance to drop its pet egg.",
    "點香後出現（組隊時一定出現，不會消耗香）。擊敗一次即可解鎖 Shadow 染色，並有 1% 基礎機率掉落寵物蛋。",
    "Aparece ao queimar incenso (em grupo sempre aparece, sem gastar incenso). Derrotá-lo uma vez desbloqueia a tintura Shadow, e ele tem 1% de chance base de soltar seu ovo de pet.",
    "お香を焚くと出現します（パーティでは必ず出現し、お香は消費しません）。1回倒すとShadow染色が解放され、基本1%の確率でペットの卵をドロップします。",
  );
  return {
    id: "festival",
    name: () => tr("Festival de los Faroles", "Lantern Festival", "燈籠節頭目", "Festival das Lanternas", "灯籠祭り"),
    sub: () => tr("Jefes, sus bolas y cartas", "Bosses, their balls and cards", "頭目、扭蛋與卡片", "Chefes, suas bolas e cartas", "ボス、玉、カード"),
    face: () => { const first = bosses()[0]; const ball = first && adapters.ballOf(first.id); return ball === undefined ? "" : adapters.image(adapters.ballIcon(ball)); },
    render: () => {
      const current = stage();
      const list = bosses();
      const info = current ? `${current.name} · ${current.place} · Lv ${current.levels} · Tier ${current.tier}` : "";
      return `${adapters.banner(
        tr("Festival de los Faroles", "Lantern Festival", "燈籠節頭目", "Festival das Lanternas", "灯籠祭り"),
        info,
        tr("Stage", "Stage", "季節關卡", "Fase", "ステージ"),
      )}${adapters.paragraph(tr(
        "Cada jefe suelta una bola del Festival: de ella salen cosméticos y la carta del jefe, muy rara vez. Las bolas se abren en la máquina de la plaza.",
        "Each boss drops a Festival ball: cosmetics and the boss's card, very rarely, come out of it. Balls are opened at the machine in the plaza.",
        "每個頭目都會掉落一顆節慶扭蛋，扭蛋中會開出造型，並以極低機率開出該頭目的卡片。扭蛋在廣場的機器開啟。",
        "Cada chefe solta uma bola do Festival: dela saem cosméticos e a carta do chefe, muito raramente. As bolas se abrem na máquina da praça.",
        "各ボスはフェスティバルの玉をドロップします。玉からはコスチュームと、ごくまれにそのボスのカードが出ます。玉は広場のマシンで開けます。",
      ))}${adapters.box(
        `${escapeHTML(tr("Jefes", "Bosses", "頭目", "Chefes", "ボス"))} <span class="wk-count">${list.length}</span>`,
        `<div class="wk-gears">${list.map(bossHtml).join("")}</div>`,
      )}${adapters.box(
        escapeHTML(tr("Jefe secreto", "Secret boss", "秘密頭目", "Chefe secreto", "シークレットボス")),
        `<div class="wk-gears">${bossHtml({ id: FESTIVAL_SECRET_BOSS_ID }, secretNote)}</div>`,
      )}`;
    },
  };
}
