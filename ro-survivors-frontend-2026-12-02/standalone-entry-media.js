// Optional, content-addressed media. Originals still work on older clients,
// stale deployments and hosts without native gzip decompression.
export function createEntryMedia(index, base, fetcher) {
  if (!index || typeof DecompressionStream === "undefined") return null;
  const assets = new URL("assets/", base);
  const failed = new Set();
  const url = pack => new URL(pack.file, assets).href;
  function valid(pack) {
    return /^packs\/entry-[a-z0-9_]+-[0-9a-f]{16}\.bin$/.test(pack?.file)
      && /^[0-9a-f]{64}$/.test(pack.sha256) && pack.file.endsWith(pack.sha256.slice(0, 16) + ".bin")
      && Array.isArray(pack.keys) && pack.keys.every(key => typeof key === "string");
  }
  async function load(pack) {
    try {
      const response = await fetcher(url(pack), {
        signal: AbortSignal.timeout(90000), cache: failed.has(pack) ? "reload" : "default",
      });
      if (!response.ok) throw Error("Entry media unavailable");
      const bytes = await response.arrayBuffer();
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
      if (!digest.every((value, i) => value === parseInt(pack.sha256.slice(i * 2, i * 2 + 2), 16))) {
        throw Error("Entry media checksum mismatch");
      }
      const stream = new Response(bytes).body.pipeThrough(new DecompressionStream("gzip"));
      const data = await new Response(stream).json();
      failed.delete(pack);
      return data;
    } catch {
      failed.add(pack);
      return null;
    }
  }
  function groups(id) {
    const list = index.maps?.[id];
    return Array.isArray(list) ? list.filter(valid) : [];
  }
  let portraits;
  return {
    async portrait(id) {
      const pack = index.portraits;
      if (!valid(pack) || !pack.keys.includes(id)) return null;
      const data = await (portraits ??= load(pack));
      return typeof data?.[id] === "string" ? "data:image/webp;base64," + data[id] : null;
    },
    // Share the same chunk across all textures in one map load. The renderer
    // tracks the actual URLs to release them when the map is discarded.
    textures(id) {
      const parts = new Map(), pending = new Map();
      for (const pack of groups(id)) for (const key of pack.keys) parts.set(key, pack);
      if (!parts.size) return null;
      return async file => {
        const pack = parts.get(file);
        if (!pack) return null;
        if (!pending.has(pack)) pending.set(pack, load(pack));
        const item = (await pending.get(pack))?.[file];
        if (typeof item !== "string" || !/^(webp|png|jpeg):/.test(item)) return null;
        // A parked map and the next map can contain identical pixels.
        // Keep their renderer cache keys independent across unloads.
        return "data:image/" + item.replace(":", ";base64,") + "#" + encodeURIComponent(id + "/" + file);
      };
    },
    prefetch(id, folder, files) {
      const packs = groups(id), packed = new Set(packs.flatMap(pack => pack.keys));
      return [...packs.map(url), ...files.filter(file => !packed.has(file)).map(file => folder + file)];
    },
  };
}

// A missing preview or unsupported codec falls back to the full sprite sheet.
export function loadPortrait(media, sheet, frame, scale, render, finish, fail) {
  const read = (url, preview) => {
    const image = new Image();
    image.onload = () => finish(render(image, preview ? { x: 0, y: 0,
      width: frame.width, height: frame.height } : frame, scale));
    image.onerror = () => preview ? read(sheet.url, false) : fail();
    image.src = url;
  };
  if (!media) return read(sheet.url, false);
  media.portrait(sheet.id).then(url => read(url || sheet.url, !!url));
}
