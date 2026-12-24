// This site is the gender-swap universe: avatars are drawn as the other gender.
// Only the artwork changes. Saves, equipment rules and network messages keep
// the real gender, so characters look normal again on other sites.
const opposite = { m: "f", f: "m" };
// Bards and dancers are separate jobs for each gender, so they stay as they are.
const unchanged = new Set(["bard", "clown", "gypsy"]);

export function swapGender(job, look, heads) {
  const gender = opposite[look.gender];
  if (!gender || unchanged.has(job)) return look;
  const styles = Object.keys(heads[gender] ?? {}).map(Number).sort((a, b) => a - b);
  // Some hairstyles exist for one gender only. Pick a fixed stand-in for each.
  const hair = !styles.length || styles.includes(Number(look.hair)) ? look.hair : styles[Number(look.hair) % styles.length];
  return { ...look, gender, hair };
}
