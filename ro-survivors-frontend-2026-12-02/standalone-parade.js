// Fetch one lightweight sheet immediately. Expand the pool as groups appear,
// so leaving the title does not download every monster's full combat atlas.
export function createParadePool(roster, load, random = Math.random) {
  const sheets = new Map();
  const remaining = [...roster];
  let loading = false;

  async function extend() {
    if (loading || !remaining.length) return;
    loading = true;
    const index = sheets.size ? Math.floor(random() * remaining.length) : 0;
    const [monster] = remaining.splice(index, 1);
    try {
      sheets.set(monster.id, await load(monster.id));
    } catch {
      // Decorative artwork must never block play, even offline.
    } finally {
      loading = false;
    }
    if (!sheets.size && remaining.length) return extend();
  }
  return { sheets, extend };
}
