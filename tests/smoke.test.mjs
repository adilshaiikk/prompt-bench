import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "..");
const { parseVarsInput, lintPrompt, interpolate } = require(path.join(root, "app.js"));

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
