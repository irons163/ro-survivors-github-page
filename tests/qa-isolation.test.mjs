import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";

// Runs in downstream Pages CI without Playwright or knowledge of bundle names.
// A legitimate game update may invalidate QA anchors, but only actual QA leaks
// should block publication of that otherwise valid game.
test("the Pages publish directory contains no QA hooks or panel", async () => {
  const root = new URL("../ro-survivors-frontend-2026-12-02/", import.meta.url);
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:[cm]?js|html|json|css)$/.test(entry.name)) continue;
    const file = path.join(entry.parentPath, entry.name);
    assert.doesNotMatch(await readFile(file, "utf8"), /__RO_QA__|ro-qa-panel/, `QA leaked into published file: ${file}`);
  }
});
