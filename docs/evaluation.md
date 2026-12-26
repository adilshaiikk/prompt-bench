# Evaluation & Heuristic Methodology

PromptBench is a **Static Structure & Readability Heuristic (Non-LLM)** studio. Every score, lint diagnostic, and token count is computed deterministically in `app.js` without calling any language model.

---

## 1. Exact `scorePromptHeuristic` Rules

`scorePromptHeuristic(rendered)` evaluates the interpolated, composed prompt string (`rendered`):

1. **Word count (`words`):** Splits `rendered.trim()` on whitespace (`/\s+/`). If `words === 0`, returns `0`.
2. **Constraint cue (`hasConstraint`):** Checks whether `rendered` matches:
   ```text
   /\d+|concise|bullet|json|summary|schema|table|markdown|sql/i
   ```
   Evaluates to `1` if matched, `0` otherwise.
3. **Weighted score (`0–100`):**
   ```text
   clarity = Math.min(1, words / 18) * 0.6 + hasConstraint * 0.4
   score   = Math.round(clarity * 100)
   ```

### Score Breakdown

- **Up to 60 points** come from word count, saturating at **18 words** (`words >= 18` gives the full `60` points).
- **40 points** come from matching at least one digit or constraint keyword (`concise`, `bullet`, `json`, `summary`, `schema`, `table`, `markdown`, `sql`).
- **Variant comparison (`compareHeuristic(scoreA, scoreB)`):**
  - `scoreA === scoreB` → `"Tie"`
  - `scoreA > scoreB` → `"Variant A"`
  - `scoreB > scoreA` → `"Variant B"`

---

## 2. Exact `lintPrompt` Rules

`lintPrompt` runs live on every input change and during **Run Heuristic Check**. It checks global variable state and each variant's composed prompt (`[System]`, `[Developer]`, `[User]`):

### Global & Variable Checks
- **`variables` (global):** Reports `varsError` if `#vars-input` is malformed JSON or not a plain JSON object (e.g., array or primitive).
- **`empty` (A / B):** Flags `Variant A prompt is empty.` or `Variant B prompt is empty.` when the composed variant is blank.
- **`variables` (A / B):** Extracts `{{key}}` placeholders (`\{\{(\w+)\}\}`) and flags any key missing as an own property on `vars` (`Object.prototype.hasOwnProperty.call(vars, k)`).
- **`variables` (global):** When JSON is valid, flags any key defined in `vars` that is not referenced in either Variant A or Variant B (`Unused variables: ...`).

### Per-Variant Quality Checks (`lintSingleVariant`)

Before running `lintSingleVariant`, PromptBench strips `[System]`, `[Developer]`, `[User]` headers and replaces `{{var}}` placeholders with spaces so template variable names do not trigger false positives.

1. **`ambiguity`:** Flags vague phrasing matching:
   - `maybe`, `perhaps`, `possibly`, `somehow`, `somewhat`, `appropriate`, `nice`, `good`, `things`, `stuff`, `etc.`, `as needed`, `and so on` (case-insensitive).
2. **`conflict`:** Flags three classes of contradictory instructions within the same variant:
   - **Length conflict:** Combining brevity cues (`concise`, `brief`, `short`, `1-sentence`, `one sentence`, `2-sentence`, `two sentences`) with exhaustive cues (`comprehensive`, `exhaustive`, `in-depth`, `detailed essay`, `lengthy`).
   - **Format conflict:** Combining JSON-only cues (`only json`, `json only`, `valid json only`, `return only json`) with prose/Markdown cues (`markdown`, `prose`, `essay`, `explain in detail`, `commentary`).
   - **Bullet conflict:** Combining bullet prohibitions (`no bullets`, `without bullet`, `avoid bullets`) with bullet requests (`bulleted`, `bullet point(s)`, `bullet list`).
3. **`output-format`:**
   - **Missing explicit format:** Flags variants that contain none of: `json`, `markdown`, `bullet`/`bulleted`/`bullets`, `list`, `table`, `csv`, `yaml`, `xml`, `sql`, `sentence(s)`, `paragraph(s)`, `summary`, `code`, `format`, `schema`, `step(s)`, `numbered`, `line(s)`.
   - **Underspecified JSON:** If `json` is mentioned, checks (ignoring `{{var}}` braces) for a schema/shape hint (`{`, `schema`, `key(s)`, `field(s)`, `properties`, `array`, `object`, `example`). Flags if absent.

---

## 3. Token Estimation & Context Budget Rules

- **`estimateTokens(text)`:**
  - Strips `[System]`, `[Developer]`, and `[User]` markers. Returns `0` for empty or whitespace-only text.
  - Counts CJK characters (`\u4e00-\u9fff`, `\u3040-\u30ff`, `\uac00-\ud7af`) at `1.5` tokens each.
  - Splits remaining text on whitespace; each word `<= 12` chars counts as `1.3` tokens, and each word `> 12` chars counts as `Math.ceil(word.length / 4)` tokens.
  - Returns `Math.ceil(cjkTokens + nonCjkTokens)`.
- **`computeContextBudget(tokens, limit)`:**
  - Evaluates against `8k` (`8,192`), `32k` (`32,768`), `128k` (`128,000`), and `200k` (`200,000`).
  - Status is `"over"` when `tokens > limit`, `"warning"` when `(tokens / limit) * 100 >= 75`, and `"ok"` otherwise.

---

## 4. What PromptBench Does NOT Measure

- **Semantic quality or accuracy:** It does not know whether your instructions actually solve the user's task.
- **Model-specific behavior:** Different LLMs (GPT, Claude, Gemini, Llama, etc.) respond differently to the same wording.
- **Safety, hallucinations, or grounding:** It does not run guardrails, fact-checking, or output assertions.
- **Exact BPE token counts:** `estimateTokens` is an approximation, not a replacement for `tiktoken` or provider token-counting APIs.

---

## 5. Why It Is Not an LLM Benchmark

A real LLM benchmark sends prompts to one or more models across test datasets and grades the generated completions (via exact match, regex, schema validation, or LLM-as-a-judge). PromptBench makes **zero network requests** and has **no model outputs** to grade—it only inspects the prompt text itself.

---

## 6. Limitations & Appropriate Use Cases

### Appropriate Use Cases
- Catching unresolved or unused `{{variables}}` before committing prompts to code
- Spotting contradictory instructions (e.g., `"return only JSON"` + `"explain in Markdown"`)
- Enforcing explicit output-format instructions and JSON schema hints
- Checking rough context-window fit (`8k`–`200k`) across `System` + `Developer` + `User` blocks
- Preparing clean `promptbench-lite/v1` exports for [PromptBench Lite](https://promptbench-lite.amplify.app/)

### Limitations
- A `100/100` heuristic score is trivially achieved by any 18-word prompt containing a number or keyword like `json`.
- Linting relies on English keyword heuristics and may miss domain-specific or non-English ambiguities/conflicts.
