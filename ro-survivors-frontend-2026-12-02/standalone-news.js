// Keep the standalone announcement in release.json; the native news parser
// renders it alongside the bundled original release history.
let notes = "";
let latestRelease = null;

export function standaloneReleaseNotes() {
  return notes;
}

export function standaloneLatestRelease() {
  return latestRelease;
}

export function renderSplashRelease(release, root = globalThis.document?.getElementById("sp-today")) {
  if (!root) return;
  const status = root.querySelector("[data-sp-today-status]");
  const list = root.querySelector("[data-sp-today-list]");
  const metadata = root.querySelector("[data-sp-today-meta]");
  if (!status || !list || !metadata) return;
  root.setAttribute("aria-busy", "false");
  list.replaceChildren();
  status.hidden = !!release;
  list.hidden = !release;
  metadata.hidden = !release;
  if (!release) {
    status.textContent = "今日更新暫時無法顯示，請稍後重新整理。";
    return;
  }
  metadata.textContent = release.date ? `${release.version} — ${release.date}` : release.version;
  const document = root.ownerDocument;
  for (const change of release.changes) {
    const item = document.createElement("li");
    const text = change.replace(/^\[[^\]]+\]\s*/, "")
      .replace(/`([^`]+)`/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1");
    const colon = text.indexOf("：");
    if (colon > 0) {
      const topic = document.createElement("strong");
      topic.textContent = text.slice(0, colon + 1);
      item.append(topic, document.createTextNode(text.slice(colon + 1)));
    } else item.textContent = text;
    list.append(item);
  }
}

function releaseBlock(release) {
  if (!release || typeof release.version !== "string" || !release.version.trim()
      || !Array.isArray(release.changes)) return "";
  const changes = release.changes.filter(change => typeof change === "string" && change.trim());
  if (!changes.length) return "";
  const date = typeof release.date === "string" ? release.date.trim() : "";
  const title = date ? `${release.version} — ${date}` : release.version;
  return `## ${title}\n\n### 更新內容\n\n${changes.map(change => `- ${change}`).join("\n")}\n\n`;
}

export async function loadStandaloneReleaseNotes() {
  try {
    const response = await fetch(new URL("./release.json", import.meta.url));
    if (!response.ok) return "";
    const release = await response.json();
    const current = releaseBlock(release);
    if (!current) return "";
    latestRelease = {
      version: release.version.trim(),
      date: typeof release.date === "string" ? release.date.trim() : "",
      changes: release.changes.filter(change => typeof change === "string" && change.trim()),
    };
    // Keep prior custom releases as separate native tabs. Older release.json
    // files without history remain supported; invalid/duplicate archives skip.
    const seen = new Set([release.version]);
    const history = Array.isArray(release.history) ? release.history : [];
    const previous = history.flatMap(entry => {
      const block = releaseBlock(entry);
      if (!block || seen.has(entry.version)) return [];
      seen.add(entry.version);
      return [block];
    });
    notes = current + previous.join("");
    return notes;
  } catch {
    // A missing or invalid announcement must not prevent opening the game
    // or reading the original news.
    return "";
  }
}
