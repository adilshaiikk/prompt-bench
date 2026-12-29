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
  renderQuickFillInputs,
  composeStructuredPrompt,
  lintPrompt,
  interpolate,
  estimateTokens,
  computeContextBudget,
  computeAllContextBudgets,
  compareHeuristic,
  buildPromptBenchLitePayload,
  getRenderedPromptForVariant,
  copyTextToClipboard,
  hasUnsavedEditorChanges,
  confirmDestructiveAction,
  loadHistory,
  renderHistory,
  downloadFile,
  toMarkdownReport,
  createVersionSnapshot,
  loadVersions,
  saveVersions,
  restoreVersion,
  mapCloudVersionToLocal,
  mapCloudRunToLocal,
  getLocalMigrationPreview,
  runConsentMigration
} = require(path.join(root, "app.js"));
const identity = require(path.join(root, "identityClient.js"));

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

  const preserved = syncVarsJsonWithQuickFill("{bad json", "product", "Nova");
  assert.match(preserved.error, /Malformed JSON/);
  assert.equal(preserved.json, "{bad json");
  assert.equal(preserved.preserved, true);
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

test("renderQuickFillInputs disables inputs and shows actionable warning while JSON is malformed", () => {
  const inputNodes = [];
  const makeClassList = (initial = []) => {
    const set = new Set(initial);
    return {
      add: (c) => set.add(c),
      remove: (c) => set.delete(c),
      contains: (c) => set.has(c)
    };
  };
  const containerEl = { classList: makeClassList(["hidden"]) };
  const warningEl = { textContent: "", classList: makeClassList(["hidden"]) };
  const gridEl = {
    innerHTML: "",
    appendChild(item) {
      if (item && item._input) inputNodes.push(item._input);
    },
    querySelectorAll: () => inputNodes
  };

  globalThis.document = {
    getElementById: (id) => {
      if (id === "var-quick-fill") return containerEl;
      if (id === "var-quick-fill-grid") return gridEl;
      if (id === "var-quick-fill-warning") return warningEl;
      return null;
    },
    createElement: (tag) => {
      const el = {
        tagName: tag.toUpperCase(),
        className: "",
        textContent: "",
        disabled: false,
        value: "",
        attrs: {},
        setAttribute(k, v) { this.attrs[k] = v; },
        getAttribute(k) { return this.attrs[k]; },
        addEventListener() {},
        appendChild(child) {
          if (child.tagName === "INPUT") el._input = child;
        }
      };
      return el;
    }
  };

  try {
    renderQuickFillInputs({
      keys: ["product", "audience"],
      vars: {},
      varsError: "Malformed JSON in variables input."
    });
    assert.equal(containerEl.classList.contains("hidden"), false);
    assert.equal(warningEl.classList.contains("hidden"), false);
    assert.match(warningEl.textContent, /Quick-Fill is disabled/i);
    assert.equal(inputNodes.length, 2);
    assert.equal(inputNodes.every((n) => n.disabled === true), true);

    renderQuickFillInputs({
      keys: ["product", "audience"],
      vars: { product: "AETHER OS", audience: "engineers" },
      varsError: null
    });
    assert.equal(warningEl.classList.contains("hidden"), true);
    assert.equal(inputNodes.every((n) => n.disabled === false), true);
    assert.equal(inputNodes[0].value, "AETHER OS");
    assert.equal(inputNodes[1].value, "engineers");
  } finally {
    delete globalThis.document;
  }
});

test("index.html uses Run Heuristic Check label, PromptBench Lite link, Copy Rendered Prompt buttons, and disabled Clear History", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /id="run-bench-btn"[^>]*>Run Heuristic Check</);
  assert.doesNotMatch(html, /Run A\/B Benchmark/);
  assert.match(html, /https:\/\/promptbench-lite\.amplify\.app\//);
  assert.match(html, /id="copy-rendered-a-btn"[^>]*>Copy Rendered Prompt</);
  assert.match(html, /id="copy-rendered-b-btn"[^>]*>Copy Rendered Prompt</);
  assert.match(html, /id="clear-history-btn"[^>]*disabled/);
  assert.match(html, /id="var-quick-fill-warning"/);
});

test("getRenderedPromptForVariant and copyTextToClipboard cleanly render and copy Variant A/B", async () => {
  const state = {
    varsInput: '{"product":"AETHER OS","audience":"engineers"}',
    systemA: "Be concise.",
    developerA: "Use bullets.",
    promptA: "Pitch {{product}} to {{audience}}.",
    systemB: "",
    developerB: "",
    promptB: ""
  };
  const renderedA = getRenderedPromptForVariant(state, "A");
  assert.equal(renderedA.error, null);
  assert.equal(renderedA.text, "[System]\nBe concise.\n\n[Developer]\nUse bullets.\n\n[User]\nPitch AETHER OS to engineers.");

  const emptyB = getRenderedPromptForVariant(state, "B");
  assert.match(emptyB.error, /Variant B prompt is empty/);

  const badJson = getRenderedPromptForVariant({ ...state, varsInput: "{bad" }, "A");
  assert.match(badJson.error, /Malformed JSON/);

  let copied = null;
  const ok = await copyTextToClipboard(renderedA.text, {
    writeText: async (text) => { copied = text; }
  });
  assert.equal(ok, true);
  assert.equal(copied, renderedA.text);

  const failedNoFallback = await copyTextToClipboard(renderedA.text, {
    writeText: async () => { throw new Error("NotAllowedError"); }
  });
  assert.equal(failedNoFallback, false);

  let execCopied = false;
  const origDoc = globalThis.document;
  globalThis.document = {
    body: {
      appendChild() {}
    },
    createElement: () => ({
      value: "",
      style: {},
      select() {},
      remove() {}
    }),
    execCommand: (cmd) => {
      if (cmd === "copy") {
        execCopied = true;
        return true;
      }
      return false;
    }
  };
  try {
    const fallbackOk = await copyTextToClipboard(renderedA.text, {
      writeText: async () => { throw new Error("NotAllowedError"); }
    });
    assert.equal(fallbackOk, true);
    assert.equal(execCopied, true);
  } finally {
    if (origDoc === undefined) {
      delete globalThis.document;
    } else {
      globalThis.document = origDoc;
    }
  }
});

test("destructive-action guards detect unsaved edits, respect confirm responses, and toggle clear-history-btn", () => {
  const base = {
    varsInput: '{"a":"1"}',
    systemA: "",
    developerA: "",
    promptA: "Hello",
    systemB: "",
    developerB: "",
    promptB: "World"
  };
  assert.equal(hasUnsavedEditorChanges(base, { ...base }), false);
  assert.equal(hasUnsavedEditorChanges({ ...base, promptA: "Edited" }, base), true);

  assert.equal(confirmDestructiveAction("Confirm?", () => false), false);
  assert.equal(confirmDestructiveAction("Confirm?", () => true), true);

  const listEl = { innerHTML: "", children: [], appendChild(el) { this.children.push(el); } };
  const clearBtn = { disabled: false };
  let storedHistory = "[]";
  globalThis.localStorage = { getItem: () => storedHistory };
  globalThis.document = {
    getElementById: (id) => (id === "history-list" ? listEl : id === "clear-history-btn" ? clearBtn : null),
    createElement: () => ({
      className: "",
      innerHTML: "",
      querySelector: () => ({ addEventListener() {} })
    })
  };
  try {
    renderHistory();
    assert.equal(clearBtn.disabled, true);

    storedHistory = JSON.stringify([{ timestamp: "2026-01-01T00:00:00.000Z", scoreA: 80, scoreB: 75, tokensA: 10, tokensB: 12, winner: "Variant A" }]);
    renderHistory();
    assert.equal(clearBtn.disabled, false);
  } finally {
    delete globalThis.localStorage;
    delete globalThis.document;
  }
});

test("styles.css uses white-space: pre-wrap for multiline rendered prompts and README documents Quick-Fill & heuristic check", () => {
  const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  assert.match(css, /\.rendered-prompt\s*\{[\s\S]*white-space:\s*pre-wrap/);
  assert.match(readme, /Variable Quick-Fill/);
  assert.match(readme, /Run Heuristic Check/);
  assert.match(readme, /https:\/\/promptbench-lite\.amplify\.app\//);
});

function createMockStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map
  };
}

test("index.html includes strict CSP meta, Account button, accessible modal, and identityClient.js", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /http-equiv="Content-Security-Policy"/);
  assert.match(html, /script-src 'self'/);
  assert.match(html, /connect-src 'self' https:\/\/\*\.supabase\.co/);
  assert.match(html, /img-src 'self' data: blob: https:\/\/\*\.supabase\.co/);
  assert.match(html, /id="account-btn"/);
  assert.match(html, /id="account-modal"[^>]*role="dialog"[^>]*aria-modal="true"/);
  assert.match(html, /<script src="identityClient\.js"><\/script>/);
});

test("identityClient resolves config from window or meta tags and falls back to local-only mode", () => {
  const unconfigured = identity.resolveIdentityConfig({}, null);
  assert.equal(unconfigured.configured, false);

  const fromWin = identity.resolveIdentityConfig({
    __NVM_IDENTITY_CONFIG__: { supabaseUrl: "https://abc.supabase.co/", supabaseAnonKey: "anon-key-1" }
  }, null);
  assert.equal(fromWin.configured, true);
  assert.equal(fromWin.supabaseUrl, "https://abc.supabase.co");
  assert.equal(fromWin.supabaseAnonKey, "anon-key-1");

  const fromMeta = identity.resolveIdentityConfig({}, {
    querySelector: (sel) => {
      if (sel.includes("nvm-supabase-url")) return { getAttribute: () => "https://meta.supabase.co" };
      if (sel.includes("nvm-supabase-anon-key")) return { getAttribute: () => "anon-key-2" };
      return null;
    }
  });
  assert.equal(fromMeta.configured, true);
  assert.equal(fromMeta.supabaseUrl, "https://meta.supabase.co");
  assert.equal(fromMeta.supabaseAnonKey, "anon-key-2");
});

test("identityClient PKCE S256, ?code= exchange, sessionStorage default vs localStorage opt-in, refresh, and signOut", async () => {
  const sessStore = createMockStorage();
  const localStore = createMockStorage();
  const calls = [];
  let replacedUrl = null;
  let nowMs = 1_700_000_000_000;

  const mockFetch = async (url, opts = {}) => {
    calls.push({ url, opts });
    if (url.includes("/auth/v1/token?grant_type=pkce")) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          access_token: "tok-pkce-1",
          refresh_token: "ref-1",
          expires_in: 3600,
          user: { id: "user-1", email: "ada@example.com" }
        })
      };
    }
    if (url.includes("/auth/v1/token?grant_type=refresh_token")) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          access_token: "tok-refreshed-2",
          refresh_token: "ref-2",
          expires_in: 3600,
          user: { id: "user-1", email: "ada@example.com" }
        })
      };
    }
    if (url.includes("/auth/v1/logout")) {
      return { ok: true, status: 204, text: async () => "" };
    }
    return { ok: false, status: 404, text: async () => "{}" };
  };

  const client = identity.createIdentityClient({
    supabaseUrl: "https://test.supabase.co",
    supabaseAnonKey: "anon-test",
    fetch: mockFetch,
    sessionStorage: sessStore,
    localStorage: localStore,
    history: { replaceState: (_s, _t, u) => { replacedUrl = u; } },
    now: () => nowMs
  });

  // 1. PKCE S256 URL generation (default persist = false)
  const auth = await client.buildOAuthAuthorizeUrl({ provider: "github", redirectTo: "https://app.local/", persist: false });
  assert.match(auth.url, /code_challenge_method=S256/);
  assert.match(auth.url, /code_challenge=[A-Za-z0-9_-]+/);

  // 2. ?code= callback exchange strips code from URL and stores in sessionStorage by default
  const session = await client.handleAuthCallback("https://app.local/?code=authcode123&state=xyz");
  assert.equal(session.access_token, "tok-pkce-1");
  assert.equal(replacedUrl, "/");
  assert.ok(sessStore.getItem(identity.SESSION_KEY));
  assert.equal(localStore.getItem(identity.SESSION_KEY), null);

  // 3. Expired-session recovery via refresh token
  nowMs += 3590 * 1000;
  const nextTok = await client.getAccessToken();
  assert.equal(nextTok, "tok-refreshed-2");

  // 4. Global signOut clears both storages and calls scope=global
  await client.signOut("global");
  assert.equal(sessStore.getItem(identity.SESSION_KEY), null);
  assert.equal(localStore.getItem(identity.SESSION_KEY), null);
  assert.ok(calls.some((c) => c.url.includes("/auth/v1/logout?scope=global")));

  // 5. Explicit persist = true stores in localStorage and restores cleanly
  const client2 = identity.createIdentityClient({
    supabaseUrl: "https://test.supabase.co",
    supabaseAnonKey: "anon-test",
    fetch: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        access_token: "tok-persist",
        refresh_token: "ref-persist",
        expires_in: 3600,
        user: { id: "user-2", email: "grace@example.com" }
      })
    }),
    sessionStorage: sessStore,
    localStorage: localStore,
    now: () => nowMs
  });
  await client2.signInWithPassword({ email: "grace@example.com", password: "pw", persist: true });
  assert.ok(localStore.getItem(identity.SESSION_KEY));
  assert.equal(sessStore.getItem(identity.SESSION_KEY), null);

  const restored = await client2.restoreSession();
  assert.equal(restored.access_token, "tok-persist");
  client.destroy();
  client2.destroy();
});

test("validateAvatarBytes enforces magic-byte validation for PNG/JPEG/WebP and rejects SVG/fake MIME/oversize", () => {
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const jpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const webpBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
  const svgBytes = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

  assert.deepEqual(identity.validateAvatarBytes(pngBytes, "image/png"), {
    valid: true, error: null, mime: "image/png", ext: "png"
  });
  assert.deepEqual(identity.validateAvatarBytes(jpgBytes, "image/jpeg"), {
    valid: true, error: null, mime: "image/jpeg", ext: "jpg"
  });
  assert.deepEqual(identity.validateAvatarBytes(webpBytes, "image/webp"), {
    valid: true, error: null, mime: "image/webp", ext: "webp"
  });

  // Reject SVG even if disguised as image/png
  assert.equal(identity.validateAvatarBytes(svgBytes, "image/svg+xml").valid, false);
  assert.equal(identity.validateAvatarBytes(svgBytes, "image/png").valid, false);

  // Reject mismatched MIME
  assert.equal(identity.validateAvatarBytes(pngBytes, "image/jpeg").valid, false);

  // Reject empty and > 2 MiB
  assert.equal(identity.validateAvatarBytes(new Uint8Array(0), "image/png").valid, false);
  const tooBig = new Uint8Array(identity.MAX_AVATAR_BYTES + 1);
  tooBig.set(pngBytes, 0);
  assert.equal(identity.validateAvatarBytes(tooBig, "image/png").valid, false);
});

test("cloud sync and consent-based migration preserve localStorage on failure and verify before completion", async () => {
  const storage = createMockStorage();
  storage.setItem("promptbench_versions_v1", JSON.stringify([
    { id: "v1", name: "v1", timestamp: "2026-12-25T00:00:00Z", promptA: "A", promptB: "B", varsInput: "{}" }
  ]));
  storage.setItem("promptbench_history_v1", JSON.stringify([
    { id: "r1", timestamp: "2026-12-25T00:00:00Z", winner: "Variant A", scoreA: 80, scoreB: 60, tokensA: 10, tokensB: 8, vars: {} }
  ]));

  const preview = getLocalMigrationPreview(storage);
  assert.equal(preview.versionCount, 1);
  assert.equal(preview.historyCount, 1);

  // 1. Must reject without explicit consent
  await assert.rejects(
    () => runConsentMigration({ client: { migrateLocalBatch: async () => ({ verified: true }) }, consentGiven: false, storage }),
    /consent is required/i
  );

  // 2. Rollback/preservation when cloud RPC or verification fails
  let failMode = true;
  const sessStore = createMockStorage();
  const localStore = createMockStorage();
  const client = identity.createIdentityClient({
    supabaseUrl: "https://test.supabase.co",
    supabaseAnonKey: "anon-test",
    sessionStorage: sessStore,
    localStorage: localStore,
    fetch: async (url) => {
      if (url.includes("/auth/v1/token")) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            access_token: "tok-sync",
            refresh_token: "ref-sync",
            expires_in: 3600,
            user: { id: "user-sync", email: "sync@example.com" }
          })
        };
      }
      if (url.includes("/rest/v1/rpc/migrate_local_batch")) {
        if (failMode) return { ok: false, status: 500, text: async () => JSON.stringify({ message: "DB error" }) };
        return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) };
      }
      if (url.includes("/rest/v1/pb_saved_prompts")) {
        return { ok: true, status: 200, text: async () => JSON.stringify([{ id: "v1", name: "v1" }]) };
      }
      if (url.includes("/rest/v1/pb_heuristic_runs")) {
        return { ok: true, status: 200, text: async () => JSON.stringify([{ id: "r1", winner: "Variant A" }]) };
      }
      return { ok: true, status: 200, text: async () => "[]" };
    }
  });

  await client.signInWithPassword({ email: "sync@example.com", password: "pw" });

  await assert.rejects(
    () => runConsentMigration({ client, consentGiven: true, storage, clearLocalAfterVerify: true }),
    /DB error/
  );
  // localStorage MUST still be intact after failed migration!
  assert.ok(storage.getItem("promptbench_versions_v1"));
  assert.ok(storage.getItem("promptbench_history_v1"));

  // 3. Retry succeeds and verifies cloud persistence
  failMode = false;
  const migrated = await runConsentMigration({ client, consentGiven: true, storage, clearLocalAfterVerify: true });
  assert.equal(migrated.verified, true);
  assert.equal(migrated.migratedVersions, 1);
  assert.equal(migrated.migratedHistory, 1);
  assert.equal(storage.getItem("promptbench_versions_v1"), null);
  assert.equal(storage.getItem("promptbench_history_v1"), null);
  client.destroy();
});

test("Phase 3 identity hardening: resendConfirmation 429, updatePassword/updateEmail, deleteAvatar retry, deleteAccount, and UI controls", async () => {
  const { createIdentityClient } = require("../identityClient.js");
  const mem = () => {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  };
  const ss = mem();
  ss.setItem("nvm_identity_session_v1", JSON.stringify({
    access_token: "tok-pb",
    refresh_token: "ref-pb",
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: "u-pb3", email: "pb3@example.com" }
  }));

  let delCalls = 0;
  let edgeCalled = false;
  const client = createIdentityClient({
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    sessionStorage: ss,
    localStorage: mem(),
    fetch: async (url, init) => {
      if (url.includes("/auth/v1/resend")) {
        return { ok: false, status: 429, text: async () => JSON.stringify({ msg: "rate limit" }) };
      }
      if (url.includes("/auth/v1/user") && init.method === "PUT") {
        return { ok: true, status: 200, text: async () => JSON.stringify({ id: "u-pb3", email: "updated@example.com" }) };
      }
      if (url.includes("/storage/v1/object/list/avatars")) {
        return { ok: true, status: 200, text: async () => JSON.stringify([{ name: "avatar.png" }]) };
      }
      if (url.includes("/storage/v1/object/avatars/") && init.method === "DELETE") {
        delCalls += 1;
        if (delCalls === 1) return { ok: false, status: 500, text: async () => JSON.stringify({ message: "storage 500" }) };
        return { ok: true, status: 200, text: async () => "{}" };
      }
      if (url.includes("/rest/v1/profiles") && init.method === "PATCH") {
        return { ok: true, status: 200, text: async () => "[]" };
      }
      if (url.includes("/functions/v1/delete-account")) {
        edgeCalled = true;
        return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, deletedUserId: "u-pb3" }) };
      }
      return { ok: true, status: 200, text: async () => "{}" };
    }
  });
  await client.restoreSession();

  await assert.rejects(() => client.resendConfirmation("pb3@example.com"), (e) => e.status === 429 && e.retryable === true);
  await client.updatePassword("NewStrongPass123!");
  const emailRes = await client.updateEmail("updated@example.com");
  assert.equal(emailRes.email, "updated@example.com");

  await assert.rejects(() => client.deleteAvatar(), (e) => e.retryable === true && e.stage === "storage_cleanup");
  const delRes = await client.deleteAccount();
  assert.equal(delRes.ok, true);
  assert.equal(edgeCalled, true);
  assert.equal(client.getSession(), null);
  client.destroy();

  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="auth-resend-btn"/);
  assert.match(html, /id="profile-avatar-remove-btn"/);
  assert.match(html, /id="account-update-password-btn"/);
  assert.match(html, /id="account-update-email-btn"/);
  assert.match(html, /id="account-export-btn"/);
  assert.match(html, /id="account-delete-btn"/);
});

test("Phase 4 regression: expired session without refresh token clears storage and emits SESSION_EXPIRED", async () => {
  const sessStore = createMockStorage();
  const localStore = createMockStorage();
  const events = [];
  const nowMs = 1_700_000_000_000;
  const expiredSession = {
    access_token: "tok-expired",
    refresh_token: null,
    expires_at: Math.floor(nowMs / 1000) - 10,
    user: { id: "u-exp", email: "exp@example.com" }
  };
  localStore.setItem(identity.SESSION_KEY, JSON.stringify(expiredSession));

  const client = identity.createIdentityClient({
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    sessionStorage: sessStore,
    localStorage: localStore,
    fetch: async () => { throw new Error("fetch must not be called without refresh_token"); },
    now: () => nowMs
  });
  client.onAuthStateChange((evt, sess) => events.push({ evt, sess }));

  const restored = await client.restoreSession();
  assert.equal(restored, null);
  assert.equal(client.getSession(), null);
  assert.equal(localStore.getItem(identity.SESSION_KEY), null);
  assert.equal(sessStore.getItem(identity.SESSION_KEY), null);
  assert.ok(events.some((e) => e.evt === "SESSION_EXPIRED" && e.sess === null));

  // Re-seed an active session that expires before getAccessToken() runs
  events.length = 0;
  let clock = nowMs;
  const client2 = identity.createIdentityClient({
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    sessionStorage: sessStore,
    localStorage: localStore,
    fetch: async () => { throw new Error("fetch must not be called without refresh_token"); },
    now: () => clock
  });
  sessStore.setItem(identity.SESSION_KEY, JSON.stringify({
    access_token: "tok-soon",
    refresh_token: null,
    expires_at: Math.floor(nowMs / 1000) + 120,
    user: { id: "u-exp2", email: "exp2@example.com" }
  }));
  client2.onAuthStateChange((evt) => events.push(evt));
  assert.ok(await client2.restoreSession());

  clock = nowMs + 100 * 1000; // within REFRESH_MARGIN_SEC (60s)
  const tok = await client2.getAccessToken();
  assert.equal(tok, null);
  assert.equal(sessStore.getItem(identity.SESSION_KEY), null);
  assert.ok(events.includes("SESSION_EXPIRED"));

  client.destroy();
  client2.destroy();
});

test("Phase 4 regression: refresh failure clears session, emits SESSION_EXPIRED, and fails closed", async () => {
  const sessStore = createMockStorage();
  const localStore = createMockStorage();
  const events = [];
  const nowMs = 1_700_000_000_000;

  sessStore.setItem(identity.SESSION_KEY, JSON.stringify({
    access_token: "tok-old",
    refresh_token: "ref-revoked",
    expires_at: Math.floor(nowMs / 1000) - 5,
    user: { id: "u-ref", email: "ref@example.com" }
  }));

  let refreshAttempts = 0;
  const client = identity.createIdentityClient({
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    sessionStorage: sessStore,
    localStorage: localStore,
    fetch: async (url) => {
      if (url.includes("/auth/v1/token?grant_type=refresh_token")) {
        refreshAttempts += 1;
        return {
          ok: false,
          status: 400,
          text: async () => JSON.stringify({ error: "invalid_grant", error_description: "Refresh Token Not Found" })
        };
      }
      return { ok: true, status: 200, text: async () => "{}" };
    },
    now: () => nowMs
  });
  client.onAuthStateChange((evt, sess) => events.push({ evt, sess }));

  const restored = await client.restoreSession();
  assert.equal(restored, null);
  assert.equal(refreshAttempts, 1);
  assert.equal(client.getSession(), null);
  assert.equal(sessStore.getItem(identity.SESSION_KEY), null);
  assert.equal(localStore.getItem(identity.SESSION_KEY), null);
  assert.ok(events.some((e) => e.evt === "SESSION_EXPIRED" && e.sess === null));

  // Direct refreshSession() rejects and stays cleared when called on active session
  let clock = nowMs;
  sessStore.setItem(identity.SESSION_KEY, JSON.stringify({
    access_token: "tok-active",
    refresh_token: "ref-bad",
    expires_at: Math.floor(nowMs / 1000) + 3600,
    user: { id: "u-ref2", email: "ref2@example.com" }
  }));
  events.length = 0;
  const client2 = identity.createIdentityClient({
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    sessionStorage: sessStore,
    localStorage: localStore,
    fetch: async () => ({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ message: "Invalid refresh token" })
    }),
    now: () => clock
  });
  client2.onAuthStateChange((evt) => events.push(evt));
  await client2.restoreSession();
  await assert.rejects(() => client2.refreshSession(), (err) => err.status === 401 && /Invalid refresh token/i.test(err.message));
  assert.equal(client2.getSession(), null);
  assert.equal(sessStore.getItem(identity.SESSION_KEY), null);
  assert.ok(events.includes("SESSION_EXPIRED"));

  client.destroy();
  client2.destroy();
});

test("Phase 4 regression: network failure propagates cleanly on auth/data calls and still clears session on signOut", async () => {
  const sessStore = createMockStorage();
  const localStore = createMockStorage();
  const events = [];
  const nowMs = 1_700_000_000_000;

  const client = identity.createIdentityClient({
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    sessionStorage: sessStore,
    localStorage: localStore,
    fetch: async () => {
      throw new TypeError("Failed to fetch");
    },
    now: () => nowMs
  });
  client.onAuthStateChange((evt) => events.push(evt));

  await assert.rejects(
    () => client.signInWithPassword({ email: "net@example.com", password: "secret" }),
    (err) => err instanceof TypeError && /Failed to fetch/.test(err.message)
  );

  // Restore an expired session during a network outage -> clears session and emits SESSION_EXPIRED
  localStore.setItem(identity.SESSION_KEY, JSON.stringify({
    access_token: "tok-net",
    refresh_token: "ref-net",
    expires_at: Math.floor(nowMs / 1000) - 1,
    user: { id: "u-net", email: "net@example.com" }
  }));
  const restored = await client.restoreSession();
  assert.equal(restored, null);
  assert.equal(localStore.getItem(identity.SESSION_KEY), null);
  assert.ok(events.includes("SESSION_EXPIRED"));

  // signOut clears local session even if remote logout throws a network error
  events.length = 0;
  sessStore.setItem(identity.SESSION_KEY, JSON.stringify({
    access_token: "tok-live",
    refresh_token: "ref-live",
    expires_at: Math.floor(nowMs / 1000) + 3600,
    user: { id: "u-net2", email: "net2@example.com" }
  }));
  await client.restoreSession();
  const out = await client.signOut("global");
  assert.deepEqual(out, { ok: true, scope: "global" });
  assert.equal(client.getSession(), null);
  assert.equal(sessStore.getItem(identity.SESSION_KEY), null);
  assert.ok(events.includes("SIGNED_OUT"));

  client.destroy();
});

test("Phase 4 regression: local-only mode never calls fetch and config.example.js contains no secrets", async () => {
  const sessStore = createMockStorage();
  const localStore = createMockStorage();
  let fetchCalled = false;

  const client = identity.createIdentityClient({
    window: {},
    document: null,
    sessionStorage: sessStore,
    localStorage: localStore,
    fetch: async () => {
      fetchCalled = true;
      throw new Error("Should not call fetch in local-only mode");
    }
  });

  assert.equal(client.isConfigured(), false);
  assert.equal(await client.restoreSession(), null);
  assert.equal(client.getUser(), null);
  await assert.rejects(
    () => client.signInWithPassword({ email: "local@example.com", password: "pw" }),
    /local-only mode/i
  );
  await assert.rejects(
    () => client.buildOAuthAuthorizeUrl({ provider: "github", redirectTo: "https://app.local/" }),
    /local-only mode/i
  );
  await assert.rejects(
    () => client.fetchSavedPrompts("u-local"),
    /local-only mode/i
  );
  const out = await client.signOut("local");
  assert.deepEqual(out, { ok: true, scope: "local" });
  assert.equal(fetchCalled, false);
  client.destroy();

  // Verify config.example.js template has placeholders only and no real secrets
  const cfgPath = path.join(root, "config.example.js");
  assert.ok(fs.existsSync(cfgPath), "config.example.js must exist");
  const cfgText = fs.readFileSync(cfgPath, "utf8");
  assert.match(cfgText, /__NVM_IDENTITY_CONFIG__/);
  assert.match(cfgText, /YOUR_PROJECT_REF\.supabase\.co/);
  assert.match(cfgText, /YOUR_PUBLIC_ANON_KEY/);
  assert.doesNotMatch(cfgText, /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/);
  assert.doesNotMatch(cfgText, /https:\/\/(?!YOUR_PROJECT_REF)[a-z0-9-]+\.supabase\.co/i);

  // Verify index.html uses relative base paths for GitHub Pages (/prompt-bench/)
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /href="styles\.css"/);
  assert.match(html, /src="identityClient\.js"/);
  assert.match(html, /src="app\.js"/);
  assert.doesNotMatch(html, /(?:href|src)="\/(?:styles\.css|identityClient\.js|app\.js)"/);
  assert.doesNotMatch(html, /config\.example\.js/);
});

test("Phase 4 regression: Supabase 503 unavailable, 429 resend limit, deleteAccount failure preserves session, and snapshot_json mappers", async () => {
  const sessStore = createMockStorage();
  const localStore = createMockStorage();
  const nowMs = 1_700_000_000_000;
  sessStore.setItem(identity.SESSION_KEY, JSON.stringify({
    access_token: "tok-avail",
    refresh_token: "ref-avail",
    expires_at: Math.floor(nowMs / 1000) + 3600,
    user: { id: "u-avail", email: "avail@example.com" }
  }));

  const client = identity.createIdentityClient({
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    sessionStorage: sessStore,
    localStorage: localStore,
    fetch: async (url) => {
      if (url.includes("/auth/v1/resend")) {
        return { ok: false, status: 429, text: async () => JSON.stringify({ msg: "over_email_send_rate_limit" }) };
      }
      if (url.includes("/storage/v1/object/list/avatars")) {
        return { ok: true, status: 200, text: async () => "[]" };
      }
      if (url.includes("/rest/v1/profiles")) {
        return { ok: true, status: 200, text: async () => "[]" };
      }
      if (url.includes("/functions/v1/delete-account")) {
        return { ok: false, status: 500, text: async () => JSON.stringify({ message: "Edge function error" }) };
      }
      return { ok: false, status: 503, text: async () => JSON.stringify({ message: "Service Unavailable" }) };
    },
    now: () => nowMs
  });
  await client.restoreSession();

  // Supabase 503 Service Unavailable propagates status cleanly
  await assert.rejects(
    () => client.fetchSavedPrompts("u-avail"),
    (err) => err.status === 503 && /Service Unavailable/i.test(err.message)
  );

  // Email rate-limit (429) surfaces retryable user-facing message
  await assert.rejects(
    () => client.resendConfirmation("avail@example.com"),
    (err) => err.status === 429 && err.retryable === true && /rate limit/i.test(err.message)
  );

  // Failed deleteAccount Edge Function must NOT clear the active session
  await assert.rejects(
    () => client.deleteAccount(),
    (err) => err.status === 500 && /Edge function error/i.test(err.message)
  );
  assert.ok(client.getSession());
  assert.ok(sessStore.getItem(identity.SESSION_KEY));
  client.destroy();

  // Cloud row mappers must unwrap snapshot_json written by identityClient
  const mappedVer = mapCloudVersionToLocal({
    id: "cloud-v1",
    name: "Saved v1",
    created_at: "2026-12-26T00:00:00.000Z",
    snapshot_json: {
      systemA: "Sys A",
      developerA: "Dev A",
      promptA: "Prompt A",
      systemB: "Sys B",
      developerB: "Dev B",
      promptB: "Prompt B",
      varsInput: '{"k":"v"}'
    }
  });
  assert.equal(mappedVer.id, "cloud-v1");
  assert.equal(mappedVer.name, "Saved v1");
  assert.equal(mappedVer.systemA, "Sys A");
  assert.equal(mappedVer.promptB, "Prompt B");
  assert.equal(mappedVer.varsInput, '{"k":"v"}');

  const mappedRun = mapCloudRunToLocal({
    id: "cloud-r1",
    method: "Static Structure & Readability Heuristic (Non-LLM)",
    created_at: "2026-12-26T01:00:00.000Z",
    snapshot_json: {
      scoreA: 82,
      scoreB: 64,
      tokensA: 15,
      tokensB: 11,
      winner: "Variant A",
      vars: { product: "OS" },
      renderedA: "RA",
      renderedB: "RB"
    }
  });
  assert.equal(mappedRun.id, "cloud-r1");
  assert.equal(mappedRun.scoreA, 82);
  assert.equal(mappedRun.scoreB, 64);
  assert.equal(mappedRun.winner, "Variant A");
  assert.deepEqual(mappedRun.vars, { product: "OS" });

  // Verify Phase 4 runtime fixes in app.js (export arg order & confirmDestructiveAction)
  const appSrc = fs.readFileSync(path.join(root, "app.js"), "utf8");
  assert.match(appSrc, /downloadFile\(JSON\.stringify\(payload,\s*null,\s*2\),\s*"promptbench-account-export\.json",\s*"application\/json"\)/);
  assert.doesNotMatch(appSrc, /!\s*confirmFn\s*\(/);
  assert.match(appSrc, /confirmDestructiveAction\("Permanently delete your account/);
});


test("PromptBench signup and password reset normalize HTTP 429 as retryable rate limits", async () => {
  const client = identity.createIdentityClient({
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    sessionStorage: createMockStorage(),
    localStorage: createMockStorage(),
    fetch: async (url) => ({
      ok: false,
      status: 429,
      text: async () => JSON.stringify({ msg: "over_email_send_rate_limit", message: "Too many emails" })
    })
  });

  await assert.rejects(
    () => client.signUp({ email: "test@example.com", password: "not-a-real-password" }),
    (err) => err.status === 429 && err.retryable === true && /rate limit/i.test(err.message)
  );
  await assert.rejects(
    () => client.resetPasswordForEmail("test@example.com"),
    (err) => err.status === 429 && err.retryable === true && /rate limit/i.test(err.message)
  );
  client.destroy();
});
