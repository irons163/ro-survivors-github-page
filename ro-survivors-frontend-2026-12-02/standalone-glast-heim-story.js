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
export const GLAST_STORY_SPRITES = [GLAST_PRINCESS_SPRITE, "npc_princess", "khalitzburg"];
export const GLAST_EPILOGUE_MAP = "prt_throne";

export function createGlastHeimStory(Base, { text, cell, actor, flag, sound, enterThrone, pick, glow }) {
  return class GlastHeimStory extends Base {
    phase = "arrival";
    actors = [];
    rescued = false;
    advanceTo = null;
    disposed = false;

    constructor(game, { resumed, character, assets }) {
      super(game);
      this.character = character;
      this.approach = cell(150, 272);
      this.entry = cell(150, 244);
      this.prison = cell(146, 219);
      this.shelter = cell(148, 233);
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

    addPrincess(at) {
      this.princess = this.npc(GLAST_PRINCESS_SPRITE, at.x, at.y, at.x + 32, at.y + 60);
      this.actors.push(this.princess);
    }

    placeActor(member, at, face) {
      [member.p.x, member.p.y] = this.walkable(at.x, at.y);
      member.face(face.x, face.y);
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
      await this.atTheGate();
      await this.blackout(1, 0.45);
      await this.findTheWagon();
      this.hush();
      this.quest(text("Reach the wagon and cover Haru and Lain", "靠近囚車，掩護 Haru 和 Lain 救出公主"), this.prison);
      await this.backToPlayer(0.6);
      this.resumeBattle();
    }

    async atTheGate() {
      const gate = cell(150, 264);
      this.placePlayer(cell(150, 274), this.approach);
      this.haru = this.addActor("haru", "gunslinger", cell(148, 271.5));
      this.lain = this.addActor("lain", "gunslinger", cell(152.3, 271.8));
      this.selene = this.addActor("selene", "mage", cell(150, 269.8));
      for (const member of [this.haru, this.lain, this.selene]) {
        member.face(this.g.player.x, this.g.player.y);
      }
      const wide = { eye: cell(152, 287), at: cell(150, 266.5), h: 7, fov: 46 };
      const group = { eye: cell(155, 285), at: this.approach, h: 5.6, fov: 47 };
      this.cut(wide);
      await this.blackout(0, 0.65);
      await this.pan(wide, group, 0.95);
      await this.say("haru", text(
        "We found the transfer order in the Orc Village. It says they brought the princess here, to Glast Heim.",
        "我們在獸人村找到押送令。上面寫得很清楚，公主被押到克雷斯特漢姆古城了。",
      ));
      this.lain.face(gate.x, gate.y);
      await this.say("lain", text(
        "Look at the wheel tracks. They go straight through the south gate. The wagon must still be inside.",
        "地上的車轍一路進了南門。囚車應該還在裡面。",
      ));
      await this.say("selene", text(
        "Haru, Lain, go with our friend and find the princess. I'll hold the gate so you have a way out.",
        "Haru、Lain，你們跟冒險者進去找公主。我守在門外，替你們留一條退路。",
      ));
      this.hush();
    }

    async findTheWagon() {
      this.selene.p.view.visible = false;
      this.placePlayer(this.entry, this.prison);
      this.placeActor(this.lain, cell(144, 225), this.prison);
      this.placeActor(this.haru, cell(150, 227), this.prison);
      this.addPrincess(this.prison);
      const world = this.g.world3d;
      const { x, y } = this.prison;
      this.wagon = world.addSceneryModels(this.sheets.wagon, [0, 1], x, y);
      this.wagonDoor = world.addSceneryModels(this.sheets.wagon, [2], x, y, 12.5, 7);
      this.wagonFloor = 5.4 * world.hScale;
      const distant = this.view(cell(148, 232), true);
      const close = this.view({ x: x + 14, y: y - 12 }, true);
      this.cut(distant);
      await this.blackout(0, 0.5);
      await this.pan(distant, close, 0.9);
      await this.say("princess", text(
        "You made it. Keep your voices down. Every time that bell rings, more of the dead rise.",
        "你們找到這裡了。小聲一點，鐘每響一次，就有更多亡兵從墓裡爬起來。",
      ));
      this.hush();
      sound("bell_toll");
      const guardAt = cell(150, 215);
      const shadow = this.npc("khalitzburg", guardAt.x, guardAt.y, x, y);
      shadow.sprite.tint = 0x798abc;
      shadow.view.alpha = 0.6;
      this.actors.push(shadow);
      this.portal(shadow.x, shadow.y, [0.45, 0.7, 1], 0.8);
      await this.fadeOut([shadow.view], 0.65);
      this.cut(this.view({ x: this.lain.x, y: this.lain.y }));
      await this.say("lain", text(
        "It's the same cold as aboard the ship. Cover us while we open the wagon.",
        "跟沉船裡一樣冷。掩護我們開門，把公主救出來。",
      ));
    }

    resumeBattle() {
      this.phase = "battle";
      this.end();
    }

    step(dt, cutscene) {
      for (const member of this.actors) member.update(dt);
      if (this.wagon && this.princess) {
        const distance = Math.abs(this.princess.y - this.prison.y);
        this.princess.view.groundLift = this.wagonFloor * Math.max(0, Math.min(1, (62 - distance) / 26));
      }
      if (cutscene || this.phase !== "battle" || !this.target || this.g.player.dead) return;
      const { x, y } = this.g.player;
      if (Math.hypot(x - this.prison.x, y - this.prison.y) > 100) return;
      this.target = null;
      this.openWagonDoor();
      sound("bell_ding");
      this.quest(text("Hold off the graveyard guard", "擋住墓地守軍，掩護公主撤離"));
      void this.walk(this.haru, this.exit.x + 30, this.exit.y + 50, 170);
      void this.walk(this.lain, this.exit.x - 35, this.exit.y + 50, 170);
      void this.leaveWagon();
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

    async leaveWagon() {
      await this.walk(this.princess, this.princess.x, this.prison.y + 68, 140);
      if (!this.disposed && this.phase !== "ending" && this.phase !== "done") {
        await this.walk(this.princess, this.shelter.x, this.shelter.y, 140);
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
      if (this.princess) this.princess.goal = null;
      else this.addPrincess(this.shelter);
      for (const member of [this.haru, this.lain]) {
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
      // The princess may still be in the wagon or on her way to cover.
      const { x, y } = this.princess;
      this.cut(this.view({ x, y }));
      this.placePlayer({ x: x + 32, y: y + 72 }, { x, y });
      this.princess.face(x + 32, y + 72);
      await this.say("princess", text(
        "The bell stopped. The guard dropped the original transfer order when he ran. I picked it up. Let's get it back to Prontera.",
        "鐘聲停了。守衛逃走時掉了押送令的正本，我撿到了。我們把它帶回普隆德拉吧。",
      ));
      this.hush();
      if (this.wagon && Math.abs(y - this.prison.y) < 62) {
        await this.walk(this.princess, x, this.prison.y + 68, 175);
      }
      await Promise.all([
        this.walk(this.princess, this.exit.x + 18, this.exit.y, 175),
        this.walkPlayerToExit(),
      ]);
      this.cut(this.view(this.exit, true));
      await this.say("haru", text(
        "The princess is safe. Lain, you're here. And our friend is here. That's everyone. Let's go home.",
        "公主平安。Lain 在，冒險者也在。人到齊了，我們回家。",
      ));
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
        "Thank you for bringing me home. That is the royal counterseal on the transfer order. It vanished the night of the wedding. I'll find out who used it to let the wagons through.",
        "謝謝你救我回來。押送令上蓋的是王室副印。它在婚禮那晚失竊了，我會查清楚是誰用它替押送隊放行。",
      ));
      const next = glastAdvancement(this.character);
      if (next && !hasGlastAdvancement(this.character)) {
        await this.say("selene", text(
          "You brought the princess home and kept the team together, even after the last bell. Hold out your hand. Let's see how far you can take the power you've earned.",
          "最後一聲鐘響過後，你帶回了公主，也讓隊伍平安撤離。把手伸出來，讓我看看你能把現在的力量推到哪一步。",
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
        await this.say("selene", text("You brought the princess home. I'll see that she gets safely to the king.", "你把公主帶回來了。我會護送她去見國王。"));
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
