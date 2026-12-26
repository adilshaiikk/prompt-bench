# PromptBench User Guide

This guide walks through every workflow in **PromptBench** (`v1.4.1`), from opening the studio to copying rendered prompts and exporting reports.

---

## 1. Opening PromptBench

- **Hosted (recommended):** Open [https://adilshaiikk.github.io/prompt-bench/](https://adilshaiikk.github.io/prompt-bench/) in any modern browser.
- **Local:** Open `index.html` directly, or serve the repository locally:
  ```bash
  python -m http.server 8093
  ```
  Then navigate to `http://127.0.0.1:8093`.

No API keys, accounts, or build steps are required.

---

## 2. Interface Overview

The studio is organized into six areas from top to bottom:

1. **Topbar:** Brand badge (`PromptBench STUDIO`) and primary action buttons: **Export JSON**, **Export for PromptBench Lite**, **Export Markdown**, and **Run Heuristic Check**.
2. **Feedback Banner (`#export-feedback`):** Displays status, copy confirmations, and export or validation errors.
3. **Prompt Preset Library & Template Variables Card:**
   - **Context Window Target (`#context-window-select`):** Choose `8k` (`8,192`), `32k` (`32,768`), `128k` (`128,000`, default), or `200k` (`200,000`).
   - **Prompt Preset Library (`#preset-select`):** Load `Code Review`, `Executive Summary`, or `SQL Generator`.
   - **Template Variables (JSON) (`#vars-input`):** JSON object of `{{key}}` values.
   - **Variable Quick-Fill (`#var-quick-fill`):** Auto-generated inputs for every `{{var}}` found in either variant.
4. **Variant A & Variant B Cards:** Side-by-side structured editors (`System`, `Developer`, `User`), live token counts, **Copy Rendered Prompt** buttons, and context-window budget meters.
5. **Prompt Lint Diagnostics (`#live-lint`) & Heuristic Results (`#bench-results`):** Live lint warnings appear automatically; heuristic comparison results appear after clicking **Run Heuristic Check**.
6. **Version History & Run History:** Persistent browser `localStorage` lists for saving named prompt snapshots and reloading past heuristic runs.

---

## 3. Editing Structured Prompts

Each variant provides three message role fields:

- **System (`#system-a` / `#system-b`):** Optional high-level persona or system-level instructions.
- **Developer (`#developer-a` / `#developer-b`):** Optional formatting rules, constraints, or output schemas.
- **User (`#prompt-a` / `#prompt-b`):** The main user prompt or task template.

As you type in any field, PromptBench immediately updates:
- Token estimates (`Est. Tokens: N`)
- Context-window budget bars
- Variable Quick-Fill fields
- Live Prompt Lint Diagnostics
- Export button states (any edit clears a stale `#bench-results` report and disables **Export JSON** / **Export Markdown** until you run a fresh check)

---

## 4. Comparing Variants (A vs B)

Use **Prompt Variant A** and **Prompt Variant B** to compare two prompt formulations side by side against the same **Template Variables (JSON)** object. For example, you can test whether a structured `System` + `Developer` + `User` prompt (Variant A) is more concise or better formatted than a single-block `User` prompt (Variant B).

---

## 5. Template Variables (Valid & Invalid JSON + Recovery)

Enter a JSON object in **Template Variables (JSON)** (`#vars-input`) to populate `{{variable}}` placeholders across all fields.

### Valid JSON Examples

An object with string (or primitive) values:

```json
{
  "product": "AETHER OS",
  "audience": "engineers"
}
```

An empty object `{}` or an empty input field is also valid and clears all variable bindings:

```json
{}
```

### Invalid JSON Examples & Preservation

If you enter malformed JSON or a non-object JSON value (such as an array `[]` or string):

<!-- invalid-json -->
```json
{"product": "AETHER OS", "audience":
```

or:

```json
["AETHER OS", "engineers"]
```

PromptBench responds as follows:
1. `#vars-input` is highlighted with an invalid border and `aria-invalid="true"`.
2. `#vars-error` displays `Malformed JSON in variables input.` (or `Variables JSON must be an object.`).
3. **Your raw text in `#vars-input` is preserved**—PromptBench never overwrites or clears malformed JSON.
4. **Recovery:** Fix the syntax directly in `#vars-input` (for example, add the missing `"engineers"}`). As soon as `JSON.parse` succeeds with a non-null, non-array object, the error clears and interpolation + Quick-Fill resume automatically.

---

## 6. Variable Quick-Fill

Whenever any `System`, `Developer`, or `User` field contains `{{varName}}` placeholders (matching `\w+`), the **Variable Quick-Fill** grid appears below `#vars-input`:

- **Bidirectional sync:** Typing in a Quick-Fill input updates `#vars-input` JSON immediately; editing `#vars-input` JSON updates the corresponding Quick-Fill inputs.
- **Malformed JSON protection:** If `#vars-input` currently contains invalid JSON, all Quick-Fill inputs are **disabled** and a warning banner (`#var-quick-fill-warning`) explains that Quick-Fill is disabled while JSON is invalid, while preserving your raw JSON input.
- **Prototype safety:** Keys such as `__proto__` are written via `Object.defineProperty` so `Object.prototype` is never mutated.

---

## 7. Using Presets (With Confirmation Guard)

Select a starter template from **Prompt Preset Library** (`#preset-select`):
- `Code Review` (`language`, `focus`)
- `Executive Summary` (`quarter`, `metric`, `audience`)
- `SQL Generator` (`dialect`, `table`, `goal`)

**Unsaved-edits guard:** If you have modified any editor field since the last preset load, version save/restore, or history load (`hasUnsavedEditorChanges`), selecting a new preset triggers a confirmation dialog:
> *"You have unsaved prompt edits. Loading a preset will overwrite your current editor contents. Continue?"*

Canceling restores the previous dropdown selection and keeps your edits intact.

---

## 8. How Prompts Are Rendered

PromptBench renders each variant in two steps:

1. **Structured composition (`composeStructuredPrompt`):**
   - If both `System` and `Developer` are blank (after trimming), the rendered prompt is the raw `User` text with no role headers.
   - If either `System` or `Developer` is non-empty, non-empty sections are joined with blank lines using `[System]`, `[Developer]`, and `[User]` headers:
     ```text
     [System]
     You are a pragmatic staff software engineer.

     [Developer]
     Return a concise bulleted list.

     [User]
     Review this TypeScript diff.
     ```
2. **Variable interpolation (`interpolate`):**
   - Every `{{key}}` where `key` is an own property of the parsed variables object is replaced with `String(vars[key])`.
   - Unresolved `{{missing}}` placeholders are left intact in the output and flagged by the linter.

---

## 9. Running Heuristic Checks

Click **Run Heuristic Check** (`#run-bench-btn`) in the topbar.

- **Validation blockers:** If `#vars-input` has malformed JSON, or if both Variant A and Variant B are empty, the check is blocked and an alert is shown in `#export-feedback` and `#bench-results`.
- **On success:** PromptBench computes `scorePromptHeuristic`, `estimateTokens`, `compareHeuristic`, and `lintPrompt`, renders the results in `#bench-results`, enables **Export JSON** and **Export Markdown**, and prepends the run to **Run History**.

---

## 10. Interpreting Scores & Budget Meters

- **Heuristic Score (`0–100`):** Driven solely by `scorePromptHeuristic(rendered)`—a deterministic check of word count (up to 60 points) and presence of a formatting/constraint keyword or digit (40 points). See [Evaluation & Heuristic Methodology](evaluation.md) for the exact formula.
- **Comparison Label:** Displays `Variant A`, `Variant B`, or `Tie` (when `scoreA === scoreB`).
- **Context-Window Budget Meter:** Displays usage percentage across `8k`, `32k`, `128k`, and `200k` windows:
  - **Green (`ok`):** `< 75%` of the selected limit
  - **Amber (`warning`):** `75%–100%` of the limit
  - **Red (`over`):** `> 100%` (exceeds the context limit)

> [!IMPORTANT]
> A higher heuristic score does **not** mean an LLM will produce better answers. It only reflects surface-level length and constraint cues.

---

## 11. Version History & Run History

### Version History (`promptbench_versions_v1`)
- Enter an optional name in **Version name** (`#version-name-input`) and click **Save Version** to save a snapshot of `System`, `Developer`, `User` for both variants plus `#vars-input`.
- Click **Restore** on any saved version to load it back into the editor (up to 30 versions are retained in `localStorage`).

### Run History (`promptbench_history_v1`)
- Every **Run Heuristic Check** automatically saves the report to `localStorage` (up to 20 most recent runs).
- Click **Load** on any entry to restore its variables, structured prompts, and results.
- Click **Clear History** to remove all saved runs. The button is **disabled** when history is empty and prompts for confirmation before clearing.

---

## 12. Exporting Reports & Test Suites

| Button | Output File | Availability | Contents |
| :--- | :--- | :--- | :--- |
| **Export JSON** | `promptbench-report.json` | Enabled after **Run Heuristic Check** | Full `lastReport` object (`method`, `timestamp`, `vars`, `systemA/B`, `developerA/B`, `promptA/B`, `renderedA/B`, `scoreA/B`, `tokensA/B`, `winner`, `warnings`) |
| **Export Markdown** | `promptbench-report.md` | Enabled after **Run Heuristic Check** | Human-readable Markdown summary with method, comparison, scores, tokens, variables JSON, and rendered prompts |
| **Export for PromptBench Lite** | `promptbench-lite.json` | Enabled when at least one variant is non-empty | `promptbench-lite/v1` payload for manual import into [PromptBench Lite](https://promptbench-lite.amplify.app/); see [PromptBench Lite Integration](promptbench-lite-integration.md) |

---

## 13. Copying Rendered Prompts

Each variant card includes a **Copy Rendered Prompt** button (`#copy-rendered-a-btn` / `#copy-rendered-b-btn`):
1. Composes `[System]` / `[Developer]` / `[User]` (or plain `User` if `System` and `Developer` are blank) and interpolates `{{variables}}`.
2. Copies the result using `navigator.clipboard.writeText`, falling back to a hidden `<textarea>` + `document.execCommand("copy")` if the Clipboard API is unavailable or rejected.
3. Shows confirmation in `#export-feedback` (`"Copied rendered Variant A prompt to clipboard."`), or an error if the variant is empty or `#vars-input` contains invalid JSON.
