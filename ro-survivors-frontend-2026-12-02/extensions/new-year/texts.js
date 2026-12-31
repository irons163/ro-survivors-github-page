// Stage, NPC, boss skill and gacha texts, keyed by the game's Spanish source strings.
const TEXTS = {
  "Festival de Año Nuevo": { en: "New Year Festival", "zh-TW": "天津跨年祭", "pt-BR": "Festival de Ano-Novo", ja: "アマツ年越し祭" },
  "Amatsu": { en: "Amatsu", "zh-TW": "天津町", "pt-BR": "Amatsu", ja: "アマツ" },
  "Campos de Amatsu": { en: "Amatsu Field", "zh-TW": "天津町原野", "pt-BR": "Campos de Amatsu", ja: "アマツフィールド" },
  "Doncella del santuario": { en: "Shrine Maiden", "zh-TW": "神社巫女", "pt-BR": "Donzela do Santuário", ja: "神社の巫女" },
  "Hablar con la doncella del santuario": { en: "Talk to the Shrine Maiden", "zh-TW": "與神社巫女交談", "pt-BR": "Falar com a Donzela do Santuário", ja: "神社の巫女と話す" },
  // Countdown.
  "Falta un minuto para el Año Nuevo": { en: "One minute to the New Year", "zh-TW": "距離新年還有一分鐘", "pt-BR": "Falta um minuto para o Ano-Novo", ja: "新年まであと1分" },
  "¡{n}!": { en: "{n}!", "zh-TW": "{n}！", "pt-BR": "{n}!", ja: "{n}！" },
  "¡Feliz Año Nuevo! Recuperas HP y te mueves más rápido": { en: "Happy New Year! You recover HP and move faster", "zh-TW": "新年快樂！恢復 HP，移動速度提升",
    "pt-BR": "Feliz Ano-Novo! Você recupera HP e se move mais rápido", ja: "あけましておめでとう！HPが回復し、移動速度が上がります" },
  "El primer amanecer del año": { en: "The first sunrise of the year", "zh-TW": "新年的第一道曙光", "pt-BR": "O primeiro nascer do sol do ano", ja: "初日の出" },
  // Boss skills and HP phases.
  "Danza de abanicos": { en: "Fan Dance", "zh-TW": "扇之舞", "pt-BR": "Dança dos Leques", ja: "扇の舞" },
  "Pétalos afilados": { en: "Razor Petals", "zh-TW": "櫻花刃", "pt-BR": "Pétalas Afiadas", ja: "花びらの刃" },
  "Hilos malditos": { en: "Cursed Strings", "zh-TW": "詛咒絲線", "pt-BR": "Fios Amaldiçoados", ja: "呪いの糸" },
  "Paso fantasma": { en: "Ghost Step", "zh-TW": "幽魂步", "pt-BR": "Passo Fantasma", ja: "幽霊歩き" },
  "Último baile": { en: "Last Dance", "zh-TW": "最後之舞", "pt-BR": "Última Dança", ja: "最後の舞" },
  "Lluvia de shuriken": { en: "Shuriken Rain", "zh-TW": "手裏劍雨", "pt-BR": "Chuva de Shuriken", ja: "手裏剣の雨" },
  "Red de alambre": { en: "Wire Net", "zh-TW": "鋼絲網", "pt-BR": "Rede de Arame", ja: "鋼糸の網" },
  "Paso de sombra": { en: "Shadow Step", "zh-TW": "影步", "pt-BR": "Passo Sombrio", ja: "影渡り" },
  "Corte veloz": { en: "Swift Slash", "zh-TW": "疾風斬", "pt-BR": "Corte Veloz", ja: "疾風斬り" },
  "Cruz de acero": { en: "Steel Cross", "zh-TW": "鋼之十字", "pt-BR": "Cruz de Aço", ja: "鋼の十字" },
  "Vendaval del abanico": { en: "Fan Gale", "zh-TW": "羽扇狂風", "pt-BR": "Vendaval do Leque", ja: "羽団扇の烈風" },
  "Salto del tengu": { en: "Tengu Leap", "zh-TW": "天狗跳", "pt-BR": "Salto do Tengu", ja: "天狗跳び" },
  "Torbellino de hojas": { en: "Leaf Whirlwind", "zh-TW": "落葉旋風", "pt-BR": "Redemoinho de Folhas", ja: "木の葉つむじ" },
  "Lluvia de plumas": { en: "Feather Rain", "zh-TW": "羽毛雨", "pt-BR": "Chuva de Penas", ja: "羽根の雨" },
  "Ojo del tifón": { en: "Eye of the Typhoon", "zh-TW": "颱風眼", "pt-BR": "Olho do Tufão", ja: "台風の目" },
  Cohetes: { en: "Rockets", "zh-TW": "沖天炮", "pt-BR": "Rojões", ja: "ロケット花火" },
  "Ristra de petardos": { en: "Firecracker String", "zh-TW": "連環鞭炮", "pt-BR": "Bateria de Bombinhas", ja: "爆竹の連なり" },
  "Sobres rojos": { en: "Red Envelopes", "zh-TW": "發紅包", "pt-BR": "Envelopes Vermelhos", ja: "お年玉" },
  "Rueda de fuego": { en: "Fire Wheel", "zh-TW": "火輪煙火", "pt-BR": "Roda de Fogo", ja: "回転花火" },
  "Gran traca": { en: "Grand Finale", "zh-TW": "煙火大會", "pt-BR": "Grande Queima de Fogos", ja: "花火大会" },
  "Tajo relámpago": { en: "Lightning Draw", "zh-TW": "居合斬", "pt-BR": "Saque Relâmpago", ja: "居合斬り" },
  "Carga del guerrero": { en: "Warrior's Charge", "zh-TW": "武者突擊", "pt-BR": "Investida do Guerreiro", ja: "武者の突進" },
  "Talismanes malditos": { en: "Cursed Talismans", "zh-TW": "咒符", "pt-BR": "Talismãs Amaldiçoados", ja: "呪符" },
  "Círculo de espadas": { en: "Circle of Swords", "zh-TW": "劍之圓陣", "pt-BR": "Círculo de Espadas", ja: "剣の円陣" },
  Fusileros: { en: "Firelocks", "zh-TW": "火槍隊出擊", "pt-BR": "Fuzileiros", ja: "鉄砲隊" },
  "Campanadas de medianoche": { en: "Midnight Bells", "zh-TW": "除夕鐘聲", "pt-BR": "Badaladas da Meia-Noite", ja: "除夜の鐘" },
  "Filo del nuevo año": { en: "Blade of the New Year", "zh-TW": "新年之刃", "pt-BR": "Lâmina do Ano-Novo", ja: "新年の刃" },
  // Gacha and the shrine maiden's panel.
  "Bolsa de la suerte": { en: "Spring Lucky Bag", "zh-TW": "迎春福袋", "pt-BR": "Sacola da Sorte", ja: "迎春福袋" },
  "Cápsula de Año Nuevo": { en: "New Year Capsule", "zh-TW": "元旦轉蛋", "pt-BR": "Cápsula de Ano-Novo", ja: "元旦カプセル" },
  "Temporada de Año Nuevo · Amatsu": { en: "New Year season · Amatsu", "zh-TW": "跨年季 · 天津町", "pt-BR": "Temporada de Ano-Novo · Amatsu", ja: "年越しシーズン · アマツ" },
  "Cada premio da un cosmético de su colección. Un cosmético repetido da un fragmento, que se guarda en tu cuenta.": {
    en: "Each prize gives a cosmetic from its collection. A duplicate gives a fragment, kept in your account.",
    "zh-TW": "每個獎品會開出所屬收藏中的一件造型。抽到重複的造型會變成碎片，保留在帳號中。",
    "pt-BR": "Cada prêmio dá um cosmético da sua coleção. Um cosmético repetido dá um fragmento, que fica guardado na sua conta.",
    ja: "開けると、そのコレクションのコスチュームが1つ出ます。重複したコスチュームはかけらになり、アカウントに残ります。" },
  "Sale en: {ball}. Ábrela con la doncella del santuario de la plaza.": {
    en: "Comes from the {ball}: open it with the Shrine Maiden in the plaza.", "zh-TW": "從{ball}開出：到廣場找神社巫女打開。",
    "pt-BR": "Vem de: {ball}. Abra com a Donzela do Santuário na praça.", ja: "{ball}から出ます。広場の神社の巫女で開けられます。" },
  "Sale al repetir un cosmético en la gacha de la doncella del santuario.": {
    en: "Comes from a duplicate cosmetic opened with the Shrine Maiden.", "zh-TW": "在神社巫女那裡抽到重複造型時獲得。",
    "pt-BR": "Vem de um cosmético repetido na gacha da Donzela do Santuário.", ja: "神社の巫女のガチャでコスチュームが重複すると手に入ります。" },
};

// zh-TW names from the client's navigation table (navi_mob_tw.lub); the New Year Doll's comes from
// its pet egg (item 9038). The Kapha already has its name in the game.
const NAMES = {
  "zh-TW": {
    Karakasa: "傘妖", "Mi Gao": "米糕", "Poison Toad": "牛蛙", Blazer: "火焰妖", "Firelock Soldier": "武士火槍兵", "Miyabi Doll": "米雅畢",
    Shinobi: "火忍西怒畢", Tengu: "天狗", "New Year Doll": "新年娃娃", "Samurai Specter": "元靈武士",
  },
  ja: {
    Karakasa: "唐傘", "Mi Gao": "ミーガオ", "Poison Toad": "毒ガエル", Blazer: "ブレイザー", "Firelock Soldier": "鉄砲足軽", "Miyabi Doll": "雅人形",
    Shinobi: "忍者", Tengu: "天狗", "New Year Doll": "新年人形", "Samurai Specter": "怨霊武士",
  },
};

// Grouped by language, as the extension registry expects.
export const NEW_YEAR_TRANSLATIONS = Object.freeze(Object.fromEntries(["en", "zh-TW", "pt-BR", "ja"].map(lang => [lang, Object.freeze({
  ...Object.fromEntries(Object.entries(TEXTS).map(([source, byLang]) => [source, byLang[lang]])), ...NAMES[lang],
})])));

// Item names (manifest English → other languages); zh-TW from the client's item table.
export const NEW_YEAR_ITEM_NAMES = Object.freeze({
  "Louyang New Year Hat": { "zh-TW": "洛陽的新年帽子", "pt-BR": "Chapéu de Ano-Novo de Louyang", ja: "洛陽の新年帽" },
  "Pinwheel Hat": { "zh-TW": "風車帽子", "pt-BR": "Chapéu de Cata-vento", ja: "風車の帽子" },
  "Rice Ball Hat": { "zh-TW": "御飯糰帽子", "pt-BR": "Chapéu de Onigiri", ja: "おにぎり帽" },
  "Hometown Cherry Blossom": { "zh-TW": "憂鄉之櫻", "pt-BR": "Cerejeira da Terra Natal", ja: "故郷の桜" },
  "Cherry Blossom Crown": { "zh-TW": "櫻花冠", "pt-BR": "Coroa de Cerejeira", ja: "桜の花冠" },
  "Cherry Blossom Hairpin": { "zh-TW": "櫻花髮簪", "pt-BR": "Grampo de Cerejeira", ja: "桜のかんざし" },
  "Red Pinwheel Hairpin": { "zh-TW": "紅色風車髮簪", "pt-BR": "Grampo de Cata-vento Vermelho", ja: "赤い風車のかんざし" },
  "Cherry Blossom Hat": { "zh-TW": "櫻花帽", "pt-BR": "Chapéu de Cerejeira", ja: "桜の帽子" },
  "Folding Fan in Mouth": { "zh-TW": "扇子", "pt-BR": "Leque na Boca", ja: "くわえた扇子" },
  "Lifelike Fireworks Hat": { "zh-TW": "栩栩如生煙火牛仔帽", "pt-BR": "Chapéu de Fogos de Artifício", ja: "花火のテンガロンハット" },
  "Flashy Romantic Hairpin": { "zh-TW": "浮華浪漫髮簪", "pt-BR": "Grampo Romântico Extravagante", ja: "華やかなかんざし" },
  "Fox Mask": { "zh-TW": "狐狸面具", "pt-BR": "Máscara de Raposa", ja: "キツネのお面" },
  "Crow Tengu Mask": { "zh-TW": "烏鴉天狗面具", "pt-BR": "Máscara de Tengu Corvo", ja: "烏天狗の面" },
  "Wishing Cherry Blossom": { "zh-TW": "許願櫻", "pt-BR": "Cerejeira dos Desejos", ja: "祈願の桜" },
  "Samurai Mask": { "zh-TW": "日本武士面具", "pt-BR": "Máscara de Samurai", ja: "武者の面頬" },
  "Tengu Scroll": { "zh-TW": "天狗卷軸", "pt-BR": "Pergaminho do Tengu", ja: "天狗の巻物" },
  "Spring Lucky Bag": { "zh-TW": "迎春福袋", "pt-BR": "Sacola da Sorte", ja: "迎春福袋" },
  "New Year Capsule": { "zh-TW": "元旦轉蛋", "pt-BR": "Cápsula de Ano-Novo", ja: "元旦カプセル" },
  "Large Cherry Blossom Branch": { "zh-TW": "大型櫻花樹枝", "pt-BR": "Ramo Grande de Cerejeira", ja: "大きな桜の枝" },
  "Miyabi Doll Egg": { "zh-TW": "米雅畢寵物蛋", "pt-BR": "Ovo de Miyabi Doll", ja: "雅人形の卵" },
  "Shinobi Egg": { "zh-TW": "火忍西怒畢寵物蛋", "pt-BR": "Ovo de Shinobi", ja: "忍者の卵" },
  "New Year Doll Egg": { "zh-TW": "新年娃娃寵物蛋", "pt-BR": "Ovo de New Year Doll", ja: "新年人形の卵" },
  "Samurai Specter Egg": { "zh-TW": "元靈武士寵物蛋", "pt-BR": "Ovo de Samurai Specter", ja: "怨霊武士の卵" },
  "Firecracker": { "zh-TW": "鞭炮", "pt-BR": "Bombinha", ja: "爆竹" },
});

// The Wiki's paragraphs: [zh-TW, en, pt-BR, es, ja].
export const NEW_YEAR_WIKI = Object.freeze({
  // The shrine maiden's entry in the south gate list.
  npc: [
    "在城門正下方偏左，節慶主持人的對面。開迎春福袋與元旦轉蛋，或前往天津町參加跨年祭。",
    "Just left of the gate path, across from the host. Open lucky bags and capsules or visit Amatsu.",
    "À esquerda do caminho do portão, em frente à anfitriã. Abra sacolas da sorte e cápsulas ou visite Amatsu.",
    "A la izquierda del camino de la puerta, frente a la anfitriona. Abre bolsas de la suerte y cápsulas o visita Amatsu.",
    "門の道の左側、案内人の向かいです。福袋やカプセルを開けたり、アマツに行ったりできます。",
  ],
  // The stage's note in the expedition list.
  stage: [
    "向神社巫女出發，沒有門檻，但魔物是 Lv 95–99，強度高於冰之洞窟。從除夕傍晚打到元旦日出：14:00 跨年，倒數結束時恢復 30% HP，並提高移動速度 12%，持續 60 秒。元靈武士在跨年的同時登場。",
    "Depart with the Shrine Maiden. No requirement, but the monsters are Lv 95–99 and stronger than the Ice Dungeon's. The run goes from New Year's Eve at dusk to the first sunrise. Midnight strikes at 14:00: it restores 30% HP and gives 12% movement speed for 60 seconds, and the Samurai Specter appears.",
    "Parta com a Donzela do Santuário. Não há requisito, mas os monstros são Nv. 95–99 e mais fortes que os da Caverna de Gelo. A partida vai do entardecer de 31 de dezembro ao primeiro nascer do sol. A meia-noite chega aos 14:00: recupera 30% do HP, dá 12% de velocidade de movimento por 60 segundos, e o Samurai Specter aparece.",
    "Sal con la Doncella del santuario. No hay requisito, pero los monstruos son Nv. 95–99 y más fuertes que los de la Cueva de Hielo. La partida va del atardecer de Nochevieja al primer amanecer. La medianoche llega a los 14:00: recupera un 30% de HP y da un 12% de velocidad de movimiento durante 60 segundos, y aparece el Samurai Specter.",
    "神社の巫女から出発します。入場条件はありませんが、モンスターは Lv 95–99 で、アイスダンジョンより強力です。大晦日の夕方から初日の出まで戦います。14:00 に年が明け、HP が30%回復し、60秒間移動速度が12%上がります。同時に怨霊武士が現れます。",
  ],
  // The festivals chapter.
  festival: [
    "找神社巫女開福袋與元旦轉蛋。火槍兵會在遠處射擊，優先靠近擊倒。",
    "Open lucky bags and capsules with the Shrine Maiden. Firelock Soldiers shoot from afar, so close in on them.",
    "Abra sacolas da sorte e cápsulas com a Donzela do Santuário. Os Firelock Soldiers atiram de longe: aproxime-se deles.",
    "Abre bolsas de la suerte y cápsulas con la Doncella del santuario. Los Firelock Soldiers disparan de lejos: acércate a ellos.",
    "神社の巫女のところで福袋や元旦カプセルを開けられます。鉄砲足軽は遠くから撃ってくるので、近づいて倒しましょう。",
  ],
});
