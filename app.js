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

document.getElementById("prompt-a").addEventListener("input", updateCounts);
document.getElementById("prompt-b").addEventListener("input", updateCounts);
updateCounts();

let lastReport = null;

document.getElementById("run-bench-btn").addEventListener("click", () => {
  let vars = {};
  try {
    vars = JSON.parse(document.getElementById("vars-input").value || "{}");
  } catch {
    vars = {};
  }
  const renderedA = interpolate(document.getElementById("prompt-a").value, vars);
  const renderedB = interpolate(document.getElementById("prompt-b").value, vars);
  const scoreA = scorePrompt(renderedA);
  const scoreB = scorePrompt(renderedB);
  const winner = scoreA >= scoreB ? "Variant A" : "Variant B";

  lastReport = { vars, renderedA, renderedB, scoreA, scoreB, winner };
  const el = document.getElementById("bench-results");
  el.classList.remove("hidden");
  el.innerHTML = `
    <h3>Benchmark Result — Winner: ${winner}</h3>
    <div class="row"><span>Variant A Score / Tokens</span><strong>${scoreA}/100 (${estimateTokens(renderedA)} tok)</strong></div>
    <div class="row"><span>Variant B Score / Tokens</span><strong>${scoreB}/100 (${estimateTokens(renderedB)} tok)</strong></div>
    <div class="row"><span>Rendered A</span><span>${renderedA}</span></div>
    <div class="row"><span>Rendered B</span><span>${renderedB}</span></div>
  `;
});

document.getElementById("export-btn").addEventListener("click", () => {
  if (!lastReport) return;
  const blob = new Blob([JSON.stringify(lastReport, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "promptbench-report.json";
  a.click();
});
