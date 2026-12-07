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
