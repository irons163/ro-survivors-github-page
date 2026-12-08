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
export function createSharedPartyLoot(game, viewing) {
  const received = new Set();
  return {
    receive(loot) {
      if (!loot || received.has(loot.id)) return false;
      received.add(loot.id);
      if (["loot","card","egg"].includes(loot.kind)) {
        game.coop?.chat?.close();
        viewing.add(loot.id);
      }
      game.netGot(loot.kind,loot.value,loot.ref,loot.quality,
        {sharedPartyLoot:true,closed:()=>viewing.delete(loot.id)},loot.src??"");
      return true;
    },
  };
}
