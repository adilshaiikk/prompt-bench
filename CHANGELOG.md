# Changelog

All notable changes to this project will be documented in this file.

## [1.4.1] - 2026-12-25

### Added
- Responsive mobile topbar layout and wrapping adjustments for smaller viewports
- Explicit `:focus-visible` keyboard focus indicators across interactive controls
- Bidirectional Variable Quick-Fill UI syncing detected `{{variable}}` placeholders with `#vars-input` JSON
- PromptBench Lite manual import instructions accompanying the `promptbench-lite/v1` export flow

### Fixed
- Defined Variable Quick-Fill keys via `Object.defineProperty` to prevent `__proto__` prototype-pollution issues

## [1.4.0] - 2026-12-24

### Added
- Structured `System` / `Developer` / `User` message editor for Variant A and Variant B, preserved in presets, run history, and version snapshots
- Context-window budget meter (`8k`, `32k`, `128k`, `200k`) with warning and overflow thresholds
- Ambiguity, conflicting-directive, and output-format linting in `lintPrompt` and live diagnostics
- Inline JSON validation errors on `#vars-input` and user feedback / disabled state for empty exports

### Fixed
- Replaced `"Score /100"` and `"Winner"` framing with transparent `"Static Structure & Readability Heuristic (Non-LLM)"` and explicit `Tie` handling
- Escaped all rendered fields in `renderHistory()` to prevent HTML/XSS injection from stored history entries
- Fixed `estimateTokens("")` to return `0` instead of `1`
- Fixed `downloadFile()` DOM append/cleanup and delayed `URL.revokeObjectURL`
- Updated `export-lite-btn` to emit valid `promptbench-lite/v1` JSON with `cases: [...]`

## [1.3.0] - 2026-12-24

### Added
- Responsive mobile breakpoints (`@media (max-width: 768px)`) for smaller viewports
- `@media (prefers-reduced-motion: reduce)` support for accessibility

## [1.2.0] - 2026-12-24

### Fixed
- Escaped rendered prompt output in benchmark results to prevent HTML/XSS injection
- Revoked temporary `Blob` object URLs after file downloads to prevent memory leaks

## [1.1.0] - 2026-12-24

### Added
- Prompt Preset Library dropdown (`Code Review`, `Executive Summary`, `SQL Generator`)
- `localStorage`-backed run history list with load and clear actions
- Markdown benchmark report export (`promptbench-report.md`) alongside JSON export

## [1.0.0] - 2026-12-24

### Added
- Prompt Engineering & A/B Benchmarking Studio interface
- `{{variable}}` template interpolation
- Token budget estimation
- JSON benchmark report export
