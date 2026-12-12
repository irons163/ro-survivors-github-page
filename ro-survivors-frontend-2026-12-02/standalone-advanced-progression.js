export const ADVANCED_JOB_HP_MULTIPLIER = 1.25;
export const ADVANCED_JOB_POWER_MULTIPLIER = 1.25;

// Applied by the shared stat calculation after attributes and job scaling.
export function applyAdvancedJobStats(stats) {
  if (!stats.ext.advancedJob) return;
  stats.maxHp *= ADVANCED_JOB_HP_MULTIPLIER;
  for (const key of ["powerMelee", "powerRanged", "powerMagic", "powerHybrid",
    "jumpMelee", "jumpRanged", "jumpMagic", "jumpHybrid"]) {
    stats[key] *= ADVANCED_JOB_POWER_MULTIPLIER;
  }
}
