# Contributing to PromptBench

Thank you for your interest in contributing to **PromptBench**!

## Project Philosophy

PromptBench is intentionally **zero-dependency** (`index.html`, `styles.css`, `app.js`) and runs directly in any modern browser with no build step, bundler, or runtime npm dependencies.

## Local Development Setup

1. Clone the repository:
   ```bash
   git clone https://github.com/adilshaiikk/prompt-bench.git
   cd prompt-bench
   ```
2. Serve the static files locally (Node.js 20+ is used for tests; Python 3 or any static server works for serving):
   ```bash
   python -m http.server 8093
   ```
   Then open `http://127.0.0.1:8093` in your browser.

## Running Checks & Tests

Before opening a pull request, run the exact CI checks defined in [`.github/workflows/ci.yml`](.github/workflows/ci.yml):

```bash
node --check app.js
node --test tests/*.test.mjs
```

- `node --check app.js` verifies JavaScript syntax.
- `node --test tests/*.test.mjs` runs all unit, DOM/smoke, and documentation QA tests using Node's built-in test runner.

## Code & Documentation Guidelines

- **Zero dependencies:** Do not introduce external npm packages or CDN scripts.
- **Security:** Always escape dynamic strings with `escapeHtml()` before inserting into `innerHTML`, and use `Object.defineProperty` / `Object.prototype.hasOwnProperty.call` when handling user-supplied variable keys.
- **Honest framing:** Keep UI copy and documentation clear that PromptBench is a **Static Structure & Readability Heuristic (Non-LLM)** studio, not an LLM benchmark runner.
- **Test coverage:** Add or update tests in `tests/smoke.test.mjs` (for app behavior) or `tests/docs.test.mjs` (for documentation links, images, and JSON examples) when making changes.

## Pull Request Process

1. Create a feature or fix branch from `master`.
2. Make focused, well-tested changes.
3. Verify `node --check app.js` and `node --test tests/*.test.mjs` pass cleanly.
4. Open a pull request targeting `master` with a clear summary of what changed and why.
