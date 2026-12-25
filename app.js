const HISTORY_KEY = "promptbench_history_v1";
const VERSIONS_KEY = "promptbench_versions_v1";
const HEURISTIC_LABEL = "Static Structure & Readability Heuristic (Non-LLM)";

const CONTEXT_WINDOWS = [
  { id: "8k", label: "8k", limit: 8192 },
  { id: "32k", label: "32k", limit: 32768 },
  { id: "128k", label: "128k", limit: 128000 },
  { id: "200k", label: "200k", limit: 200000 }
];

const PRESETS = {
  "code-review": {
    vars: { language: "TypeScript", focus: "security and edge cases" },
    systemA: "You are a pragmatic staff software engineer reviewing pull requests.",
    developerA: "Return a concise bulleted list of blockers and suggestions.",
    promptA: "Review this {{language}} diff with a focus on {{focus}}.",
    systemB: "You are a senior {{language}} security auditor.",
    developerB: "Output up to 3 prioritized risk bullets.",
    promptB: "Audit the {{language}} code for {{focus}} and summarize the top 3 risks."
  },
  "executive-summary": {
    vars: { quarter: "Q4", metric: "net revenue retention", audience: "board" },
    systemA: "You prepare crisp financial briefings for executive leadership.",
    developerA: "Format as 3 concise bullet points.",
    promptA: "Write a 3-bullet executive summary for the {{audience}} covering {{quarter}} performance and {{metric}}.",
    systemB: "You are a finance communications advisor.",
    developerB: "Format as one concise paragraph under 90 words.",
    promptB: "Summarize {{quarter}} results for the {{audience}}, highlighting {{metric}}."
  },
  "sql-generator": {
    vars: { dialect: "PostgreSQL", table: "orders", goal: "top 10 customers by revenue" },
    systemA: "You write safe, read-only SQL queries.",
    developerA: "Return valid SQL and a 1-line comment.",
    promptA: "Generate a {{dialect}} query against {{table}} to find {{goal}}.",
    systemB: "You are a database performance engineer.",
    developerB: "Return valid SQL plus 2 bullets on index recommendations.",
    promptB: "Write an optimized {{dialect}} query on {{table}} for {{goal}}."
  }
};

function parseVarsInput(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return { vars: {}, error: null };
  try {
    const parsed = JSON.parse(trimmed);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return { vars: {}, error: "Variables JSON must be an object." };
    }
    return { vars: parsed, error: null };
  } catch {
    return { vars: {}, error: "Malformed JSON in variables input." };
  }
}

function extractTemplateVars(template) {
  const keys = new Set();
  const re = /\{\{(\w+)\}\}/g;
  let match;
  while ((match = re.exec(String(template || ""))) !== null) {
    keys.add(match[1]);
  }
  return Array.from(keys);
}

function extractAllTemplateVars({
  systemA = "",
  developerA = "",
  promptA = "",
  systemB = "",
  developerB = "",
  promptB = ""
} = {}) {
  const keys = new Set();
  for (const field of [systemA, developerA, promptA, systemB, developerB, promptB]) {
    for (const key of extractTemplateVars(field)) {
      keys.add(key);
    }
  }
  return Array.from(keys);
}

function syncVarsJsonWithQuickFill(rawVarsJson, key, value) {
  const { vars, error } = parseVarsInput(rawVarsJson);
  const nextVars = error ? {} : { ...vars };
  Object.defineProperty(nextVars, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true
  });
  return {
    json: JSON.stringify(nextVars),
    vars: nextVars,
    error: null
  };
}

function composeStructuredPrompt({ system = "", developer = "", user = "" } = {}) {
  const sys = String(system || "").trim();
  const dev = String(developer || "").trim();
  const usr = String(user || "");
  if (!sys && !dev) {
    return usr;
  }
  const sections = [];
  if (sys) sections.push(`[System]\n${sys}`);
  if (dev) sections.push(`[Developer]\n${dev}`);
  if (usr.trim()) sections.push(`[User]\n${usr.trim()}`);
  return sections.join("\n\n");
}

function lintSingleVariant(label, combinedText) {
  const issues = [];
  const text = String(combinedText || "")
    .replace(/\[(System|Developer|User)\]\s*/gi, "")
    .replace(/\{\{\w+\}\}/g, " ")
    .trim();
  if (!text) return issues;

  // 1. Ambiguity checks
  const vagueMatches = text.match(/\b(maybe|perhaps|possibly|somehow|somewhat|appropriate|nice|good|things|stuff|etc\.?|as needed|and so on)\b/gi);
  if (vagueMatches && vagueMatches.length > 0) {
    const uniqueVague = Array.from(new Set(vagueMatches.map((m) => m.toLowerCase())));
    issues.push({
      category: "ambiguity",
      variant: label,
      message: `${label} contains ambiguous phrasing (${uniqueVague.join(", ")}); consider specifying measurable criteria.`
    });
  }

  // 2. Conflict checks
  const hasBrevity = /\b(concise|brief|short|1-sentence|one sentence|2-sentence|two sentences)\b/i.test(text);
  const hasExhaustive = /\b(comprehensive|exhaustive|in-depth|detailed essay|lengthy)\b/i.test(text);
  if (hasBrevity && hasExhaustive) {
    issues.push({
      category: "conflict",
      variant: label,
      message: `${label} has conflicting length directives (concise/brief vs comprehensive/exhaustive).`
    });
  }

  const hasJsonOnly = /\b(only\s+json|json\s+only|valid\s+json\s+only|return\s+only\s+json)\b/i.test(text);
  const hasProseOrMd = /\b(markdown|prose|essay|explain\s+in\s+detail|commentary)\b/i.test(text);
  if (hasJsonOnly && hasProseOrMd) {
    issues.push({
      category: "conflict",
      variant: label,
      message: `${label} has conflicting output format directives (JSON-only vs prose/Markdown explanation).`
    });
  }

  const hasNoBullets = /\b(no\s+bullets|without\s+bullet|avoid\s+bullets)\b/i.test(text);
  const hasBullets = /\b(bulleted|bullet\s+points?|bullet\s+list)\b/i.test(text);
  if (hasNoBullets && hasBullets) {
    issues.push({
      category: "conflict",
      variant: label,
      message: `${label} has conflicting formatting directives (bullets requested and prohibited).`
    });
  }

  // 3. Output-format linting
  const hasExplicitFormat = /\b(json|markdown|bullet(?:ed|s)?|list|table|csv|yaml|xml|sql|sentence(?:s)?|paragraph(?:s)?|summary|code|format|schema|step(?:s)?|numbered|line(?:s)?)\b/i.test(text);
  if (!hasExplicitFormat) {
    issues.push({
      category: "output-format",
      variant: label,
      message: `${label} does not specify an explicit output format (e.g., JSON, bullets, sentence count, or SQL).`
    });
  } else if (/\bjson\b/i.test(text)) {
    const withoutTemplateVars = text.replace(/\{\{\w+\}\}/g, "");
    const hasSchemaHint = /\{|\b(schema|keys?|fields?|properties|array|object|example)\b/i.test(withoutTemplateVars);
    if (!hasSchemaHint) {
      issues.push({
        category: "output-format",
        variant: label,
        message: `${label} requests JSON output without specifying expected keys, schema, or example shape.`
      });
    }
  }

  return issues;
}

function lintPrompt({
  promptA = "",
  promptB = "",
  systemA = "",
  developerA = "",
  systemB = "",
  developerB = "",
  vars = {},
  varsError = null
} = {}) {
  const warnings = [];
  const issues = [];
  const addWarning = (category, variant, message) => {
    warnings.push(message);
    issues.push({ category, variant, message });
  };

  if (varsError) addWarning("variables", "global", varsError);

  const combinedA = composeStructuredPrompt({ system: systemA, developer: developerA, user: promptA });
  const combinedB = composeStructuredPrompt({ system: systemB, developer: developerB, user: promptB });

  if (!combinedA.trim()) addWarning("empty", "A", "Variant A prompt is empty.");
  if (!combinedB.trim()) addWarning("empty", "B", "Variant B prompt is empty.");

  const keysA = extractTemplateVars(combinedA);
  const keysB = extractTemplateVars(combinedB);
  const unresolvedA = keysA.filter((k) => !Object.prototype.hasOwnProperty.call(vars, k));
  const unresolvedB = keysB.filter((k) => !Object.prototype.hasOwnProperty.call(vars, k));

  if (unresolvedA.length) {
    addWarning("variables", "A", `Variant A has unresolved variables: ${unresolvedA.map((k) => `{{${k}}}`).join(", ")}.`);
  }
  if (unresolvedB.length) {
    addWarning("variables", "B", `Variant B has unresolved variables: ${unresolvedB.map((k) => `{{${k}}}`).join(", ")}.`);
  }

  const usedKeys = new Set([...keysA, ...keysB]);
  const unusedVars = Object.keys(vars).filter((k) => !usedKeys.has(k));
  if (!varsError && unusedVars.length) {
    addWarning("variables", "global", `Unused variables: ${unusedVars.join(", ")}.`);
  }

  for (const issue of lintSingleVariant("Variant A", combinedA)) {
    addWarning(issue.category, "A", issue.message);
  }
  for (const issue of lintSingleVariant("Variant B", combinedB)) {
    addWarning(issue.category, "B", issue.message);
  }

  return { warnings, issues, unresolvedA, unresolvedB, unusedVars };
}

function interpolate(template, vars) {
  const safeTemplate = String(template ?? "");
  if (!vars || typeof vars !== "object") return safeTemplate;
  return safeTemplate.replace(/\{\{(\w+)\}\}/g, (_, k) =>
    Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : `{{${k}}}`
  );
}

function estimateTokens(text) {
  const cleaned = String(text || "").replace(/\[(System|Developer|User)\]\s*/gi, "").trim();
  if (!cleaned) return 0;
  const cjkMatches = cleaned.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || [];
  const nonCjk = cleaned.replace(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g, " ").trim();
  const words = nonCjk ? nonCjk.split(/\s+/).filter(Boolean) : [];
  let nonCjkTokens = 0;
  for (const w of words) {
    nonCjkTokens += w.length > 12 ? Math.ceil(w.length / 4) : 1.3;
  }
  return Math.ceil(cjkMatches.length * 1.5 + nonCjkTokens);
}

function computeContextBudget(tokens, limit) {
  const safeTokens = Math.max(0, Number(tokens) || 0);
  const safeLimit = Math.max(1, Number(limit) || 1);
  const rawPercent = (safeTokens / safeLimit) * 100;
  const percent = Math.round(rawPercent * 10) / 10;
  const remaining = safeLimit - safeTokens;
  const status = safeTokens > safeLimit ? "over" : rawPercent >= 75 ? "warning" : "ok";
  return { tokens: safeTokens, limit: safeLimit, percent, remaining, status };
}

function computeAllContextBudgets(tokens) {
  return CONTEXT_WINDOWS.map((win) => ({
    ...win,
    ...computeContextBudget(tokens, win.limit)
  }));
}

function scorePromptHeuristic(rendered) {
  const words = String(rendered || "").trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) return 0;
  const hasConstraint = /\d+|concise|bullet|json|summary|schema|table|markdown|sql/i.test(rendered) ? 1 : 0;
  const clarity = Math.min(1, words / 18) * 0.6 + hasConstraint * 0.4;
  return Math.round(clarity * 100);
}

function compareHeuristic(scoreA, scoreB) {
  if (scoreA === scoreB) return "Tie";
  return scoreA > scoreB ? "Variant A" : "Variant B";
}

function buildPromptBenchLitePayload({
  promptA = "",
  promptB = "",
  systemA = "",
  developerA = "",
  systemB = "",
  developerB = "",
  varsInput = "",
  lastReport = null,
  exportedAt = new Date().toISOString()
} = {}) {
  const { vars, error } = parseVarsInput(varsInput);
  if (error) {
    return { payload: null, error };
  }

  const variants = [
    { id: "variant-a", tag: "variant-a", system: systemA, developer: developerA, user: promptA },
    { id: "variant-b", tag: "variant-b", system: systemB, developer: developerB, user: promptB }
  ];

  const cases = [];
  for (const variant of variants) {
    const rawPrompt = composeStructuredPrompt({
      system: variant.system,
      developer: variant.developer,
      user: variant.user
    });
    if (!rawPrompt.trim()) continue;
    const prompt = interpolate(rawPrompt, vars);
    if (/\{\{\w+\}\}/.test(prompt)) {
      return {
        payload: null,
        error: `Resolve all {{variables}} in ${variant.id} before exporting to PromptBench Lite.`
      };
    }
    cases.push({
      id: variant.id,
      prompt,
      rawPrompt,
      messages: {
        system: String(variant.system || ""),
        developer: String(variant.developer || ""),
        user: String(variant.user || "")
      },
      checks: {},
      tags: ["promptbench", variant.tag]
    });
  }

  if (!cases.length) {
    return {
      payload: null,
      error: "Add at least one non-empty prompt before exporting for PromptBench Lite."
    };
  }

  return {
    payload: {
      format: "promptbench-lite/v1",
      version: 1,
      exportedAt,
      variables: vars,
      cases,
      lastReport: lastReport || null
    },
    error: null
  };
}

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item) => item && typeof item === "object" && !Array.isArray(item))
      : [];
  } catch {
    return [];
  }
}

function saveHistory(history) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 20)));
    return true;
  } catch (err) {
    if (err && err.name === "QuotaExceededError" && typeof document !== "undefined") {
      const errEl = document.getElementById("vars-error");
      if (errEl) {
        errEl.textContent = "Storage quota exceeded; could not save run history.";
        errEl.classList.remove("hidden");
      }
    }
    return false;
  }
}

function createVersionSnapshot({
  name,
  promptA,
  promptB,
  systemA = "",
  developerA = "",
  systemB = "",
  developerB = "",
  varsInput,
  timestamp = new Date().toISOString()
}) {
  const cleanName = String(name || "").trim() || `Version ${new Date(timestamp).toLocaleTimeString()}`;
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: cleanName,
    timestamp,
    systemA: String(systemA || ""),
    developerA: String(developerA || ""),
    promptA: String(promptA || ""),
    systemB: String(systemB || ""),
    developerB: String(developerB || ""),
    promptB: String(promptB || ""),
    varsInput: String(varsInput || "")
  };
}

function loadVersions(storage = typeof localStorage !== "undefined" ? localStorage : null) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(VERSIONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item) => item && typeof item === "object" && !Array.isArray(item))
      : [];
  } catch {
    return [];
  }
}

function saveVersions(versions, storage = typeof localStorage !== "undefined" ? localStorage : null) {
  if (!storage) return false;
  try {
    storage.setItem(VERSIONS_KEY, JSON.stringify(versions.slice(0, 30)));
    return true;
  } catch (err) {
    if (err && err.name === "QuotaExceededError" && typeof document !== "undefined") {
      const errEl = document.getElementById("vars-error");
      if (errEl) {
        errEl.textContent = "Storage quota exceeded; could not save version.";
        errEl.classList.remove("hidden");
      }
    }
    return false;
  }
}

function restoreVersion(versions, id) {
  return (Array.isArray(versions) ? versions : []).find((v) => v.id === id) || null;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderBudgetMeter(el, tokens, selectedLimit) {
  if (!el) return;
  const tiers = computeAllContextBudgets(tokens);
  const active = tiers.find((t) => t.limit === selectedLimit) || tiers[2];
  const barWidth = Math.min(100, active.percent);
  const tiersHtml = tiers
    .map(
      (t) =>
        `<span class="budget-tier ${t.limit === active.limit ? "active" : ""} ${t.status}">${escapeHtml(t.label)}: ${escapeHtml(t.percent)}%</span>`
    )
    .join("");
  el.innerHTML = `
    <div class="budget-bar-track" aria-label="Context budget usage ${escapeHtml(active.percent)}% of ${escapeHtml(active.label)}">
      <div class="budget-bar-fill ${active.status}" style="width: ${barWidth}%"></div>
    </div>
    <div class="budget-tiers">${tiersHtml}</div>
  `;
}

function getEditorState() {
  return {
    varsInput: document.getElementById("vars-input").value,
    systemA: document.getElementById("system-a").value,
    developerA: document.getElementById("developer-a").value,
    promptA: document.getElementById("prompt-a").value,
    systemB: document.getElementById("system-b").value,
    developerB: document.getElementById("developer-b").value,
    promptB: document.getElementById("prompt-b").value
  };
}

function setVarsValidationUI(error) {
  const inputEl = document.getElementById("vars-input");
  const errorEl = document.getElementById("vars-error");
  if (!inputEl || !errorEl) return;
  if (error) {
    inputEl.classList.add("input-invalid");
    inputEl.setAttribute("aria-invalid", "true");
    errorEl.textContent = error;
    errorEl.classList.remove("hidden");
  } else {
    inputEl.classList.remove("input-invalid");
    inputEl.removeAttribute("aria-invalid");
    errorEl.textContent = "";
    errorEl.classList.add("hidden");
  }
}

function showExportFeedback(message, variant = "warn") {
  const el = document.getElementById("export-feedback");
  if (!el) return;
  if (!message) {
    el.textContent = "";
    el.classList.remove("export-feedback--info");
    el.classList.add("hidden");
    return;
  }
  el.textContent = message;
  if (variant === "info") {
    el.classList.add("export-feedback--info");
  } else {
    el.classList.remove("export-feedback--info");
  }
  el.classList.remove("hidden");
}

let onQuickFillInputCallback = null;

function renderQuickFillInputs({ keys = [], vars = {}, varsError = null, onQuickFillChange = null } = {}) {
  const containerEl = document.getElementById("var-quick-fill");
  const gridEl = document.getElementById("var-quick-fill-grid");
  if (!containerEl || !gridEl) return;

  if (!keys.length) {
    containerEl.classList.add("hidden");
    gridEl.innerHTML = "";
    return;
  }

  containerEl.classList.remove("hidden");
  const existingInputs = Array.from(gridEl.querySelectorAll("input[data-var-key]"));
  const existingKeys = existingInputs.map((el) => el.getAttribute("data-var-key"));
  const sameKeys =
    existingKeys.length === keys.length && existingKeys.every((key, idx) => key === keys[idx]);

  if (sameKeys) {
    if (!varsError) {
      for (const inputEl of existingInputs) {
        if (typeof document !== "undefined" && document.activeElement === inputEl) continue;
        const key = inputEl.getAttribute("data-var-key");
        const nextVal = Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : "";
        if (inputEl.value !== nextVal) {
          inputEl.value = nextVal;
        }
      }
    }
    return;
  }

  gridEl.innerHTML = "";
  for (const key of keys) {
    const item = document.createElement("div");
    item.className = "var-quick-fill-item";

    const label = document.createElement("label");
    const inputId = `var-qf-${key}`;
    label.htmlFor = inputId;
    label.textContent = `{{${key}}}`;

    const input = document.createElement("input");
    input.type = "text";
    input.id = inputId;
    input.setAttribute("data-var-key", key);
    input.placeholder = `Value for ${key}`;
    input.value = !varsError && Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : "";
    input.addEventListener("input", () => {
      if (onQuickFillChange) {
        onQuickFillChange(key, input.value);
      }
    });

    item.appendChild(label);
    item.appendChild(input);
    gridEl.appendChild(item);
  }
}

function updateCounts() {
  const state = getEditorState();
  const { vars, error } = parseVarsInput(state.varsInput);
  setVarsValidationUI(error);

  const detectedKeys = extractAllTemplateVars(state);
  renderQuickFillInputs({
    keys: detectedKeys,
    vars,
    varsError: error,
    onQuickFillChange: (key, value) => {
      const varsEl = document.getElementById("vars-input");
      if (!varsEl) return;
      const synced = syncVarsJsonWithQuickFill(varsEl.value, key, value);
      varsEl.value = synced.json;
      if (onQuickFillInputCallback) {
        onQuickFillInputCallback();
      } else {
        showExportFeedback("");
        updateCounts();
      }
    }
  });

  const combinedA = interpolate(
    composeStructuredPrompt({ system: state.systemA, developer: state.developerA, user: state.promptA }),
    vars
  );
  const combinedB = interpolate(
    composeStructuredPrompt({ system: state.systemB, developer: state.developerB, user: state.promptB }),
    vars
  );
  const tokensA = estimateTokens(combinedA);
  const tokensB = estimateTokens(combinedB);
  const selectedLimit = Number(document.getElementById("context-window-select")?.value || 128000);

  document.getElementById("meta-a").textContent = `Est. Tokens: ${tokensA}`;
  document.getElementById("meta-b").textContent = `Est. Tokens: ${tokensB}`;
  renderBudgetMeter(document.getElementById("budget-a"), tokensA, selectedLimit);
  renderBudgetMeter(document.getElementById("budget-b"), tokensB, selectedLimit);

  const lint = lintPrompt({ ...state, vars, varsError: error });
  const lintEl = document.getElementById("live-lint");
  if (lintEl) {
    if (lint.warnings.length) {
      lintEl.classList.remove("hidden");
      lintEl.innerHTML = `
        <h3>Prompt Lint Diagnostics</h3>
        <div class="lint-warnings" role="alert">
          <ul>${lint.warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>
        </div>
      `;
    } else {
      lintEl.classList.add("hidden");
      lintEl.innerHTML = "";
    }
  }

  const liteBtn = document.getElementById("export-lite-btn");
  if (liteBtn) {
    const hasContent = Boolean(combinedA.trim() || combinedB.trim());
    liteBtn.disabled = !hasContent;
    liteBtn.title = hasContent ? "" : "Add at least one prompt before exporting";
  }
}

function renderResults(report) {
  const el = document.getElementById("bench-results");
  el.classList.remove("hidden");
  const warningsHtml =
    report.warnings && report.warnings.length
      ? `<div class="lint-warnings" role="alert"><strong>Lint Warnings</strong><ul>${report.warnings
          .map((w) => `<li>${escapeHtml(w)}</li>`)
          .join("")}</ul></div>`
      : "";
  const comparison = report.winner || compareHeuristic(report.scoreA, report.scoreB);
  el.innerHTML = `
    <h3>${escapeHtml(HEURISTIC_LABEL)} — Result: ${escapeHtml(comparison)}</h3>
    <div class="heuristic-note">Deterministic surface-level structure &amp; readability check (non-LLM). Not a semantic quality benchmark.</div>
    ${warningsHtml}
    <div class="row"><span>Variant A Heuristic / Est. Tokens</span><strong>${escapeHtml(report.scoreA)}/100 (${escapeHtml(report.tokensA)} tok)</strong></div>
    <div class="row"><span>Variant B Heuristic / Est. Tokens</span><strong>${escapeHtml(report.scoreB)}/100 (${escapeHtml(report.tokensB)} tok)</strong></div>
    <div class="row"><span>Rendered A</span><span>${escapeHtml(report.renderedA)}</span></div>
    <div class="row"><span>Rendered B</span><span>${escapeHtml(report.renderedB)}</span></div>
  `;
}

function renderHistory(onLoadItem) {
  const listEl = document.getElementById("history-list");
  const history = loadHistory();
  if (!history.length) {
    listEl.innerHTML = `<div class="meta">No benchmark runs saved yet.</div>`;
    return;
  }

  listEl.innerHTML = "";
  history.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "history-item";
    const timeLabel = new Date(item.timestamp).toLocaleString();
    const comparison = item.winner || compareHeuristic(item.scoreA, item.scoreB);
    row.innerHTML = `
      <div>
        <strong>${escapeHtml(comparison)}</strong>
        <span class="history-meta"> — Heuristic A: ${escapeHtml(item.scoreA)}/100 (${escapeHtml(item.tokensA)} tok) | B: ${escapeHtml(item.scoreB)}/100 (${escapeHtml(item.tokensB)} tok) · ${escapeHtml(timeLabel)}</span>
      </div>
      <button class="btn-ghost btn-sm" data-index="${index}">Load</button>
    `;
    row.querySelector("button").addEventListener("click", () => {
      document.getElementById("vars-input").value = JSON.stringify(item.vars || {});
      document.getElementById("system-a").value = item.systemA || "";
      document.getElementById("developer-a").value = item.developerA || "";
      document.getElementById("prompt-a").value = item.promptA || "";
      document.getElementById("system-b").value = item.systemB || "";
      document.getElementById("developer-b").value = item.developerB || "";
      document.getElementById("prompt-b").value = item.promptB || "";
      if (onLoadItem) onLoadItem(item);
      updateCounts();
      renderResults(item);
    });
    listEl.appendChild(row);
  });
}

function renderVersions(onRestoreItem) {
  const listEl = document.getElementById("version-list");
  if (!listEl) return;
  const versions = loadVersions();
  if (!versions.length) {
    listEl.innerHTML = `<div class="meta">No saved versions yet.</div>`;
    return;
  }

  listEl.innerHTML = "";
  versions.forEach((ver) => {
    const row = document.createElement("div");
    row.className = "history-item";
    const timeLabel = new Date(ver.timestamp).toLocaleString();
    row.innerHTML = `
      <div>
        <strong>${escapeHtml(ver.name)}</strong>
        <span class="history-meta"> · ${escapeHtml(timeLabel)}</span>
      </div>
      <button class="btn-ghost btn-sm" data-version-id="${escapeHtml(ver.id)}">Restore</button>
    `;
    row.querySelector("button").addEventListener("click", () => {
      const target = restoreVersion(loadVersions(), ver.id);
      if (!target) return;
      document.getElementById("vars-input").value = target.varsInput;
      document.getElementById("system-a").value = target.systemA || "";
      document.getElementById("developer-a").value = target.developerA || "";
      document.getElementById("prompt-a").value = target.promptA;
      document.getElementById("system-b").value = target.systemB || "";
      document.getElementById("developer-b").value = target.developerB || "";
      document.getElementById("prompt-b").value = target.promptB;
      if (onRestoreItem) onRestoreItem(target);
      updateCounts();
    });
    listEl.appendChild(row);
  });
}

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  try {
    a.click();
  } finally {
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function toMarkdownReport(report) {
  const comparison = report.winner || compareHeuristic(report.scoreA, report.scoreB);
  return [
    "# PromptBench A/B Heuristic Report",
    "",
    `- **Method:** ${HEURISTIC_LABEL}`,
    `- **Timestamp:** ${report.timestamp}`,
    `- **Heuristic Comparison:** ${comparison}`,
    `- **Variant A:** ${report.scoreA}/100 (${report.tokensA} est. tokens)`,
    `- **Variant B:** ${report.scoreB}/100 (${report.tokensB} est. tokens)`,
    "",
    "## Template Variables",
    "```json",
    JSON.stringify(report.vars, null, 2),
    "```",
    "",
    "## Rendered Variant A",
    report.renderedA,
    "",
    "## Rendered Variant B",
    report.renderedB,
    ""
  ].join("\n");
}

if (typeof document !== "undefined") {
  let lastReport = null;

  const syncReportExportButtons = () => {
    const hasReport = Boolean(lastReport);
    const exportBtn = document.getElementById("export-btn");
    const exportMdBtn = document.getElementById("export-md-btn");
    if (exportBtn) {
      exportBtn.disabled = !hasReport;
      exportBtn.title = hasReport ? "" : "Run an A/B benchmark first";
    }
    if (exportMdBtn) {
      exportMdBtn.disabled = !hasReport;
      exportMdBtn.title = hasReport ? "" : "Run an A/B benchmark first";
    }
  };

  const resetStaleReport = () => {
    lastReport = null;
    const resEl = document.getElementById("bench-results");
    if (resEl) {
      resEl.innerHTML = "";
      resEl.classList.add("hidden");
    }
    syncReportExportButtons();
  };

  onQuickFillInputCallback = () => {
    showExportFeedback("");
    resetStaleReport();
    updateCounts();
  };

  for (const id of ["vars-input", "system-a", "developer-a", "prompt-a", "system-b", "developer-b", "prompt-b"]) {
    document.getElementById(id).addEventListener("input", () => {
      showExportFeedback("");
      resetStaleReport();
      updateCounts();
    });
  }

  document.getElementById("context-window-select").addEventListener("change", updateCounts);

  document.getElementById("preset-select").addEventListener("change", (e) => {
    const preset = PRESETS[e.target.value];
    if (!preset) return;
    document.getElementById("vars-input").value = JSON.stringify(preset.vars);
    document.getElementById("system-a").value = preset.systemA || "";
    document.getElementById("developer-a").value = preset.developerA || "";
    document.getElementById("prompt-a").value = preset.promptA;
    document.getElementById("system-b").value = preset.systemB || "";
    document.getElementById("developer-b").value = preset.developerB || "";
    document.getElementById("prompt-b").value = preset.promptB;
    showExportFeedback("");
    resetStaleReport();
    updateCounts();
  });

  document.getElementById("run-bench-btn").addEventListener("click", () => {
    const state = getEditorState();
    const { vars, error: varsError } = parseVarsInput(state.varsInput);
    const rawA = composeStructuredPrompt({ system: state.systemA, developer: state.developerA, user: state.promptA });
    const rawB = composeStructuredPrompt({ system: state.systemB, developer: state.developerB, user: state.promptB });
    if (varsError || (!rawA.trim() && !rawB.trim())) {
      const msg = varsError || "Enter at least one prompt before running the benchmark.";
      showExportFeedback(msg);
      const resEl = document.getElementById("bench-results");
      if (resEl) {
        resEl.classList.remove("hidden");
        resEl.innerHTML = `<div class="lint-warnings" role="alert">${escapeHtml(msg)}</div>`;
      }
      return;
    }
    const lint = lintPrompt({ ...state, vars, varsError });
    const renderedA = interpolate(rawA, vars);
    const renderedB = interpolate(rawB, vars);
    const scoreA = scorePromptHeuristic(renderedA);
    const scoreB = scorePromptHeuristic(renderedB);
    const tokensA = estimateTokens(renderedA);
    const tokensB = estimateTokens(renderedB);
    const winner = compareHeuristic(scoreA, scoreB);

    lastReport = {
      method: HEURISTIC_LABEL,
      timestamp: new Date().toISOString(),
      vars,
      systemA: state.systemA,
      developerA: state.developerA,
      promptA: state.promptA,
      systemB: state.systemB,
      developerB: state.developerB,
      promptB: state.promptB,
      renderedA,
      renderedB,
      scoreA,
      scoreB,
      tokensA,
      tokensB,
      winner,
      warnings: lint.warnings
    };

    showExportFeedback("");
    syncReportExportButtons();
    renderResults(lastReport);
    const history = loadHistory();
    history.unshift(lastReport);
    saveHistory(history);
    renderHistory((loaded) => {
      lastReport = loaded;
      syncReportExportButtons();
    });
  });

  document.getElementById("clear-history-btn").addEventListener("click", () => {
    localStorage.removeItem(HISTORY_KEY);
    resetStaleReport();
    renderHistory((loaded) => {
      lastReport = loaded;
      syncReportExportButtons();
    });
  });

  document.getElementById("export-btn").addEventListener("click", () => {
    if (!lastReport) {
      showExportFeedback("Run an A/B benchmark first before exporting JSON.");
      return;
    }
    showExportFeedback("");
    downloadFile(JSON.stringify(lastReport, null, 2), "promptbench-report.json", "application/json");
  });

  document.getElementById("export-lite-btn").addEventListener("click", () => {
    const state = getEditorState();
    const { payload, error } = buildPromptBenchLitePayload({
      ...state,
      lastReport
    });
    if (error || !payload) {
      showExportFeedback(error || "Nothing to export for PromptBench Lite.");
      return;
    }
    showExportFeedback(
      "Exported promptbench-lite.json (promptbench-lite/v1). Manual import: open PromptBench Lite and load promptbench-lite.json.",
      "info"
    );
    downloadFile(JSON.stringify(payload, null, 2), "promptbench-lite.json", "application/json");
  });

  document.getElementById("export-md-btn").addEventListener("click", () => {
    if (!lastReport) {
      showExportFeedback("Run an A/B benchmark first before exporting Markdown.");
      return;
    }
    showExportFeedback("");
    downloadFile(toMarkdownReport(lastReport), "promptbench-report.md", "text/markdown");
  });

  document.getElementById("save-version-btn").addEventListener("click", () => {
    const nameInput = document.getElementById("version-name-input");
    const state = getEditorState();
    const snapshot = createVersionSnapshot({
      name: nameInput.value,
      ...state
    });
    const versions = loadVersions();
    versions.unshift(snapshot);
    saveVersions(versions);
    nameInput.value = "";
    renderVersions(() => {
      showExportFeedback("");
      resetStaleReport();
    });
  });

  syncReportExportButtons();
  updateCounts();
  renderHistory((loaded) => {
    lastReport = loaded;
    syncReportExportButtons();
  });
  renderVersions(() => {
    showExportFeedback("");
    resetStaleReport();
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    HEURISTIC_LABEL,
    CONTEXT_WINDOWS,
    parseVarsInput,
    extractTemplateVars,
    extractAllTemplateVars,
    syncVarsJsonWithQuickFill,
    renderQuickFillInputs,
    composeStructuredPrompt,
    lintPrompt,
    interpolate,
    estimateTokens,
    computeContextBudget,
    computeAllContextBudgets,
    scorePrompt: scorePromptHeuristic,
    scorePromptHeuristic,
    compareHeuristic,
    buildPromptBenchLitePayload,
    escapeHtml,
    loadHistory,
    renderHistory,
    downloadFile,
    toMarkdownReport,
    createVersionSnapshot,
    loadVersions,
    saveVersions,
    restoreVersion
  };
}
