# PromptBench Documentation

Welcome to the **PromptBench** (`v1.4.1`) documentation. PromptBench is a zero-dependency, client-side **Prompt Engineering & Heuristic Studio** hosted at [https://adilshaiikk.github.io/prompt-bench/](https://adilshaiikk.github.io/prompt-bench/).

## Guides

- **[User Guide](user-guide.md)** — Complete step-by-step guide to the interface, structured `System` / `Developer` / `User` editing, Variant A/B comparison, Template Variables JSON, Variable Quick-Fill, Presets, rendering, heuristic checks, history, exports, and copying rendered prompts.
- **[Evaluation & Heuristic Methodology](evaluation.md)** — Exact rules for `scorePromptHeuristic`, `compareHeuristic`, `lintPrompt`, `estimateTokens`, and `computeContextBudget`, plus what the studio does *not* measure.
- **[PromptBench Lite Integration](promptbench-lite-integration.md)** — How to export `promptbench-lite.json` (`promptbench-lite/v1`), import it into [PromptBench Lite](https://promptbench-lite.amplify.app/), and which fields are preserved.
- **[Architecture](architecture.md)** — Zero-dependency frontend architecture, state management, `localStorage` persistence, prompt interpolation, export mechanics, security hardening (`__proto__` protection and HTML escaping), and GitHub Pages deployment.
- **[Unified Identity](unified-identity.md)** — Optional Supabase Auth, cloud sync, PKCE, and ₹0/month SMTP notes.
- **[Phase 4 Production Readiness](phase4-production-readiness.md)** — Full production readiness guide covering Unified Identity, Auth, GitHub Pages/Supabase setup, schema, security, privacy, migration, export, deletion, backup/restore, DR, SMTP limits, deployment, local dev, troubleshooting, and operational runbook.
- **[Troubleshooting](troubleshooting.md)** — Solutions for malformed JSON, disabled Quick-Fill, blocked exports, clipboard failures, and `localStorage` quota errors.

## Project Links

- [Project README](../README.md)
- [Contributing Guide](../CONTRIBUTING.md)
- [Changelog](../CHANGELOG.md)
- [MIT License](../LICENSE)
