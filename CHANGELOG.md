# Changelog

All notable changes to this project will be documented in this file.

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
