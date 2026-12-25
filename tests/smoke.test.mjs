import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "..");
const {
  HEURISTIC_LABEL,
  CONTEXT_WINDOWS,
  parseVarsInput,
  extractAllTemplateVars,
  syncVarsJsonWithQuickFill,
  composeStructuredPrompt,
  lintPrompt,
  interpolate,
  estimateTokens,
  computeContextBudget,
  computeAllContextBudgets,
  compareHeuristic,
  buildPromptBenchLitePayload,
  loadHistory,
  renderHistory,
  downloadFile,
  toMarkdownReport,
  createVersionSnapshot,
  loadVersions,
  saveVersions,
  restoreVersion
} = require(path.join(root, "app.js"));

test("index.html has Export for PromptBench Lite button and structured message controls", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /id="export-lite-btn"/);
  assert.match(html, /Export for PromptBench Lite/);
  assert.match(html, /id="vars-error"/);
  assert.match(html, /id="export-feedback"/);
  assert.match(html, /id="system-a"/);
  assert.match(html, /id="developer-a"/);
  assert.match(html, /id="system-b"/);
  assert.match(html, /id="developer-b"/);
  assert.match(html, /id="context-window-select"/);
  assert.match(html, /id="export-btn"[^>]*disabled/);
  assert.match(html, /id="export-md-btn"[^>]*disabled/);
});

test("app.js uses transparent Static Structure & Readability Heuristic (Non-LLM) and explicit Tie handling", () => {
  const js = fs.readFileSync(path.join(root, "app.js"), "utf8");
  assert.equal(HEURISTIC_LABEL, "Static Structure & Readability Heuristic (Non-LLM)");
  assert.equal(compareHeuristic(75, 75), "Tie");
  assert.equal(compareHeuristic(80, 60), "Variant A");
  assert.equal(compareHeuristic(60, 80), "Variant B");
  assert.doesNotMatch(js, /Benchmark Result — Winner:/);
  assert.doesNotMatch(js, /Variant A Score \/ Tokens/);
  const md = toMarkdownReport({
    timestamp: "2026-12-24T00:00:00.000Z",
    winner: "Tie",
    scoreA: 70,
    scoreB: 70,
    tokensA: 12,
    tokensB: 12,
    vars: {},
    renderedA: "A",
    renderedB: "B"
  });
  assert.match(md, /Static Structure & Readability Heuristic \(Non-LLM\)/);
  assert.match(md, /Heuristic Comparison:\*\* Tie/);
});

test("estimateTokens returns 0 for empty and whitespace-only strings", () => {
  assert.equal(estimateTokens(""), 0);
  assert.equal(estimateTokens("   \n\t "), 0);
  assert.equal(estimateTokens(null), 0);
  assert.ok(estimateTokens("hello world") >= 2);
});

test("buildPromptBenchLitePayload emits valid promptbench-lite/v1 cases array and blocks empty export", () => {
  const empty = buildPromptBenchLitePayload({
    promptA: "   ",
    promptB: "",
    varsInput: "{}"
  });
  assert.equal(empty.payload, null);
  assert.match(empty.error, /Add at least one non-empty prompt/);

  const badVars = buildPromptBenchLitePayload({
    promptA: "Hello",
    promptB: "World",
    varsInput: "{bad"
  });
  assert.equal(badVars.payload, null);
  assert.match(badVars.error, /Malformed JSON/);

  const valid = buildPromptBenchLitePayload({
    systemA: "Be concise.",
    developerA: "Return JSON with keys: answer.",
    promptA: "Pitch {{product}}",
    promptB: "Explain {{product}} in bullets.",
    varsInput: '{"product":"Aether"}',
    exportedAt: "2026-12-24T00:00:00.000Z"
  });
  assert.equal(valid.error, null);
  assert.equal(valid.payload.format, "promptbench-lite/v1");
  assert.equal(valid.payload.cases.length, 2);
  assert.equal(valid.payload.cases[0].id, "variant-a");
  assert.match(valid.payload.cases[0].prompt, /\[System\]/);
  assert.match(valid.payload.cases[0].prompt, /Pitch Aether/);
  assert.equal(valid.payload.cases[1].id, "variant-b");
  assert.equal(valid.payload.cases[1].prompt, "Explain Aether in bullets.");
});

test("composeStructuredPrompt preserves plain user prompt when system and developer are blank", () => {
  assert.equal(composeStructuredPrompt({ user: "Just user" }), "Just user");
  const structured = composeStructuredPrompt({
    system: "System rule",
    developer: "Dev rule",
    user: "User ask"
  });
  assert.equal(structured, "[System]\nSystem rule\n\n[Developer]\nDev rule\n\n[User]\nUser ask");
});

test("computeContextBudget and computeAllContextBudgets cover 8k/32k/128k/200k windows", () => {
  assert.deepEqual(
    CONTEXT_WINDOWS.map((w) => w.label),
    ["8k", "32k", "128k", "200k"]
  );
  const tiers = computeAllContextBudgets(7000);
  assert.equal(tiers.length, 4);
  assert.equal(tiers[0].status, "warning");
  assert.equal(computeContextBudget(9000, 8192).status, "over");
  assert.equal(computeContextBudget(1000, 8192).status, "ok");
});

test("lintPrompt detects unresolved {{vars}}, unused vars, empty prompts, ambiguity, conflicts, and missing output format", () => {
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

  const qualityLint = lintPrompt({
    systemA: "Return only JSON with valid JSON only.",
    developerA: "Write a comprehensive, concise essay in Markdown with maybe some nice details.",
    promptA: "Analyze the input.",
    promptB: "Return JSON output for {{topic}}.",
    vars: { topic: "billing" },
    varsError: null
  });
  assert.ok(qualityLint.issues.some((i) => i.category === "ambiguity" && i.variant === "A"));
  assert.ok(qualityLint.issues.some((i) => i.category === "conflict" && i.variant === "A"));
  assert.ok(qualityLint.issues.some((i) => i.category === "output-format" && i.variant === "B"));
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

test("renderHistory escapes HTML in stored history entries", () => {
  const listEl = { innerHTML: "", children: [], appendChild(el) { this.children.push(el); } };
  const store = new Map([
    [
      "promptbench_history_v1",
      JSON.stringify([
        {
          timestamp: "2026-12-24T00:00:00.000Z",
          winner: "<img src=x onerror=alert(1)>",
          scoreA: "<b>90</b>",
          scoreB: 50,
          tokensA: "<script>",
          tokensB: 10,
          vars: {},
          promptA: "A",
          promptB: "B"
        }
      ])
    ]
  ]);
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v)
  };
  globalThis.document = {
    getElementById: (id) => (id === "history-list" ? listEl : null),
    createElement: () => ({
      className: "",
      innerHTML: "",
      querySelector: () => ({ addEventListener: () => {} })
    })
  };
  try {
    renderHistory();
    assert.equal(listEl.children.length, 1);
    const html = listEl.children[0].innerHTML;
    assert.ok(!html.includes("<img src=x"));
    assert.ok(!html.includes("<script>"));
    assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
    assert.ok(html.includes("&lt;script&gt;"));
  } finally {
    delete globalThis.localStorage;
    delete globalThis.document;
  }
});

test("downloadFile appends anchor to document.body and removes it cleanly", () => {
  const appended = [];
  let removed = false;
  let clicked = false;
  let revoked = false;
  const anchor = {
    style: {},
    click() { clicked = true; },
    remove() { removed = true; }
  };
  const origURL = globalThis.URL;
  const origBlob = globalThis.Blob;
  const origSetTimeout = globalThis.setTimeout;
  globalThis.Blob = class { constructor(parts, opts) { this.parts = parts; this.opts = opts; } };
  globalThis.URL = {
    createObjectURL: () => "blob:test-url",
    revokeObjectURL: () => { revoked = true; }
  };
  globalThis.setTimeout = (fn) => { fn(); return 0; };
  globalThis.document = {
    createElement: () => anchor,
    body: { appendChild: (el) => appended.push(el) }
  };
  try {
    downloadFile("{}", "test.json", "application/json");
    assert.equal(appended.length, 1);
    assert.equal(clicked, true);
    assert.equal(removed, true);
    assert.equal(revoked, true);
  } finally {
    globalThis.URL = origURL;
    globalThis.Blob = origBlob;
    globalThis.setTimeout = origSetTimeout;
    delete globalThis.document;
  }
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
    systemA: "Sys A",
    developerA: "Dev A",
    promptA: "Prompt A",
    systemB: "Sys B",
    developerB: "Dev B",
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
  assert.equal(restored.systemA, "Sys A");
  assert.equal(restored.developerA, "Dev A");
  assert.equal(restored.promptA, "Prompt A");
  assert.equal(restored.systemB, "Sys B");
  assert.equal(restored.developerB, "Dev B");
  assert.equal(restored.promptB, "Prompt B");
  assert.equal(restored.varsInput, '{"product":"OS"}');
  assert.equal(restoreVersion(loaded, "nonexistent"), null);
});

test("index.html associates a label with vars-input and loadHistory guards non-array JSON", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /<label[^>]*for="vars-input"[^>]*>/);

  for (const invalidPayload of ['{"not":"array"}', 'null', '"string"', '42', '{bad json']) {
    globalThis.localStorage = {
      getItem: () => invalidPayload
    };
    try {
      assert.deepEqual(loadHistory(), []);
    } finally {
      delete globalThis.localStorage;
    }
  }
});

test("buildPromptBenchLitePayload blocks unresolved {{vars}} before export", () => {
  const { payload, error } = buildPromptBenchLitePayload({
    promptA: "Hello {{missing_var}}",
    varsInput: "{}"
  });
  assert.equal(payload, null);
  assert.match(error, /Resolve all \{\{variables\}\}/);
});

test("interpolate handles null vars and estimateTokens handles CJK and role markers", () => {
  assert.equal(interpolate("Hello {{name}}", null), "Hello {{name}}");
  const plainTokens = estimateTokens("Hello world");
  const markerTokens = estimateTokens("[System] Hello world");
  assert.equal(markerTokens, plainTokens);
  assert.ok(estimateTokens("你好世界") >= 4);
});

test("loadHistory and loadVersions recover safely from corrupted [null] entries", () => {
  const fakeStorage = {
    getItem: () => JSON.stringify([null, "bad", 123, { id: "v1", name: "ok" }]),
    setItem: () => {}
  };
  const versions = loadVersions(fakeStorage);
  assert.equal(versions.length, 1);
  assert.equal(versions[0].id, "v1");
});

test("saveVersions un-hides #vars-error on QuotaExceededError", () => {
  let removedHidden = false;
  const errEl = {
    textContent: "",
    classList: { remove: (cls) => { if (cls === "hidden") removedHidden = true; } }
  };
  globalThis.document = { getElementById: (id) => (id === "vars-error" ? errEl : null) };
  try {
    const quotaStorage = {
      setItem: () => {
        const err = new Error("Quota");
        err.name = "QuotaExceededError";
        throw err;
      }
    };
    const ok = saveVersions([{ id: "v1" }], quotaStorage);
    assert.equal(ok, false);
    assert.match(errEl.textContent, /Storage quota exceeded/);
    assert.ok(removedHidden);
  } finally {
    delete globalThis.document;
  }
});

test("extractAllTemplateVars and syncVarsJsonWithQuickFill support bidirectional variable quick-fill", () => {
  const keys = extractAllTemplateVars({
    systemA: "Role for {{org}}",
    developerA: "Use {{format}}",
    promptA: "Pitch {{product}} to {{audience}}",
    systemB: "Audit {{product}}",
    developerB: "",
    promptB: "Compare {{product}} and {{competitor}}"
  });
  assert.deepEqual(keys, ["org", "format", "product", "audience", "competitor"]);

  const updated = syncVarsJsonWithQuickFill('{"product":"Aether","extra":"keep"}', "audience", "engineers");
  assert.equal(updated.error, null);
  assert.deepEqual(JSON.parse(updated.json), {
    product: "Aether",
    extra: "keep",
    audience: "engineers"
  });

  const recovered = syncVarsJsonWithQuickFill("{bad json", "product", "Nova");
  assert.equal(recovered.error, null);
  assert.deepEqual(JSON.parse(recovered.json), { product: "Nova" });
});

test("index.html and app.js include quick-fill container and PromptBench Lite manual import instructions", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const js = fs.readFileSync(path.join(root, "app.js"), "utf8");
  assert.match(html, /id="var-quick-fill"/);
  assert.match(html, /id="var-quick-fill-grid"/);
  assert.match(html, /id="lite-export-help"/);
  assert.match(html, /PromptBench Lite/);
  assert.match(js, /Exported promptbench-lite\.json \(promptbench-lite\/v1\)\. Manual import:/);
});

test("styles.css defines @media (max-width: 640px) topbar rules and :focus-visible indicators", () => {
  const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
  assert.match(css, /@media\s*\(max-width:\s*640px\)/);
  assert.match(css, /\.topbar\s*\{[\s\S]*flex-direction:\s*column/);
  assert.match(css, /button:focus-visible/);
  assert.match(css, /input:focus-visible/);
  assert.match(css, /textarea:focus-visible/);
  assert.match(css, /select:focus-visible/);
  assert.match(css, /\.input-invalid:focus-visible/);
});

test("syncVarsJsonWithQuickFill safely handles __proto__ without mutating Object.prototype", () => {
  const keys = extractAllTemplateVars({ promptA: "Hello {{__proto__}}" });
  assert.deepEqual(keys, ["__proto__"]);

  const updated = syncVarsJsonWithQuickFill('{"product":"Aether"}', "__proto__", "safe-val");
  assert.equal(updated.error, null);
  assert.equal(Object.getPrototypeOf(updated.vars), Object.prototype);
  assert.equal(Object.prototype.hasOwnProperty.call(updated.vars, "__proto__"), true);
  assert.equal(Object.getOwnPropertyDescriptor(updated.vars, "__proto__").value, "safe-val");
  assert.equal(updated.json, '{"product":"Aether","__proto__":"safe-val"}');

  const roundTrip = parseVarsInput(updated.json);
  assert.equal(roundTrip.error, null);
  assert.equal(Object.prototype.hasOwnProperty.call(roundTrip.vars, "__proto__"), true);
  assert.equal(interpolate("Hello {{__proto__}}", roundTrip.vars), "Hello safe-val");

  const lite = buildPromptBenchLitePayload({
    promptA: "Hello {{__proto__}}",
    varsInput: updated.json,
    exportedAt: "2026-12-25T00:00:00.000Z"
  });
  assert.equal(lite.error, null);
  assert.equal(lite.payload.format, "promptbench-lite/v1");
  assert.equal(lite.payload.cases[0].prompt, "Hello safe-val");
});
