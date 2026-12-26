# PromptBench Lite Integration

PromptBench Studio can export your authored Variant A and Variant B prompts as a `promptbench-lite/v1` JSON file (`promptbench-lite.json`) for manual import into [PromptBench Lite](https://promptbench-lite.amplify.app/).

---

## 1. Pre-Export Validation Rules

When you click **Export for PromptBench Lite** (`#export-lite-btn`), `buildPromptBenchLitePayload` validates your workspace before downloading:

1. **Valid variables JSON:** `#vars-input` must parse as a JSON object (or be empty `{}`). Malformed JSON blocks export with an error in `#export-feedback`.
2. **At least one non-empty variant:** Variant A and/or Variant B must have non-empty composed text (`System` + `Developer` + `User`). When both are empty, `#export-lite-btn` is disabled.
3. **No unresolved `{{variables}}`:** Every `{{key}}` placeholder in a non-empty variant must resolve using `#vars-input`. If any `{{key}}` remains unresolved, export is blocked with:
   > `Resolve all {{variables}} in variant-a before exporting to PromptBench Lite.`

---

## 2. Exporting `promptbench-lite.json`

1. Author your `System`, `Developer`, and `User` blocks for Variant A and/or Variant B.
2. Fill in all `{{variables}}` via **Template Variables (JSON)** or **Variable Quick-Fill**.
3. Optionally click **Run Heuristic Check** if you want `lastReport` included in the export.
4. Click **Export for PromptBench Lite** in the topbar.
5. Your browser downloads `promptbench-lite.json` and displays:
   > `Exported promptbench-lite.json (promptbench-lite/v1). Manual import: open PromptBench Lite and load promptbench-lite.json.`

---

## 3. Payload Structure & Field Preservation

Below is an example `promptbench-lite/v1` export:

```json
{
  "format": "promptbench-lite/v1",
  "version": 1,
  "exportedAt": "2026-12-25T00:00:00.000Z",
  "variables": {
    "product": "AETHER OS",
    "audience": "engineers"
  },
  "cases": [
    {
      "id": "variant-a",
      "prompt": "[System]\nBe concise.\n\n[User]\nWrite a pitch for AETHER OS aimed at engineers.",
      "rawPrompt": "[System]\nBe concise.\n\n[User]\nWrite a pitch for {{product}} aimed at {{audience}}.",
      "messages": {
        "system": "Be concise.",
        "developer": "",
        "user": "Write a pitch for {{product}} aimed at {{audience}}."
      },
      "checks": {},
      "tags": [
        "promptbench",
        "variant-a"
      ]
    }
  ],
  "lastReport": null
}
```

### Preserved Fields per Case

| Field | Description |
| :--- | :--- |
| `id` | `"variant-a"` or `"variant-b"` (blank variants are omitted) |
| `prompt` | Fully composed and interpolated prompt string (`[System]` / `[Developer]` / `[User]` headers when `System` or `Developer` is non-empty; plain `User` otherwise) |
| `rawPrompt` | Pre-interpolation composed prompt preserving `{{variable}}` placeholders |
| `messages` | Structured object `{ system, developer, user }` preserving each individual role block |
| `checks` | Initialized as `{}` (empty object) |
| `tags` | `["promptbench", "variant-a"]` or `["promptbench", "variant-b"]` |

Top-level metadata also preserves `format` (`"promptbench-lite/v1"`), `version` (`1`), `exportedAt` (ISO 8601 timestamp), `variables`, and `lastReport` (the active heuristic report if one was run before exporting, otherwise `null`).

---

## 4. Importing into PromptBench Lite

1. Open [https://promptbench-lite.amplify.app/](https://promptbench-lite.amplify.app/).
2. Use PromptBench Lite's import / load JSON action and select the downloaded `promptbench-lite.json` file.
3. Configure or run your deterministic checks against the imported `cases`.

---

## 5. Limitations

- **Manual handoff only:** PromptBench Studio does not push directly to PromptBench Lite via an API or URL parameters; you must download `promptbench-lite.json` and import it manually.
- **Empty `checks`:** Studio exports `checks: {}` for each case—evaluation assertions must be authored or configured inside PromptBench Lite.
- **Interpolated export requirement:** Unresolved `{{variables}}` cannot be exported to `promptbench-lite.json`; all placeholders in non-empty variants must have values defined in `#vars-input`.
