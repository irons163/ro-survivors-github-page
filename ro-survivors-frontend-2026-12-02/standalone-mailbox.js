// The guest mailbox: letters kept in this browser for the single-player game,
// read from the postman at the south gate. The original site's mailbox needs an
// account on its server; guests have none, so this one is local. It holds the
// letter shape the postman window reads: { id, key, kind, title, body, at, read,
// from? }, with title, body and from as { es, en, zh } (shown in the player's
// language). `key` is the sender's receipt (a world boss event id), so a letter is
// delivered once.

const KEY = "ro-survivors.mailbox.v1";
export const MAILBOX_KEPT = 100;

function read(storage) {
  try {
    const saved = JSON.parse(storage.getItem(KEY) ?? "null");
    if (saved && Array.isArray(saved.mail) && Number.isSafeInteger(saved.seq)) return saved;
  } catch {}
  return { seq: 0, mail: [] };
}

function write(storage, box) {
  try { storage.setItem(KEY, JSON.stringify(box)); } catch {}
}

export function createLocalMailbox(storage = globalThis.localStorage, now = Date.now) {
  const view = box => ({ mail: box.mail.map(letter => ({ ...letter })), pending: 0 });
  return {
    // The postman window's source: the same calls as the server mailbox.
    async load() { return view(read(storage)); },
    async markRead() {
      const box = read(storage);
      if (box.mail.some(letter => !letter.read)) { for (const letter of box.mail) letter.read = true; write(storage, box); }
    },
    async remove(id) {
      const box = read(storage);
      box.mail = box.mail.filter(letter => letter.id !== id);
      write(storage, box);
      return view(box);
    },
    async claim() { throw new Error("Esta carta ya no tiene nada que recoger."); },
    // Letters not delivered yet (by key) go on top, in the order given (newest
    // first). Returns how many arrived.
    add(letters) {
      const box = read(storage), known = new Set(box.mail.map(letter => letter.key));
      let added = 0;
      for (const letter of [...letters].reverse()) {
        if (!letter?.key || known.has(letter.key)) continue;
        known.add(letter.key);
        box.mail.unshift({ kind: "notice", read: false, at: now(), ...letter, id: ++box.seq });
        added++;
      }
      if (box.mail.length > MAILBOX_KEPT) box.mail.length = MAILBOX_KEPT;
      if (added) write(storage, box);
      return added;
    },
    unread() { return read(storage).mail.filter(letter => !letter.read).length; },
  };
}
