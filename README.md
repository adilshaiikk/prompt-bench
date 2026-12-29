# PromptBench — Prompt Engineering & Heuristic Studio

![PromptBench](https://img.shields.io/badge/PromptBench-Heuristic%20Studio-00f0ff?style=flat-square)
![Zero Dependencies](https://img.shields.io/badge/dependencies-zero-8b5cf6?style=flat-square)
![License: MIT](https://img.shields.io/badge/License-MIT-green.svg?style=flat-square)

**Live Studio:** [https://adilshaiikk.github.io/prompt-bench/](https://adilshaiikk.github.io/prompt-bench/)

**PromptBench** is a zero-dependency, browser-based **Prompt Engineering & Static Heuristic Studio** for authoring structured `System` / `Developer` / `User` prompt variants, interpolating `{{variable}}` templates, linting prompt quality, checking context-window budgets, and exporting `promptbench-lite/v1` test suites and reports.

> [!NOTE]
> **Static Heuristic Studio — Not an LLM Benchmark Runner**
> PromptBench runs entirely in your browser with **no LLM API calls, no model inference, and no semantic grading**. Its **Run Heuristic Check** action computes a deterministic, surface-level structure and readability score (`0–100`) alongside token estimates and lint diagnostics. For model-backed or deterministic test-suite evaluation, export your prompts to [PromptBench Lite](https://promptbench-lite.amplify.app/).

![PromptBench Studio interface showing structured Variant A and B editors, Variable Quick-Fill, lint diagnostics, and heuristic comparison results](docs/images/studio-heuristic.png)

## Intended Audience

- **Prompt Engineers & AI Application Developers** drafting, comparing, and linting structured `System` / `Developer` / `User` prompts before integrating them into production code.
- **Technical Writers & Product Teams** iterating on reusable `{{variable}}` prompt templates and checking context-window budgets (`8k`–`200k`) offline without API keys.
- **QA & Evaluation Engineers** preparing clean, validated `promptbench-lite/v1` test cases for import into [PromptBench Lite](https://promptbench-lite.amplify.app/).

## Main Capabilities

- **Structured Message Editor & Copy Rendered Prompt:** Separate `System`, `Developer`, and `User` blocks for Variant A and Variant B, with one-click **Copy Rendered Prompt** buttons.
- **Variable Quick-Fill (Bidirectional JSON Sync):** Auto-detects `{{var}}` placeholders across all prompt blocks and renders Quick-Fill inputs synced with the Template Variables JSON field. If JSON is malformed, Quick-Fill inputs are disabled with an actionable warning and your raw JSON is preserved.
- **Prompt Preset Library:** Starter presets (`Code Review`, `Executive Summary`, `SQL Generator`) with an unsaved-edits confirmation guard.
- **Static Structure & Readability Heuristic (Non-LLM):** Clicking **Run Heuristic Check** computes a deterministic `0–100` heuristic score based on word count and formatting/constraint cues, with explicit `Tie` handling.
- **Context-Window Budget Meter:** Live token estimates (`estimateTokens`) measured against `8k`, `32k`, `128k`, and `200k` context limits.
- **Prompt Linting:** Inline JSON validation plus unresolved/unused variable checks, ambiguity detection, conflicting-directive detection, and output-format linting.
- **Version History & Run History:** Browser `localStorage` persistence for named version snapshots (up to 30) and heuristic run history (up to 20), with confirmation-guarded clearing.
- **Exports & PromptBench Lite Integration:** Export heuristic reports as JSON (`promptbench-report.json`) or Markdown (`promptbench-report.md`), or export `promptbench-lite/v1` JSON (`promptbench-lite.json`) for [PromptBench Lite](https://promptbench-lite.amplify.app/).

## Quick Start

1. **Use online:** Open [https://adilshaiikk.github.io/prompt-bench/](https://adilshaiikk.github.io/prompt-bench/).
2. **Or run locally:** Clone the repository and open `index.html` in any modern browser, or serve it with a static HTTP server:
   ```bash
   python -m http.server 8093
   ```
   Then visit `http://127.0.0.1:8093`.

## Cross-Product Guide

| Tool | Role | Runs LLM Calls? | When to Use |
| :--- | :--- | :--- | :--- |
| **PromptBench (this repo)** | Browser-based static prompt authoring, linting, token budgeting, and heuristic comparison studio | No (100% client-side, deterministic) | Drafting `System`/`Developer`/`User` variants, managing `{{variables}}`, catching lint issues, and exporting `promptbench-lite/v1` suites |
| **[PromptBench Lite](https://promptbench-lite.amplify.app/)** | Evaluation suite runner accepting `promptbench-lite/v1` JSON exports | Depends on configured suite/runner | Running deterministic evaluation suites and checks against exported prompt cases |
| **Babel Translate** | Multilingual translation workflow/tool | N/A (separate translation product) | Translating or localizing content across languages rather than authoring/linting English/multilingual prompt engineering variants |

## Documentation

- [Documentation Index](docs/README.md)
- [User Guide](docs/user-guide.md) — Step-by-step walkthrough of every studio feature
- [Evaluation & Heuristic Methodology](docs/evaluation.md) — Exact `scorePromptHeuristic`, `lintPrompt`, and token estimation rules
- [PromptBench Lite Integration](docs/promptbench-lite-integration.md) — Exporting `promptbench-lite.json` and importing into PromptBench Lite
- [Architecture](docs/architecture.md) — State management, `localStorage`, rendering, security, and deployment
- [Unified Identity](docs/unified-identity.md) — Optional Supabase Auth & cloud sync overview
- [Phase 4 Production Readiness](docs/phase4-production-readiness.md) — Production architecture, security, privacy, DR, SMTP, and launch runbook
- [Troubleshooting](docs/troubleshooting.md) — Common issues with JSON, Quick-Fill, exports, clipboard, and storage

## Limitations

- **No LLM execution:** Does not call OpenAI, Anthropic, Google, or local models, and cannot measure factual accuracy, tone, or task completion.
- **Heuristic simplicity:** `scorePromptHeuristic` only inspects word count and a fixed regex of constraint keywords; high heuristic scores do not guarantee good LLM behavior.
- **Approximate tokenization:** `estimateTokens` is a lightweight word/character heuristic, not a model-specific BPE tokenizer.
- **Browser-local persistence:** Version History and Run History are stored only in `localStorage` for the current browser origin.

## Contributing & License

- Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for development setup, test commands, and pull request guidelines.
- Released under the [MIT License](LICENSE).
