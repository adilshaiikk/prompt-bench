# PromptBench — Prompt Engineering & Heuristic Studio

![PromptBench](https://img.shields.io/badge/PromptBench-Heuristic%20Studio-00f0ff?style=flat-square)
![Zero Dependencies](https://img.shields.io/badge/dependencies-zero-8b5cf6?style=flat-square)
![License: MIT](https://img.shields.io/badge/License-MIT-green.svg?style=flat-square)

**PromptBench** is a zero-dependency Prompt Engineering & Heuristic Studio for authoring structured prompt variants, interpolating `{{variable}}` templates, inspecting context-window budgets, linting prompts, and exporting `promptbench-lite/v1` test suites and reports.

## Features
- **Structured Message Editor & Copy Rendered Prompt:** Separate `System`, `Developer`, and `User` prompt blocks for Variant A and Variant B, with one-click **Copy Rendered Prompt** buttons to copy the interpolated, structured prompt cleanly.
- **Variable Quick-Fill (Bidirectional JSON Sync):** Automatically detects `{{var}}` placeholders across all prompt blocks and renders Quick-Fill inputs synced with the Template Variables JSON field. If the JSON input is malformed, Quick-Fill inputs are disabled with an actionable warning and your raw JSON is preserved without overwriting.
- **Prompt Preset Library:** Built-in starter presets (`Code Review`, `Executive Summary`, `SQL Generator`) that populate variables and structured A/B variants in one click (with confirmation if unsaved edits exist).
- **Static Structure & Readability Heuristic (Non-LLM):** Clicking **Run Heuristic Check** runs a transparent, deterministic comparison based on surface-level word count and formatting cues—not an LLM evaluation or semantic benchmark—with explicit `Tie` handling.
- **Context-Window Budget Meter:** Live token estimates measured against `8k`, `32k`, `128k`, and `200k` context limits.
- **Prompt Linting:** Inline JSON variable validation plus unresolved/unused variable checks, ambiguity detection, conflicting-directive detection, and output-format linting.
- **Version History:** Save named prompt snapshots (`System`, `Developer`, `User`, and template variables) to `localStorage` and restore any saved version into the editor.
- **Run History:** Automatically persists recent heuristic checks in `localStorage` with one-click reload, confirmation-guarded Clear History, and disabled Clear History when empty.
- **Exports & PromptBench Lite Integration:** Export the active heuristic report as JSON (`promptbench-report.json`) or Markdown (`promptbench-report.md`), or export `promptbench-lite/v1` JSON (`cases: [...]`) to import into [PromptBench Lite](https://promptbench-lite.amplify.app/) for deterministic test-suite evaluation.

## Quick Start
Open `index.html` directly in any modern browser, or serve locally:
```bash
python -m http.server 8093
```
Then visit `http://127.0.0.1:8093`.

## Tests
```bash
node --check app.js
node --test tests/smoke.test.mjs
```
