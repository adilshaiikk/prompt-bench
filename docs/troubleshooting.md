# Troubleshooting

Common issues when using **PromptBench** (`v1.4.1`) and how to resolve them.

---

## 1. Quick-Fill Inputs Are Disabled

**Symptom:** The **Variable Quick-Fill** inputs are grayed out and `#var-quick-fill-warning` displays:
> `Quick-Fill is disabled while Template Variables JSON is invalid. Fix the JSON above—your raw input is preserved.`

**Cause:** `#vars-input` contains malformed JSON or a non-object JSON value (such as `[]` or `"text"`).

**Fix:**
1. Check `#vars-error` directly below `#vars-input` for the exact error (`Malformed JSON in variables input.` or `Variables JSON must be an object.`).
2. Fix the JSON syntax in `#vars-input` (for example, ensure keys and string values use double quotes and braces `{}` match).
3. Your raw JSON text is never overwritten; once valid, Quick-Fill inputs re-enable automatically.

---

## 2. Export JSON / Export Markdown Buttons Are Disabled

**Symptom:** **Export JSON** and **Export Markdown** cannot be clicked, or show `"Run a heuristic check first"`.

**Cause:** No heuristic check has been run yet, or you edited a prompt/variable field after the last check (which clears stale results via `resetStaleReport()`).

**Fix:** Click **Run Heuristic Check** in the topbar to generate a fresh report, then export.

---

## 3. Export for PromptBench Lite Is Blocked

**Symptom:** Clicking **Export for PromptBench Lite** shows an error banner in `#export-feedback` or the button is disabled.

**Possible Causes & Fixes:**
- **Both variants are empty:** Enter text in at least one `System`, `Developer`, or `User` field.
- **Malformed variables JSON:** Fix the JSON syntax in `#vars-input`.
- **Unresolved `{{variables}}`:** The banner reports `Resolve all {{variables}} in variant-a before exporting to PromptBench Lite.` Add values for every `{{key}}` in `#vars-input` or **Variable Quick-Fill**.

---

## 4. `Copy Rendered Prompt` Fails

**Symptom:** Clicking **Copy Rendered Prompt** shows `"Could not copy to clipboard. Please copy manually."`, `"Malformed JSON in variables input."`, or `"Variant A prompt is empty."`.

**Fix:**
- If `#vars-input` is invalid or the variant is blank, fix the JSON or add prompt text first.
- If your browser blocks `navigator.clipboard.writeText` (for example, on an `http://` or `file://` origin without clipboard permissions), run **Run Heuristic Check** and copy directly from the **Rendered A** / **Rendered B** rows in `#bench-results`.

---

## 5. `Storage quota exceeded` When Saving History or Versions

**Symptom:** `#vars-error` displays `Storage quota exceeded; could not save run history.` or `Storage quota exceeded; could not save version.`

**Cause:** Your browser's `localStorage` quota for this origin is full.

**Fix:**
- Click **Clear History** in the **Run History** card (or clear site storage for this origin in browser DevTools) to free space.

---

## 6. Scores Look High Even Though the Prompt Seems Weak

**Cause:** **Run Heuristic Check** uses `scorePromptHeuristic`, a static, non-LLM formula based only on word count (saturating at 18 words) and constraint keywords/digits. It does not evaluate semantic quality.

**Fix:** Read [Evaluation & Heuristic Methodology](evaluation.md) and export `promptbench-lite.json` to [PromptBench Lite](https://promptbench-lite.amplify.app/) for real evaluation suites.
