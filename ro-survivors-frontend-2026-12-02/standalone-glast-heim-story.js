const ADVANCEMENTS = Object.freeze({
  knight: { id: "lord_knight", en: "Lord Knight", zh: "騎士領主" },
  crusader: { id: "paladin", en: "Paladin", zh: "聖殿十字軍" },
  wizard: { id: "high_wizard", en: "High Wizard", zh: "超魔導師" },
  sage: { id: "professor", en: "Professor", zh: "智者" },
  hunter: { id: "sniper", en: "Sniper", zh: "神射手" },
  bard: { id: "clown", en: "Clown", zh: "搞笑藝人" },
  priest: { id: "high_priest", en: "High Priest", zh: "神官" },
  monk: { id: "champion", en: "Champion", zh: "武術宗師" },
  assassin: { id: "assassin_cross", en: "Assassin Cross", zh: "十字刺客" },
  rogue: { id: "stalker", en: "Stalker", zh: "神行太保" },
  blacksmith: { id: "whitesmith", en: "Mastersmith", zh: "神工匠" },
  alchemist: { id: "creator", en: "Biochemist", zh: "創造者" },
});
const gypsy = { id: "gypsy", en: "Gypsy", zh: "冷豔舞姬" };

export function glastAdvancement(character) {
  if (character.dev || !Object.hasOwn(ADVANCEMENTS, character.job)) return null;
  return character.job === "bard" && character.look?.gender === "f" ? gypsy : ADVANCEMENTS[character.job];
}

export function hasGlastAdvancement(character) {
  return !!character.advancedJob && character.advancedJob === glastAdvancement(character)?.id;
}

export function glastStoryCleared(character) {
  return !!character.glastRescued && (!glastAdvancement(character) || hasGlastAdvancement(character));
}

const GLAST_PRINCESS_SPRITE = "npc_princess_traveler";
export const GLAST_STORY_SPRITES = ["orc_lady", GLAST_PRINCESS_SPRITE, "npc_princess", "khalitzburg"];
export const GLAST_EPILOGUE_MAP = "prt_throne";

export function createGlastHeimStory(Base, { text, cell, actor, flag, flask, sound, enterThrone, pick, glow }) {
  return class GlastHeimStory extends Base {
    phase = "arrival";
    actors = [];
    rescued = false;
    advanceTo = null;
    disposed = false;

    constructor(game, { resumed, character, assets }) {
      super(game);
      this.character = character;
      // All staging positions sit on the south approach to the graveyard.
      this.entry = cell(150, 244);
      this.prison = cell(146, 219);
      this.exit = cell(149, 239);
      this.speakers = {
        lain: { name: "Lain", color: "#e68baa", actor: () => this.lain },
        haru: { name: "Haru", color: "#84baf4", actor: () => this.haru },
        selene: { name: "Selene", color: "#be9ce8", actor: () => this.selene },
        princess: { name: text("Princess", "公主"), color: "#e68baa", sprite: GLAST_PRINCESS_SPRITE },
        darkLord: { name: text("Dark Lord", "黑暗之王"), color: "#ec8a83", sprite: "dark_lord" },
      };
      this.sheets = assets;
      if (resumed) {
        this.phase = "battle";
        return;
      }
      this.runScene(this.opening(), () => this.resumeBattle());
    }

    runScene(scene, recover) {
      scene.catch(error => {
        if (this.disposed) return;
        console.error("Glast Heim scene failed", error);
        this.fadeEl.classList.remove("on");
        recover();
      });
    }

    destroy() {
      this.disposed = true;
      for (const view of this.props ?? []) view.destroy();
      super.destroy();
    }

    addActor(name, job, at) {
      const [x, y] = this.walkable(at.x, at.y);
      const member = actor(this.sheets[name], x, y, job);
      this.g.entityLayer.addChild(member.p.view);
      this.actors.push(member);
      return member;
    }

    addPrisoners() {
      this.girl = this.npc("orc_lady", this.prison.x - 24, this.prison.y, this.prison.x, this.prison.y + 36, 0.78);
      this.princess = this.npc(GLAST_PRINCESS_SPRITE, this.prison.x + 24, this.prison.y, this.prison.x, this.prison.y + 36);
      this.actors.push(this.girl, this.princess);
    }

    addProp(view, at) {
      view.position.set(at.x, at.y);
      view.zIndex = at.y;
      (this.props ??= []).push(view);
      this.g.entityLayer.addChild(view);
      return view;
    }

    placePlayer(at, face) {
      const player = this.g.player;
      [player.x, player.y] = this.walkable(at.x, at.y);
      player.facingX = face.x - player.x;
      player.facingY = face.y - player.y;
      this.g.movePath = null;
    }

    view(at, wide = false) {
      const offset = wide ? 10 : 6.4;
      return { eye: { x: at.x + offset * 32, y: at.y + offset * 32 }, at, h: wide ? 8 : 4.8, fov: 44 };
    }

    async opening() {
      this.begin();
      await this.blackout(1, 0);
      this.placePlayer(this.entry, this.prison);
      this.lain = this.addActor("lain", "gunslinger", cell(144, 225));
      this.haru = this.addActor("haru", "gunslinger", cell(150, 227));
      this.lain.face(this.prison.x, this.prison.y);
      this.haru.face(this.prison.x, this.prison.y);
      this.addPrisoners();
      const world = this.g.world3d;
      const { x, y } = this.prison;
      this.wagon = world.addSceneryModels(this.sheets.wagon, [0, 1], x, y);
      this.wagonDoor = world.addSceneryModels(this.sheets.wagon, [2], x, y, 12.5, 7);
      this.wagonFloor = 5.4 * world.hScale;
      const distant = this.view(cell(148, 232), true);
      const close = this.view({ x: this.prison.x + 14, y: this.prison.y - 12 }, true);
      this.cut(distant);
      await this.blackout(0, 0.6);
      await this.pan(distant, close, 1.25);
      await this.passWater();
      this.princess.face(this.princess.x + 32, this.princess.y + 60);
      await this.say("lain", text(
        "Your Highness! An orc who escaped in the forest said you and his sister were in the first wagon.",
        "公主殿下！森林裡逃出來的獸人說，您和他妹妹都在第一輛囚車上。",
      ));
      await this.say("princess", text(
        "Quiet. Her ankle is bleeding. Can you help me get her out?",
        "小聲點。她的腳踝還在流血，你們能幫我把她帶出去嗎？",
      ));
      this.hush();
      sound("bell_toll");
      const shadow = this.npc("khalitzburg", this.girl.x, this.girl.y + 5, this.lain.x, this.lain.y);
      shadow.sprite.tint = 0x798abc;
      shadow.view.alpha = 0.6;
      shadow.view.groundLift = this.wagonFloor;
      this.actors.push(shadow);
      await this.walk(shadow, shadow.x - 42, shadow.y - 45, 100);
      await this.fadeOut([shadow.view], 0.7);
      this.portal(this.girl.x, this.girl.y, [0.45, 0.7, 1], 0.8);
      this.cut(this.view({ x: this.lain.x, y: this.lain.y }));
      await this.say("lain", text(
        "It's the same cold as aboard the ship. Cover us while we open the wagon. We have to get them out before the bell rings again.",
        "跟沉船裡一樣。快，掩護我們開門，得在下一聲鐘響前把公主她們救出來。",
      ));
      this.hush();
      this.quest(text("Reach the wagon and cover Haru and Lain", "靠近囚車，掩護 Haru 和 Lain 救出公主"), this.prison);
      await this.backToPlayer(0.6);
      this.resumeBattle();
    }

    async passWater() {
      this.girl.face(this.princess.x, this.princess.y);
      this.princess.face(this.girl.x, this.girl.y);
      const water = this.addProp(flask(), { x: this.princess.x, y: this.princess.y + 10 });
      water.groundLift = this.wagonFloor + 33;
      const start = this.clock;
      this.loop("pass water", 0, () => {
        const progress = Math.min(1, (this.clock - start) / 0.65);
        water.x = this.princess.x + (this.girl.x - this.princess.x) * progress;
      });
      await this.wait(0.65);
      this.loops.delete("pass water");
      water.visible = false;
    }

    resumeBattle() {
      this.phase = "battle";
      this.end();
    }

    step(dt, cutscene) {
      for (const member of this.actors) member.update(dt);
      if (this.wagon && this.phase !== "ending" && this.phase !== "done") {
        for (const prisoner of [this.girl, this.princess]) {
          const distance = Math.abs(prisoner.y - this.prison.y);
          prisoner.view.groundLift = this.wagonFloor * Math.max(0, Math.min(1, (62 - distance) / 26));
        }
      }
      if (cutscene || this.phase !== "battle" || !this.target || this.g.player.dead) return;
      const { x, y } = this.g.player;
      if (Math.hypot(x - this.prison.x, y - this.prison.y) > 100) return;
      this.target = null;
      this.openWagonDoor();
      sound("bell_ding");
      this.quest(text("Hold off the graveyard guard", "擋住墓地守軍，讓俘虜先走"));
      void this.walk(this.haru, this.exit.x + 30, this.exit.y + 50, 170);
      void this.walk(this.lain, this.exit.x - 35, this.exit.y + 50, 170);
      void this.leaveWagon(this.girl, -12, 145);
      void this.leaveWagon(this.princess, 16, 125);
    }

    openWagonDoor() {
      if (!this.wagonDoor) return;
      const start = this.clock;
      this.loop("wagon door", 0, () => {
        const progress = Math.min(1, (this.clock - start) / 0.5);
        this.wagonDoor.rotation.y = Math.PI * 0.57 * (1 - (1 - progress) ** 2);
        if (progress === 1) this.loops.delete("wagon door");
      });
    }

    async leaveWagon(prisoner, offset, speed) {
      await this.walk(prisoner, prisoner.x, this.prison.y + 68, speed);
      if (!this.disposed && this.phase !== "ending" && this.phase !== "done") {
        await this.walk(prisoner, this.exit.x + offset, this.exit.y, speed);
      }
    }

    confront(boss) {
      if (this.phase !== "battle" || this.g.state !== "playing") return;
      this.phase = "confrontation";
      this.runScene(this.confrontation(boss), () => this.resumeBattle());
    }

    async confrontation(boss) {
      // The game has already spawned Dark Lord. Freeze combat without removing loot.
      this.g.state = "cutscene";
      this.begin();
      this.cut(this.view({ x: boss.x, y: boss.y }));
      sound("bell_toll");
      await this.say("darkLord", text(
        "When this city fell, my soldiers waited for Prontera's reinforcements all night. Their dead cannot cross the gate. In borrowed bodies, they can march again.",
        "古城陷落那晚，我的部下等了普隆德拉的援軍一整夜。死者踏不出城門，借活人的身體，我就能再帶他們出征。",
      ));
      await this.say("darkLord", text(
        "I remember everyone who stayed. Does Prontera?",
        "我記得每一個留在這裡的人。普隆德拉還記得嗎？",
      ));
      this.hush();
      this.target = null;
      this.quest(text("Defeat Dark Lord", "擊敗黑暗之王"));
      await this.backToPlayer(0.6);
      this.resumeBattle();
    }

    checkVictory() {
      const game = this.g;
      if (this.phase !== "battle" || game.state !== "playing" ||
          game.player.dead || !game.mvpsKilled.includes("dark_lord")) return false;
      game.collectGlastVictoryLoot();
      // Persist the rolled rewards in the checkpoint before staging the actors.
      // Resuming the ending preserves the rewards without collecting them twice.
      this.checkpoint = game.snapshot();
      this.phase = "ending";
      this.runScene(this.rescue(), () => this.finish());
      return true;
    }

    async rescue() {
      this.begin();
      this.g.fadeMobs();
      this.target = null;
      this.questText("");
      this.openWagonDoor();
      if (!this.girl) this.addPrisoners();
      this.girl.view.groundLift = this.princess.view.groundLift = 0;
      for (const member of [this.haru, this.lain, this.girl, this.princess]) {
        if (member) member.goal = null;
      }
      this.haru ??= this.addActor("haru", "gunslinger", this.exit);
      this.lain ??= this.addActor("lain", "gunslinger", this.exit);
      const grave = cell(150, 229);
      this.portal(grave.x, grave.y, [0.45, 0.7, 1], 0.9);
      this.cut(this.view(grave));
      const guard = this.npc("khalitzburg", grave.x - 45, grave.y + 25, grave.x, grave.y);
      this.actors.push(guard);
      await this.walk(guard, grave.x, grave.y - 10, 95);
      this.addProp(flag(), grave);
      await this.fadeOut([guard.view], 0.8);
      this.cut(this.view(this.exit));
      this.placePlayer(this.exit, this.prison);
      await this.say("haru", text("Where is the princess? She went back for the orc girl. Neither of them is here.", "公主呢？她剛才回去找那個獸人女孩，兩個人都還沒出來。"));
      this.hush();
      const [x, y] = this.walkable(grave.x - 34, grave.y - 40);
      this.girl.x = x;
      this.girl.y = y;
      this.princess.x = x + 28;
      this.princess.y = y;
      this.princess.face(x, y + 65);
      this.girl.face(this.princess.x, y + 40);
      this.cut(this.view({ x, y }));
      this.placePlayer({ x: x + 32, y: y + 72 }, { x, y });
      await this.say("princess", text("She can't put weight on her foot. Take her other arm. We'll walk her out together.", "她的腳不能踩地。麻煩你扶她另一邊，我們一起帶她出去。"));
      this.hush();
      await Promise.all([
        this.walk(this.girl, this.exit.x - 18, this.exit.y, 120),
        this.walk(this.princess, this.exit.x + 18, this.exit.y, 120),
      ]);
      await this.walkPlayerToExit();
      this.cut(this.view(this.exit, true));
      await this.say("haru", text("The princess and the girl are both out. One last count before we close the gate.", "公主跟那個女孩都出來了。再點一次名，就可以關門。"));
      this.hush();
      this.rescued = true;
      await this.epilogue();
      this.finish();
    }

    async walkPlayerToExit() {
      const player = this.g.player;
      const origin = { x: player.x, y: player.y };
      const [x, y] = this.walkable(this.exit.x, this.exit.y + 36);
      const start = this.clock;
      player.facingX = x - origin.x;
      player.facingY = y - origin.y;
      this.loop("escort", 0, () => {
        const progress = Math.min(1, (this.clock - start) / 0.85);
        [player.x, player.y] = this.walkable(origin.x + (x - origin.x) * progress, origin.y + (y - origin.y) * progress);
      });
      await this.wait(0.85);
      this.loops.delete("escort");
    }

    async epilogue() {
      await this.blackout(1, 0.6);
      for (const member of this.actors) (member.p?.view ?? member.view).visible = false;
      for (const prop of this.props ?? []) prop.visible = false;
      await enterThrone(this.g, () => this.disposed);
      if (this.disposed) return;
      const hall = cell(75, 46);
      this.placePlayer(hall, cell(70, 46));
      const princess = cell(72, 46);
      this.npc("npc_princess", princess.x, princess.y, hall.x, hall.y);
      this.speakers.princess.sprite = "npc_princess";
      this.selene = this.addActor("selene", "mage", cell(77, 45));
      this.selene.face(hall.x, hall.y);
      this.cut(this.view(cell(75, 46)));
      await this.blackout(0, 0.65);
      await this.say("princess", text(
        "Thank you for bringing us home. I saw that royal counterseal on the orders they carried. It vanished the night of the wedding. I'll find out who used it to let the wagons through.",
        "謝謝你把我們帶回來。我在囚車上見過押送令上的王室副印。它在婚禮那晚失竊了，我會查清楚是誰用它替押送隊放行。",
      ));
      const next = glastAdvancement(this.character);
      if (next && !hasGlastAdvancement(this.character)) {
        await this.say("selene", text(
          "Haru said the gate was about to close when you turned back. You brought them all home. Hold out your hand. Let's see how far you can take the power you've earned.",
          "Haru 說，城門都快關了，你聽見少一個人就回去了。今天你把大家都帶回來了。把手伸出來，讓我看看你能把現在的力量推到哪一步。",
        ));
        this.hush();
        document.getElementById("story").classList.add("hidden");
        this.advanceTo = await pick(this.character, next);
        if (this.disposed) return;
        document.getElementById("story").classList.remove("hidden");
        glow(this.g);
        await this.wait(0.9);
        await this.say("selene", text(`Rise, ${next.en}.`, `起身吧，${next.zh}。`));
      } else {
        await this.say("selene", text("You brought everyone home. I'll see that they get safely to their families.", "你把所有人都帶回來了。我會派人護送他們回家。"));
      }
      this.hush();
    }

    finish() {
      if (this.disposed) return;
      this.phase = "done";
      this.end();
      this.g.storyWin();
    }
  };
}
