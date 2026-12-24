import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "..");
const {
  parseVarsInput,
  lintPrompt,
  interpolate,
  createVersionSnapshot,
  loadVersions,
  saveVersions,
  restoreVersion
} = require(path.join(root, "app.js"));

test("index.html has Export for PromptBench Lite button", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /id="export-lite-btn"/);
  assert.match(html, /Export for PromptBench Lite/);
});

test("app.js exports promptbench-lite.json payload", () => {
  const js = fs.readFileSync(path.join(root, "app.js"), "utf8");
  assert.match(js, /export-lite-btn/);
  assert.match(js, /promptbench-lite\/v1/);
  assert.match(js, /promptbench-lite\.json/);
});

test("lintPrompt detects unresolved {{vars}}, unused vars, and empty prompts", () => {
  const result = lintPrompt({
    promptA: "Hello {{name}} from {{missing}}",
    promptB: "",
    vars: { name: "Ada", extra: "unused" },
    varsError: null
  });
  assert.deepEqual(result.unresolvedA, ["missing"]);
  assert.deepEqual(result.unusedVars, ["extra"]);
  assert.ok(result.warnings.some((w) => /unresolved/i.test(w) && w.includes("{{missing}}")));
  assert.ok(result.warnings.some((w) => /unused/i.test(w) && w.includes("extra")));
  assert.ok(result.warnings.some((w) => /Variant B prompt is empty/i.test(w)));
});

test("parseVarsInput flags malformed JSON", () => {
  const bad = parseVarsInput("{bad json");
  assert.deepEqual(bad.vars, {});
  assert.match(bad.error, /Malformed JSON/i);

  const lint = lintPrompt({ promptA: "Hi", promptB: "Hey", vars: bad.vars, varsError: bad.error });
  assert.ok(lint.warnings.some((w) => /Malformed JSON/i.test(w)));
});

test("interpolate safely renders own properties and preserves unresolved tokens", () => {
  assert.equal(interpolate("Hi {{name}}, {{toString}}, {{missing}}", { name: "Ada" }), "Hi Ada, {{toString}}, {{missing}}");
});

test("index.html has Version History controls", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /id="version-name-input"/);
  assert.match(html, /id="save-version-btn"/);
  assert.match(html, /id="version-list"/);
});

test("version history saves, loads, and restores named snapshots in storage", () => {
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v)
  };
  const snap = createVersionSnapshot({
    name: "v1.0 launch",
    promptA: "Prompt A",
    promptB: "Prompt B",
    varsInput: '{"product":"OS"}',
    timestamp: "2026-01-01T00:00:00.000Z"
  });
  saveVersions([snap], mockStorage);
  const loaded = loadVersions(mockStorage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].name, "v1.0 launch");
  assert.equal(loaded[0].timestamp, "2026-01-01T00:00:00.000Z");

  const restored = restoreVersion(loaded, snap.id);
  assert.equal(restored.promptA, "Prompt A");
  assert.equal(restored.promptB, "Prompt B");
  assert.equal(restored.varsInput, '{"product":"OS"}');
  assert.equal(restoreVersion(loaded, "nonexistent"), null);
});
