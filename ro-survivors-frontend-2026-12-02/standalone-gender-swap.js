// This site is the gender-swap universe: every avatar is drawn as the other
// gender. Only the artwork changes. Saves, equipment rules and network messages
// keep the real gender, so characters look normal again on other sites.
const opposite = { m: "f", f: "m" };
const counterpart = { clown: "gypsy", gypsy: "clown" };
const instruments = [1901, 1905, 1909, 1913], whips = [1950, 1954, 1958, 1964];

function swapWeapon(id, gender) {
  const [own, other] = gender === "m" ? [instruments, whips] : [whips, instruments];
  const index = own.indexOf(Number(id));
  return index < 0 ? id : other[index];
}

export function swapGender(job, look, equip, heads) {
  const gender = opposite[look.gender];
  if (!gender) return { job, look, equip };
  const styles = Object.keys(heads[gender] ?? {}).map(Number).sort((a, b) => a - b);
  // Some hairstyles exist for one gender only. Pick a fixed stand-in for each.
  const hair = !styles.length || styles.includes(Number(look.hair)) ? look.hair : styles[Number(look.hair) % styles.length];
  return {
    job: counterpart[job] ?? job,
    look: { ...look, gender, hair },
    equip: equip.weapon ? { ...equip, weapon: swapWeapon(equip.weapon, look.gender) } : equip,
  };
}
