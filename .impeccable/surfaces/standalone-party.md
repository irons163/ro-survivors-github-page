---
version: 1
slug: "standalone-party"
primary_target: "ro-survivors-frontend-2026-12-02/standalone-party-ui.js"
related_targets: ["ro-survivors-frontend-2026-12-02/standalone-party.css", "ro-survivors-frontend-2026-12-02/standalone-town.js", "ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js"]
---

# 三人組隊原型

Mode: Operate inside the established RO game experience. This extends existing south-gate actions, native NPC dialogs and the archived party battle HUD. No visual-world replacement.

THESIS: Three current-character guests create or join a private room and fight together in the normal Prontera field.

OWN-WORLD: Preserve existing blue beveled windows, light dialog surfaces, native fonts, terrain and pixel characters. Party controls inherit this world and keep readable labels, errors and focus states.

STORY: Enter south gate; open Party; create and share a six-character code or join; inspect three roster/readiness rows; ready up; leader starts; play with shared monsters, level choices, rescue and loot rolls; reconnect with host handoff if needed; settle once and return to south gate.

FIRST VIEWPORT: A centered native NPC dialog exposes the room code, membership and primary action. Empty, error, disabled, ready and online states remain understandable. Mobile town actions clear the minimap. During party combat, chat sits above both native skill/item bars; its input is at least 42 CSS px and has visible keyboard focus. Game art remains dominant.

FORM: seed: none (pinned incumbent). User chose “那就三人” and “先做普隆德拉原野三人原型”. Established visual authority is the existing game and the south-gate surface brief; this task inherits that RO visual system.

FINISH: Verify the three-client room/battle/settlement flow, incumbent solo/town/tower regressions, and desktop/mobile screenshots. New-party styles are scoped to this feature. Existing unrelated game design findings remain separate.
