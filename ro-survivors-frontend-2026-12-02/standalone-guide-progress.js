// An allowlist shared by the browser and guide server. No save IDs, player
// names, session tokens, chat, settings or arbitrary save strings cross the API.
const count = value => Number.isFinite(value) ? Math.max(0, Math.min(1e9, Math.round(value))) : 0;
const label = value => typeof value === 'string' ? value.replace(/[<>\x00-\x1f]/g, '').slice(0, 100) : '';
const counts = (value, limit = 100) => Object.fromEntries(Object.entries(value ?? {}).slice(0, limit)
  .filter(([key, n]) => /^[\w-]{1,50}$/.test(key) && Number.isFinite(n)).map(([key, n]) => [key, count(n)]));

export function sanitizeGuideProgress(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return {
    job: label(value.job), level: count(value.level), jobLevel: count(value.jobLevel), gearScore: count(value.gearScore),
    stats: counts(value.stats, 12), talents: counts(value.talents),
    record: Object.fromEntries(['runs', 'wins', 'totalKills', 'bestLevel', 'bestTime'].map(key => [key, count(value.record?.[key])])),
    kafra: count(value.kafra), dust: count(value.dust), inventoryCount: count(value.inventoryCount),
    cards: counts(value.cards), materials: counts(value.materials), jewels: counts(value.jewels),
    resources: (Array.isArray(value.resources) ? value.resources : []).slice(0, 160).map(item => ({
      kind: ['card','material'].includes(item?.kind) ? item.kind : 'material', name: label(item?.name), count: count(item?.count),
    })),
    learnedTalents: (Array.isArray(value.learnedTalents) ? value.learnedTalents : []).slice(0, 80).map(item => ({name:label(item?.name),rank:count(item?.rank)})),
    pets: (Array.isArray(value.pets) ? value.pets : []).slice(0, 40).map(item => ({name:label(item?.name),intimacy:count(item?.intimacy),accessory:item?.accessory===true,active:item?.active===true})),
    equipment: (Array.isArray(value.equipment) ? value.equipment : []).slice(0, 16).map(item => ({
      slot: label(item?.slot), name: label(item?.name), refine: count(item?.refine),
      cards: (Array.isArray(item?.cards) ? item.cards : []).slice(0, 8).map(label),
    })),
    stages: (Array.isArray(value.stages) ? value.stages : []).slice(0, 40).map(stage => ({
      id: label(stage?.id), name: label(stage?.name), gsMin: count(stage?.gsMin), jobLvMin: count(stage?.jobLvMin),
      unlocked: stage?.unlocked === true, cleared: stage?.cleared === true,
      needMvp: label(stage?.needMvp), mvpOk: stage?.mvpOk === true, storyOk: stage?.storyOk === true,
    })),
  };
}
