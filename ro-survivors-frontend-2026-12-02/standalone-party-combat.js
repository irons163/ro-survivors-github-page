// Preserve locally dealt damage when a host snapshot arrives before sendHits.
// The original netHp baseline is otherwise overwritten by netUpdate.
export function capturePendingPartyDamage(enemy) {
  if (enemy.dead) return;
  const hp = Math.max(0, enemy.hp);
  const damage = Math.max(0, enemy.netHp - hp);
  enemy.partyPendingDamage = (enemy.partyPendingDamage ?? 0) + damage;
  enemy.netHp = hp;
}

export function takePendingPartyDamage(enemy) {
  const damage = Math.max(0, enemy.netHp - Math.max(0, enemy.hp));
  enemy.netHp -= damage;
  const pending = enemy.partyPendingDamage ?? 0;
  enemy.partyPendingDamage = 0;
  return pending + damage;
}

// Receipts come from the room service, including catch-up after reconnect.
// Keep this set for the complete battle, across host handoffs and transports.
// Drops show in the corner feed, so receiving one never pauses this player
// or makes the rest of the party wait.
export function createSharedPartyLoot(game) {
  const received = new Set();
  return {
    receive(loot) {
      if (!loot || received.has(loot.id)) return false;
      received.add(loot.id);
      game.netGot(loot.kind,loot.value,loot.ref,loot.quality,{sharedPartyLoot:true},loot.src??"");
      return true;
    },
  };
}

// Announcement for a battle-host change the room service made because the
// host's tab went to the background. Returns null for other handoffs, which
// keep their original "the leader left" wording.
export function partyAwayHostText(why, role, name = "?") {
  if (why === "inactive") {
    if (role === "took") return "隊友的戰鬥運算已中斷，改由你接手。";
    if (role === "gave") return `戰鬥運算中斷逾時，已交給 ${name}。`;
    return `隊友的戰鬥運算已中斷，改由 ${name} 接手。`;
  }
  if (why !== "away") return null;
  if (role === "took") return "隊友切到背景，改由你負責戰鬥運算。";
  if (role === "gave") return `你切到背景，戰鬥運算已交給 ${name}。`;
  return `負責運算的隊友切到背景，改由 ${name} 接手。`;
}
