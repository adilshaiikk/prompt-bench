const HISTORY_KEY = "promptbench_history_v1";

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

function interpolate(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, k) => (k in vars ? vars[k] : `{{${k}}}`));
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
  el.innerHTML = `
    <h3>Benchmark Result — Winner: ${escapeHtml(report.winner)}</h3>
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
  let vars = {};
  try {
    vars = JSON.parse(document.getElementById("vars-input").value || "{}");
  } catch {
    vars = {};
  }
  const promptA = document.getElementById("prompt-a").value;
  const promptB = document.getElementById("prompt-b").value;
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
    winner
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

updateCounts();
renderHistory();
