export const ADVANCED_JOB_HP_MULTIPLIER = 1.25;
export const ADVANCED_JOB_POWER_MULTIPLIER = 1.25;

export function applyMaxHpMultiplier(stats, multiplier) {
  if (stats.ext?.advancedJob) stats.maxHpMultiplier *= multiplier;
  else stats.maxHp *= multiplier;
}

export function applyAdvancedJobStats(stats, vitMultiplier) {
  if (!stats.ext.advancedJob) return;
  const flatHp = stats.maxHp - stats.baseMaxHp;
  const baseHp = Math.floor(stats.baseMaxHp * vitMultiplier * ADVANCED_JOB_HP_MULTIPLIER);
  stats.maxHp = (baseHp + flatHp) * (1 + stats.maxHpPct) * stats.maxHpMultiplier;
  for (const key of ["powerMelee", "powerRanged", "powerMagic", "powerHybrid",
    "jumpMelee", "jumpRanged", "jumpMagic", "jumpHybrid"]) {
    stats[key] *= ADVANCED_JOB_POWER_MULTIPLIER;
  }
}
