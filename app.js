const HISTORY_KEY = "promptbench_history_v1";
const VERSIONS_KEY = "promptbench_versions_v1";

const PRESETS = {
  "code-review": {
    vars: { language: "TypeScript", focus: "security and edge cases" },
    promptA: "Review this {{language}} diff with a focus on {{focus}}. Return a concise bulleted list of blockers and suggestions.",
    promptB: "Act as a senior {{language}} engineer. Audit the code for {{focus}} and summarize the top 3 risks."
  },
  "executive-summary": {
    vars: { quarter: "Q4", metric: "net revenue retention", audience: "board" },
    promptA: "Write a 3-bullet executive summary for the {{audience}} covering {{quarter}} performance and {{metric}}.",
    promptB: "Summarize {{quarter}} results for the {{audience}} in a concise paragraph, highlighting {{metric}}."
  },
  "sql-generator": {
    vars: { dialect: "PostgreSQL", table: "orders", goal: "top 10 customers by revenue" },
    promptA: "Generate a {{dialect}} query against {{table}} to find {{goal}}. Include only valid SQL and a 1-line comment.",
    promptB: "Write an optimized {{dialect}} query on {{table}} for {{goal}} and explain any index recommendations in 2 bullets."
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

function lintPrompt({ promptA, promptB, vars = {}, varsError = null }) {
  const warnings = [];
  if (varsError) warnings.push(varsError);
  if (!String(promptA || "").trim()) warnings.push("Variant A prompt is empty.");
  if (!String(promptB || "").trim()) warnings.push("Variant B prompt is empty.");

  const keysA = extractTemplateVars(promptA);
  const keysB = extractTemplateVars(promptB);
  const unresolvedA = keysA.filter((k) => !Object.prototype.hasOwnProperty.call(vars, k));
  const unresolvedB = keysB.filter((k) => !Object.prototype.hasOwnProperty.call(vars, k));

  if (unresolvedA.length) {
    warnings.push(`Variant A has unresolved variables: ${unresolvedA.map((k) => `{{${k}}}`).join(", ")}.`);
  }
  if (unresolvedB.length) {
    warnings.push(`Variant B has unresolved variables: ${unresolvedB.map((k) => `{{${k}}}`).join(", ")}.`);
  }

  const usedKeys = new Set([...keysA, ...keysB]);
  const unusedVars = Object.keys(vars).filter((k) => !usedKeys.has(k));
  if (!varsError && unusedVars.length) {
    warnings.push(`Unused variables: ${unusedVars.join(", ")}.`);
  }

  return { warnings, unresolvedA, unresolvedB, unusedVars };
}

function interpolate(template, vars) {
  return String(template).replace(/\{\{(\w+)\}\}/g, (_, k) =>
    Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : `{{${k}}}`
  );
}

function estimateTokens(text) {
  return Math.max(1, Math.ceil(text.trim().split(/\s+/).filter(Boolean).length * 1.3));
}

function scorePrompt(rendered) {
  const words = rendered.trim().split(/\s+/).filter(Boolean).length;
  const hasConstraint = /\d+|concise|bullet|json|summary/i.test(rendered) ? 1 : 0;
  const clarity = Math.min(1, words / 18) * 0.6 + hasConstraint * 0.4;
  return Math.round(clarity * 100);
}

function updateCounts() {
  document.getElementById("meta-a").textContent = `Est. Tokens: ${estimateTokens(document.getElementById("prompt-a").value)}`;
  document.getElementById("meta-b").textContent = `Est. Tokens: ${estimateTokens(document.getElementById("prompt-b").value)}`;
}

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveHistory(history) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 20)));
  } catch {
    // Ignore storage quota errors
  }
}

function createVersionSnapshot({ name, promptA, promptB, varsInput, timestamp = new Date().toISOString() }) {
  const cleanName = String(name || "").trim() || `Version ${new Date(timestamp).toLocaleTimeString()}`;
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: cleanName,
    timestamp,
    promptA: String(promptA || ""),
    promptB: String(promptB || ""),
    varsInput: String(varsInput || "")
  };
}

function loadVersions(storage = typeof localStorage !== "undefined" ? localStorage : null) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(VERSIONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveVersions(versions, storage = typeof localStorage !== "undefined" ? localStorage : null) {
  if (!storage) return;
  try {
    storage.setItem(VERSIONS_KEY, JSON.stringify(versions.slice(0, 30)));
  } catch {
    // Ignore storage quota errors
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

function renderResults(report) {
  const el = document.getElementById("bench-results");
  el.classList.remove("hidden");
  const warningsHtml =
    report.warnings && report.warnings.length
      ? `<div class="lint-warnings" role="alert"><strong>Lint Warnings</strong><ul>${report.warnings
          .map((w) => `<li>${escapeHtml(w)}</li>`)
          .join("")}</ul></div>`
      : "";
  el.innerHTML = `
    <h3>Benchmark Result — Winner: ${escapeHtml(report.winner)}</h3>
    ${warningsHtml}
    <div class="row"><span>Variant A Score / Tokens</span><strong>${report.scoreA}/100 (${report.tokensA} tok)</strong></div>
    <div class="row"><span>Variant B Score / Tokens</span><strong>${report.scoreB}/100 (${report.tokensB} tok)</strong></div>
    <div class="row"><span>Rendered A</span><span>${escapeHtml(report.renderedA)}</span></div>
    <div class="row"><span>Rendered B</span><span>${escapeHtml(report.renderedB)}</span></div>
  `;
}

function renderHistory() {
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
    row.innerHTML = `
      <div>
        <strong>${item.winner}</strong>
        <span class="history-meta"> — A: ${item.scoreA}/100 (${item.tokensA} tok) | B: ${item.scoreB}/100 (${item.tokensB} tok) · ${timeLabel}</span>
      </div>
      <button class="btn-ghost btn-sm" data-index="${index}">Load</button>
    `;
    row.querySelector("button").addEventListener("click", () => {
      document.getElementById("vars-input").value = JSON.stringify(item.vars);
      document.getElementById("prompt-a").value = item.promptA;
      document.getElementById("prompt-b").value = item.promptB;
      lastReport = item;
      updateCounts();
      renderResults(item);
    });
    listEl.appendChild(row);
  });
}

function renderVersions() {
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
      document.getElementById("prompt-a").value = target.promptA;
      document.getElementById("prompt-b").value = target.promptB;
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
  a.click();
  URL.revokeObjectURL(url);
}

function toMarkdownReport(report) {
  return [
    "# PromptBench A/B Benchmark Report",
    "",
    `- **Timestamp:** ${report.timestamp}`,
    `- **Winner:** ${report.winner}`,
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
  document.getElementById("prompt-a").addEventListener("input", updateCounts);
document.getElementById("prompt-b").addEventListener("input", updateCounts);

document.getElementById("preset-select").addEventListener("change", (e) => {
  const preset = PRESETS[e.target.value];
  if (!preset) return;
  document.getElementById("vars-input").value = JSON.stringify(preset.vars);
  document.getElementById("prompt-a").value = preset.promptA;
  document.getElementById("prompt-b").value = preset.promptB;
  updateCounts();
});

let lastReport = null;

  document.getElementById("run-bench-btn").addEventListener("click", () => {
    const { vars, error: varsError } = parseVarsInput(document.getElementById("vars-input").value);
    const promptA = document.getElementById("prompt-a").value;
    const promptB = document.getElementById("prompt-b").value;
    const lint = lintPrompt({ promptA, promptB, vars, varsError });
    const renderedA = interpolate(promptA, vars);
    const renderedB = interpolate(promptB, vars);
    const scoreA = scorePrompt(renderedA);
    const scoreB = scorePrompt(renderedB);
    const tokensA = estimateTokens(renderedA);
    const tokensB = estimateTokens(renderedB);
    const winner = scoreA >= scoreB ? "Variant A" : "Variant B";

    lastReport = {
      timestamp: new Date().toISOString(),
      vars,
      promptA,
      promptB,
      renderedA,
      renderedB,
      scoreA,
      scoreB,
      tokensA,
      tokensB,
      winner,
      warnings: lint.warnings
    };

    renderResults(lastReport);
    const history = loadHistory();
    history.unshift(lastReport);
    saveHistory(history);
    renderHistory();
  });

document.getElementById("clear-history-btn").addEventListener("click", () => {
  localStorage.removeItem(HISTORY_KEY);
  renderHistory();
});

document.getElementById("export-btn").addEventListener("click", () => {
  if (!lastReport) return;
  downloadFile(JSON.stringify(lastReport, null, 2), "promptbench-report.json", "application/json");
});

document.getElementById("export-lite-btn").addEventListener("click", () => {
  const litePayload = {
    format: "promptbench-lite/v1",
    exportedAt: new Date().toISOString(),
    promptA: document.getElementById("prompt-a").value,
    promptB: document.getElementById("prompt-b").value,
    variables: document.getElementById("vars-input").value,
    lastReport: lastReport || null
  };
  downloadFile(JSON.stringify(litePayload, null, 2), "promptbench-lite.json", "application/json");
});

document.getElementById("export-md-btn").addEventListener("click", () => {
  if (!lastReport) return;
  downloadFile(toMarkdownReport(lastReport), "promptbench-report.md", "text/markdown");
});

document.getElementById("save-version-btn").addEventListener("click", () => {
  const nameInput = document.getElementById("version-name-input");
  const snapshot = createVersionSnapshot({
    name: nameInput.value,
    promptA: document.getElementById("prompt-a").value,
    promptB: document.getElementById("prompt-b").value,
    varsInput: document.getElementById("vars-input").value
  });
  const versions = loadVersions();
  versions.unshift(snapshot);
  saveVersions(versions);
  nameInput.value = "";
  renderVersions();
});

  updateCounts();
  renderHistory();
  renderVersions();
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    parseVarsInput,
    extractTemplateVars,
    lintPrompt,
    interpolate,
    createVersionSnapshot,
    loadVersions,
    saveVersions,
    restoreVersion
  };
}
