// The South Gate NPC of the gender-swap universe. It changes the saved gender
// of one chosen character, so the change also travels home with the save.
const opposite = { m: "f", f: "m" };
// Bards and dancers are separate jobs with their own weapons for each gender.
const performers = new Set(["bard", "clown", "gypsy"]);

export function canChangeGender({ job, promotion, look }) {
  return look?.gender in opposite && !performers.has(job) && !performers.has(promotion);
}

export function changedLook(look, styles) {
  const gender = opposite[look.gender], available = styles(gender);
  // Some hairstyles exist for one gender only. Pick a fixed stand-in for each.
  const hair = available.includes(look.hair) ? look.hair : available[look.hair % available.length];
  return { ...look, gender, hair };
}

// Read the character again: the save may have changed while the dialog was open.
export function changeGender(id, { load, save, styles }) {
  const character = load(id);
  if (!character || !canChangeGender(character)) return false;
  const look = changedLook(character.look, styles);
  save({ ...character, look });
  const saved = load(id)?.look;
  return saved?.gender === look.gender && saved.hair === look.hair;
}

export function openGenderNpc(game) {
  const { characters, styles, translate: t, dialog, jobName, preview, changed } = game;
  const name = t("Maestro del cambio de género", "Gender Changer", "轉性師", "Mestre da mudança de gênero", "性転換師");
  const close = t("Cerrar", "Close", "關閉", "Fechar", "閉じる");
  const label = gender => gender === "m" ? t("Hombre", "Male", "男", "Masculino", "男") : t("Mujer", "Female", "女", "Feminino", "女");
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const show = (text, nodes, options) => {
    dialog(name, "", options);
    document.getElementById("npc-text").replaceChildren(element("p", "", text), ...nodes);
  };
  const picture = (character, look) => {
    const canvas = element("canvas");
    canvas.width = 90; canvas.height = 105;
    return { canvas, draw: () => void preview(canvas, character, look) };
  };

  function list() {
    const grid = element("div", "gender-npc-list"), pictures = [];
    for (const character of characters().sort((a, b) => a.slot - b.slot)) {
      const item = element("button", "ro-btn gender-npc-character"), image = picture(character, character.look);
      item.type = "button";
      item.disabled = !canChangeGender(character);
      item.append(image.canvas, element("strong", "", character.name), element("small", "", `${jobName(character)} · ${label(character.look.gender)}`));
      if (item.disabled) item.append(element("small", "", t("No puede cambiar", "Cannot change", "無法轉性", "Não pode mudar", "変更できません")));
      item.onclick = () => confirm(character);
      grid.append(item);
      pictures.push(image);
    }
    show(t("¿A quién quieres cambiar de género? Los bardos y las bailarinas no pueden cambiar.",
      "Who should change gender? Bards and dancers cannot change.", "想讓哪一位角色轉性？詩人與舞孃無法轉性。",
      "Quem vai mudar de gênero? Bardos e odaliscas não podem mudar.", "どのキャラクターの性別を変えますか？バードとダンサーは変えられません。"),
    [grid], [{ label: close }]);
    pictures.forEach(image => image.draw());
  }

  function confirm(character) {
    const look = changedLook(character.look, styles);
    const before = picture(character, character.look), after = picture(character, look);
    const compare = element("div", "gender-npc-compare");
    for (const [image, gender] of [[before, character.look.gender], [after, look.gender]]) {
      const side = element("div");
      side.append(image.canvas, element("strong", "", label(gender)));
      compare.append(side);
    }
    compare.children[1].before(element("span", "", "→"));
    const notes = [element("p", "", t("El nivel, el equipo y las habilidades no cambian. Este cambio se guarda y también viaja contigo a otros universos. Puedes volver a cambiarlo aquí.",
      "Level, gear and skills stay the same. The change is saved and also travels with you to other universes. You can change it back here.",
      "等級、裝備與技能都不變。轉性會寫入存檔，攜帶存檔回其他宇宙後也會維持。之後可以再來這裡轉回來。",
      "Nível, equipamentos e habilidades não mudam. A mudança fica salva e acompanha você a outros universos. Você pode desfazê-la aqui.",
      "レベル、装備、スキルは変わりません。変更は保存され、別の世界に移動しても維持されます。ここで元に戻せます。"))];
    if (look.hair !== character.look.hair) notes.push(element("p", "", t("Ese peinado no existe para el otro género, así que será distinto. No se recupera solo al volver a cambiar; puedes elegir otro con el estilista.",
      "This hairstyle does not exist for the other gender, so it will be replaced. Changing back does not restore it, but the stylist can.",
      "這個髮型沒有另一個性別的版本，會換成別的髮型。轉回來時不會自動復原，可以找造型師重新選擇。",
      "Este penteado não existe para o outro gênero e será trocado. Desfazer a mudança não o recupera, mas você pode escolhê-lo no estilista.",
      "この髪型は別の性別にはないため変わります。元の性別に戻しても復元されませんが、スタイリストで選び直せます。")));
    show(t("¿Cambiar el género de {name}?", "Change the gender of {name}?", "要讓「{name}」轉性嗎？", "Mudar o gênero de {name}?", "「{name}」の性別を変えますか？")
      .replace("{name}", () => character.name), [compare, ...notes], [
      { label: t("Volver", "Back", "返回", "Voltar", "戻る"), run: list },
      { label: t("Cambiar", "Change", "確定轉性", "Mudar", "変更する"), primary: true, run: () => finish(character) },
    ]);
    before.draw(); after.draw();
  }

  function finish(character) {
    const done = changeGender(character.id, game);
    if (done) changed(character.id);
    show(done ? t("¡Listo! {name} ha cambiado de género.", "Done! {name} has changed gender.", "完成！「{name}」已經轉性。", "Pronto! {name} mudou de gênero.", "完了！「{name}」の性別が変わりました。").replace("{name}", () => character.name)
      : t("No se pudo guardar el cambio. Inténtalo de nuevo.", "The change could not be saved. Please try again.", "無法儲存變更，請再試一次。", "Não foi possível salvar a mudança. Tente de novo.", "変更を保存できませんでした。もう一度お試しください。"),
    [], [{ label: t("Elegir otro", "Choose another", "再選一位", "Escolher outro", "別のキャラクター"), run: list }, { label: close, primary: true }]);
  }

  list();
}
