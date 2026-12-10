---
version: 1
slug: "ro-survivors-frontend-2026-12-02-index-html"
primary_target: "ro-survivors-frontend-2026-12-02/index.html"
related_targets: ["ro-survivors-frontend-2026-12-02/standalone-town.js","ro-survivors-frontend-2026-12-02/standalone-town.css"]
---

# South gate town

Mode: Operate inside the existing game experience. This is a scoped extension of the existing RO interface, using its native 3D terrain, character sprites, window chrome, and movement controls. No visual-world replacement or new raster assets.

## Direction contract

THESIS: Enter the real Prontera south gate with the currently selected character, meet other players, and speak through character-anchored bubbles.

OWN-WORLD: Preserve the game's blue beveled windows, light message surfaces, existing type stack and pixel characters. The terrain remains the dominant full-screen surface.

STORY: Use the title-screen South Gate button immediately right of Start, choose a saved character for that destination, or use the south-gate entry immediately left of Friends in the fountain plaza; enter the south gate with the current character, click or use movement keys, and send a short message. Online, reconnecting, failed, and leaving states stay visible and recoverable.

FIRST VIEWPORT: Native south-gate terrain fills the screen, including tall viewports and north-edge positions. The town camera stops at the textured terrain edge and limits horizon-revealing zoom while keeping names and speech bubbles visible. A small place/status panel and bounded-area minimap establish location; character and exit actions sit at the top; the character action reuses the native equipment, stat and skill panel, stops movement and returns to the same town session; the original native chat log, input, expression picker, resize controls and mobile toggle remain below, connected to the town. Player names in the chat log and on the map start a targeted whisper; native /w and /r use a private delivery path and never create public bubbles. Only General and Whisper tabs remain, with General selected on entry. Whisper has its own filtered history, highlights new private messages without stealing focus, and never sends unaddressed text publicly; trade and language channels are removed. Players create public or password rooms from the place panel, Alt+C or /chat; a persistent character-anchored room sign shows title, lock and occupancy. Joining opens a native RO room window with member list and a separate member-only input; membership stops movement. The host edits settings, removes members and closes the room; /q leaves, and host departure closes the room. Password admission and private delivery are enforced by the dedicated server. Mobile keeps movement controls clear. Movement stops at the boundary without a drawn world-space border, as requested by the user.

FORM: seed: none (pinned). User: “同一張地圖走動、聊天，頭上會冒對話框。地圖先固定用普隆德拉南門那張，且限定走動範圍。”

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

Extension documentation: compare with incumbent game code; preserve existing visual files and document the integration and bounds. No new or replaced visual world.

## Title screen: today's updates

Mode: Read alongside the primary play task. Preserve the existing logo artwork, size, typography, animated background, and native RO window treatment.

The logo moves upward in the left column, with a single native window below it showing the current release's date, version, and player-facing notes from `release.json`. Its complete-history action opens the existing news window; both surfaces share the same request and release data.

At narrow portrait widths, DOM and focus order remain logo, play, updates, footer. The title screen scrolls vertically; short screens keep the copyright footer in normal flow and the world backdrop fixed. The preview is hidden during character selection and native update/checking states, and title-screen scrolling resets when leaving. Loading or unavailable release data never blocks play.

## South-gate librarian questions

Mode: Operate, a scoped extension of the incumbent RO service windows.

THESIS: Players can ask the librarian about this game's Wiki and their current character without leaving the south gate.

OWN-WORLD: Preserve the established blue RO title bars, beveled buttons, light message surfaces, type stack and visible game terrain. The only new icon is an outlined book; no new raster assets or visual identity.

STORY: Open the bottom-right entry, ask a gameplay question, read the answer and expand its Wiki/save evidence. Re-read current progress on every question. Refuse unrelated and project/code questions. Loading, unavailable service, retry and missing knowledge remain explicit.

FIRST VIEWPORT: The compact book-and-label entry sits at the bottom right below the party window. Opening creates a bounded, scrollable service window directly above it, with a close button, transcript, source disclosure and a labeled composer. On phones it fits the viewport; landscape prioritizes the transcript and composer. Closing restores entry focus. Enter sends, Shift+Enter adds a line, Escape closes without opening character equipment.

FORM: seed: none (pinned). User: “入口做在畫面右下角，僅限南門，且如果進入打怪時(人物離開南門)要隱藏。” The existing RO service-window form is retained. Town teardown removes the entry/window and cancels pending requests, including when battle starts; return mounts one fresh instance.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

Extension evidence: `standalone-guide-browser.mjs` captures desktop, portrait, landscape and battle, and verifies current-save reads, refusals, source disclosure, keyboard close, request cancellation, battle return, network retry and town exit. The established system is preserved; no DESIGN.md replacement or new shipping raster is involved.
