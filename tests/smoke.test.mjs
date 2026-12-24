import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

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
