# PromptBench — Prompt Engineering & A/B Benchmarking Studio

![PromptBench](https://img.shields.io/badge/PromptBench-A%2FB%20Studio-00f0ff?style=flat-square)
![Zero Dependencies](https://img.shields.io/badge/dependencies-zero-8b5cf6?style=flat-square)
![License: MIT](https://img.shields.io/badge/License-MIT-green.svg?style=flat-square)

**PromptBench** is a zero-dependency Prompt Engineering & A/B Benchmarking Studio for testing prompt variants, interpolating `{{variable}}` templates, inspecting context-window budgets, linting prompts, and exporting `promptbench-lite/v1` test suites and reports.

## Features
- **Structured Message Editor:** Separate `System`, `Developer`, and `User` prompt blocks for Variant A and Variant B.
- **Prompt Preset Library:** Built-in starter presets (`Code Review`, `Executive Summary`, `SQL Generator`) that populate variables and structured A/B variants in one click.
- **Static Structure & Readability Heuristic (Non-LLM):** Transparent deterministic comparison with explicit `Tie` handling (no simulated LLM scores).
- **Context-Window Budget Meter:** Live token estimates measured against `8k`, `32k`, `128k`, and `200k` context limits.
- **Prompt Linting:** Inline JSON variable validation plus unresolved/unused variable checks, ambiguity detection, conflicting-directive detection, and output-format linting.
- **Version History:** Save named prompt snapshots (`System`, `Developer`, `User`, and template variables) to `localStorage` and restore any saved version into the editor.
- **Run History:** Automatically persists recent A/B benchmark runs in `localStorage` with one-click reload and Clear History support.
- **Exports (JSON, Markdown, and PromptBench Lite):** Export the active benchmark report as JSON (`promptbench-report.json`) or Markdown (`promptbench-report.md`), or export `promptbench-lite/v1` JSON (`cases: [...]`) ready for deterministic evaluation in PromptBench Lite.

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
