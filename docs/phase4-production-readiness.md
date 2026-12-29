# Phase 4 — Production Readiness Guide (PromptBench)

> **Status:** Pre-Launch Readiness Specification (`₹0/month` constraint). Cloud identity is **not yet activated** on `https://adilshaiikk.github.io/prompt-bench/`. Until `window.__NVM_IDENTITY_CONFIG__` (or the equivalent `<meta>` tags) is configured with a dedicated production Supabase project, PromptBench operates safely in **local-only mode**.

Related docs: [Unified Identity Guide](unified-identity.md) · [Architecture](architecture.md) · [Troubleshooting](troubleshooting.md) · [Documentation Index](README.md)

---

## 1. Unified Identity Architecture

PromptBench shares the NVM Unified Identity backend across products while keeping each browser origin strictly isolated:

- **Static Host:** GitHub Pages (`master` branch, `/` root) serving pure static HTML/CSS/JS with zero build step and zero runtime npm dependencies (`package.json` has no `dependencies` or `devDependencies`).
- **Identity & Data Plane:** Shared Supabase project providing:
  - **Supabase Auth (GoTrue):** Email/password, email confirmation, password recovery, email change, and `S256` PKCE OAuth URL/callback handling.
  - **PostgreSQL + RLS:** Shared identity tables (`profiles`, `user_preferences`, `security_events`, `migration_receipts`) and PromptBench tables (`pb_saved_prompts`, `pb_heuristic_runs`, plus normalized `pb_experiments` / `pb_experiment_variants`), and the `migrate_local_batch` RPC.
  - **Supabase Storage:** Private `avatars` bucket serving short-lived signed URLs (`expiresIn = 3600` seconds).
  - **Edge Function:** `delete-account` for authenticated account deletion across `auth.users` and cascading relational records.
- **Origin Isolation:** Sessions are scoped per browser origin. `https://adilshaiikk.github.io/prompt-bench/` does **not** share cookies, `sessionStorage`, or `localStorage` with `https://promptbench-lite.amplify.app/` or Babel Translate. No silent cross-domain SSO is claimed.
- **Verified Baseline Commits (`master`):**
  - Phase 2C: `441b7e02f647a6077e2f17bf5d39f6b45e73d4c4` (`feat: Phase 2C Unified Identity integration (#5)`)
  - Phase 3: `65d43d1dd0c03d0d7bd78164f7b813f7f3ad1f2c` (`feat(identity): Phase 3 UI hardening, email/password/avatar/account controls, and docs (#6)`)

---

## 2. Auth Guide

Implemented in [`identityClient.js`](../identityClient.js) (`NVMIdentity.createIdentityClient`):

- **PKCE (`S256`):** `buildOAuthAuthorizeUrl()` generates a 64-character Web Crypto verifier, derives its SHA-256 `code_challenge`, and persists `{ codeVerifier, persist, createdAt }` in `sessionStorage` (`nvm_identity_pkce_v1`). `handleAuthCallback()` exchanges `?code=` via `POST /auth/v1/token?grant_type=pkce`, strips `code` and `state` from the URL via `history.replaceState`, and never reads tokens from URL hash fragments.
- **Email/Password Flows:**
  - `signUp()` → `POST /auth/v1/signup` (supports unconfirmed-email gate returning `{ session: null, confirmationRequired: true }`).
  - `signInWithPassword()` → `POST /auth/v1/token?grant_type=password`.
  - `resendConfirmation()` → `POST /auth/v1/resend` (normalizes HTTP `429` into a retryable rate-limit error).
  - `resetPasswordForEmail()` → `POST /auth/v1/recover`.
  - `updatePassword()` / `updateEmail()` → `PUT /auth/v1/user`.
- **Storage Policy:**
  - Default (`persist: false`): `sessionStorage` (`nvm_identity_session_v1`).
  - Opt-in (`persist: true`, "Keep me signed in on this device"): `localStorage` (`nvm_identity_session_v1`).
- **Refresh & Expiry:**
  - `REFRESH_MARGIN_SEC = 60`. `scheduleRefresh()` proactively refreshes 60 seconds before `expires_at`.
  - `refreshSession()` deduplicates concurrent refreshes via `refreshPromise`; on failure it clears both storages and emits `SESSION_EXPIRED`.
  - `getAccessToken()` and `restoreSession()` clear expired sessions and emit `SESSION_EXPIRED` when no refresh token is available or refresh fails.
- **Sign Out:** `signOut("local" | "global")` calls `POST /auth/v1/logout?scope=...` and **always** clears both local storages even if the network request fails.
- **Local-Only Fallback:** When `resolveIdentityConfig()` finds neither `window.__NVM_IDENTITY_CONFIG__` nor `<meta name="nvm-supabase-url">` / `<meta name="nvm-supabase-anon-key">`, `isConfigured()` returns `false`, `#account-btn` displays `Local Mode`, and all auth/cloud calls throw `"Unified Identity is not configured (local-only mode)."` with zero network requests.

---

## 3. Supabase & GitHub Pages Setup

- **Live URL:** `https://adilshaiikk.github.io/prompt-bench/`
- **Repository Pages Settings:** `build_type: legacy`, `source: master` at `/`, `https_enforced: true`.
- **Base-Path Verification:** All asset references in [`index.html`](../index.html) use relative paths (no leading `/`), resolving cleanly under `/prompt-bench/`:
  - `styles.css`
  - `identityClient.js`
  - `app.js`
- **Enabling Cloud Identity (CSP-Safe):**
  > **CSP Note:** [`index.html`](../index.html) enforces `script-src 'self'`. An **inline** `<script>window.__NVM_IDENTITY_CONFIG__ = ...</script>` block will be **blocked by CSP**. Use one of these CSP-safe options:
  1. Copy [`config.example.js`](../config.example.js) to `config.js` with your **public** `supabaseUrl` and `supabaseAnonKey`, and load `<script src="config.js"></script>` **before** `identityClient.js`. (`config.example.js` is intentionally NOT loaded in production `index.html`.)
  2. Or inject `<meta name="nvm-supabase-url" content="https://YOUR_PROJECT_REF.supabase.co" />` and `<meta name="nvm-supabase-anon-key" content="YOUR_PUBLIC_ANON_KEY" />` in `<head>`.
- **Supabase Auth Redirect Allow-List:**
  - Site URL: `https://adilshaiikk.github.io/prompt-bench/`
  - Redirect URLs: `https://adilshaiikk.github.io/prompt-bench/` (add `http://127.0.0.1:8093/` only on the dev project for local testing).
- **Never commit `service_role` keys** or backend secrets to GitHub Pages.

---

## 4. Database Schema

Core and PromptBench resources used with `0001_unified_identity_v2.sql`:

| Resource | Type | Operations Used by PromptBench | Key Columns / Notes |
| :--- | :--- | :--- | :--- |
| `public.profiles` | Table (RLS) | `GET` by `id`, `POST` upsert, `PATCH` `avatar_path` | `id`, `username`, `display_name`, `avatar_path`, `bio`, `account_status` (trigger-protected), `created_at`, `updated_at` |
| `public.user_preferences` | Table (RLS) | `GET` by `user_id`, `POST` upsert | `user_id`, `pb_default_context_window` (`8000`, `32000`, `128000`, `200000`), `babel_*`, `updated_at` |
| `public.security_events` | Table (RLS) | Server/audit logging | `id`, `user_id`, `event_type`, `product`, `metadata_json`, `created_at` |
| `public.migration_receipts` | Table (RLS) | Written by `migrate_local_batch` | `id`, `user_id`, `product`, `local_fingerprint`, `migrated_count`, `created_at` |
| `public.pb_saved_prompts` | Table (RLS) | `GET` ordered by `created_at.desc`, `POST` upsert | `id`, `user_id`, `name`, `snapshot_json`, `created_at` |
| `public.pb_heuristic_runs` | Table (RLS) | `GET` limit `20`, `POST` upsert, `DELETE` by `user_id` | `id`, `user_id`, `experiment_id`, `method`, `snapshot_json`, `created_at` |
| `public.pb_experiments` / `pb_experiment_variants` | Tables (RLS) | Schema-available (not yet written by UI) | Normalized A/B experiment tables with composite FK `(experiment_id, user_id)` |
| `public.migrate_local_batch` | RPC | `POST /rest/v1/rpc/migrate_local_batch` | Args: `p_product`, `p_fingerprint`, `p_payload` (`{ versions, history }`) |
| `avatars` | Storage Bucket (private) | `POST` upload (`x-upsert: true`), `POST` sign, `POST` list, `DELETE` | Key: `${uid}/avatar.${ext}` (`png`, `jpg`, `webp`, max 2 MiB) |
| `delete-account` | Edge Function | `POST /functions/v1/delete-account` | Body: `{ "confirm": true }`, authenticated Bearer JWT |

> **Schema Note:** `user_preferences.pb_default_context_window` allows `8000`, while the UI `<select>` in `index.html` uses `8192`. Map `8192` → `8000` (or widen the CHECK constraint) before wiring `upsertPreferences()` from the UI.

---

## 5. Security Architecture

- **Content Security Policy (`index.html`):**
  ```text
  default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://*.supabase.co; img-src 'self' data: blob: https://*.supabase.co; object-src 'none'; base-uri 'self';
  ```
- **XSS Hardening:** All dynamic HTML injected via `innerHTML` (run history, version history, lint warnings, heuristic results, budget labels) is escaped with `escapeHtml()`.
- **Prototype Pollution Guards:** `syncVarsJsonWithQuickFill()` uses `Object.defineProperty`; `interpolate()` and `lintPrompt()` check `Object.prototype.hasOwnProperty.call(...)`.
- **Avatar Upload Validation (`validateAvatarBytes`):**
  - Enforces max size `2 MiB` (`2,097,152` bytes).
  - Verifies magic bytes for PNG (`89 50 4E 47 0D 0A 1A 0A`), JPEG (`FF D8 FF`), and WebP (`RIFF....WEBP`).
  - Rejects SVG/XML/HTML signatures even if spoofed as `image/png`, and rejects mismatched MIME declarations.
- **Secret Hygiene:** Phase 4 static scan found zero `service_role` keys, JWTs, `sb_secret_`, or private keys in `index.html`, `styles.css`, `app.js`, `identityClient.js`, `config.example.js`, or `package.json`.
- **Destructive-Action Guards:** Preset overwrites with unsaved edits, clearing run history, and account deletion require explicit confirmation via `confirmDestructiveAction()`.
- **URL Hygiene:** OAuth callbacks strip `?code=` and `?state=` from browser history; tokens are never read from URL hash fragments.
- **Asset Footprint (Zero Dependencies):** `index.html` (~14.5 KB), `styles.css` (~10.2 KB), `app.js` (~64.1 KB), `identityClient.js` (~34.0 KB), `config.example.js` (~1.3 KB), `package.json` (~0.5 KB).

---

## 6. Privacy Guide

- **Zero Third-Party LLM Calls:** Prompt authoring, variable interpolation, token estimation, linting, and heuristic scoring execute 100% locally in the browser. Prompts are never sent to OpenAI, Anthropic, Google, or any MT/LLM provider.
- **Local-First Storage:** Without signing in, all data remains exclusively in browser `localStorage` (`promptbench_versions_v1` up to 30 snapshots, `promptbench_history_v1` up to 20 runs).
- **Cloud Sync Scope:** When signed in, only the authenticated user's profile, optional avatar, saved versions, and heuristic runs are stored in Supabase under per-user RLS policies.
- **Consent Gate for Migration:** Local browser data is **never** uploaded automatically upon sign-in; the user must explicitly check the consent box and click **Migrate Local Data**.
- **Cross-Product Transfer:** Exporting to PromptBench Lite downloads a local file (`promptbench-lite.json`); no automatic background transfer occurs.

---

## 7. Data Migration

Implemented via `getLocalMigrationPreview()` and `runConsentMigration()` in [`app.js`](../app.js) and `migrateLocalBatch()` in [`identityClient.js`](../identityClient.js):

1. When a user signs in with existing local versions or history, `#migration-section` displays exact counts.
2. `#migration-run-btn` remains disabled until `#migration-consent-checkbox` is checked.
3. `migrateLocalBatch("prompt-bench", { versions, history })` invokes `POST /rest/v1/rpc/migrate_local_batch` with a fingerprint capped at 128 chars.
4. After the RPC succeeds, the client **reads back** `pb_saved_prompts` and `pb_heuristic_runs` and verifies counts match (`>= versions.length` and `>= Math.min(history.length, 20)`).
5. On any RPC or verification failure, `localStorage` is left **completely intact** and `#migration-retry-btn` is shown for safe retry.
6. The UI invokes `runConsentMigration` with `clearLocalAfterVerify = false` by default, keeping local data until the user chooses otherwise.
7. Cloud-to-local sync (`mapCloudVersionToLocal` / `mapCloudRunToLocal`) unwraps `row.snapshot_json` (with fallback to flat properties) so cross-device snapshots restore properly.

---

## 8. Data Export

- **Heuristic Report Exports (local):**
  - `promptbench-report.json`: Full JSON report from the latest `Run Heuristic Check`.
  - `promptbench-report.md`: Markdown summary via `toMarkdownReport()`.
  - Disabled after edits (`resetStaleReport()`) to prevent exporting stale data.
- **PromptBench Lite Export (local):**
  - `promptbench-lite.json` (`format: "promptbench-lite/v1"`). Blocks export if variables JSON is malformed, prompts are empty, or `{{variables}}` remain unresolved.
- **Account Data Export (cloud + local):**
  - `#account-export-btn` collects `{ exportedAt, product: "prompt-bench", user, profile, versions, history }` and downloads `promptbench-account-export.json` via `downloadFile(content, filename, mimeType)`.
  - Fixed in Phase 4: previously `downloadFile` arguments were swapped at `app.js:1637`.

---

## 9. Account Deletion

Executed via `deleteAccount()` in [`identityClient.js`](../identityClient.js) and `#account-delete-btn` in [`app.js`](../app.js):

1. Confirmation prompt (`confirmDestructiveAction()`) explains that deletion removes account, profile, avatar, and cloud data across all NVM products, leaves local browser data unaffected, and notes that external backups retain deleted records until rotated.
   - Fixed in Phase 4: previously `#account-delete-btn` referenced undefined `confirmFn`.
2. `deleteAvatar()` lists objects under `avatars/${uid}/` and deletes them via the Storage API (`404` ignored; other errors throw a retryable `stage: "storage_cleanup"` error before deleting the auth record, avoiding orphaned Storage blobs).
3. `PATCH /rest/v1/profiles?id=eq.${uid}` clears `avatar_path`.
4. `POST /functions/v1/delete-account` with `{ "confirm": true }` deletes `auth.users` and cascades DB rows.
5. Client clears both `sessionStorage` and `localStorage` and emits `SIGNED_OUT`.

---

## 10. Backup & Restore

- **Supabase Free Tier Constraint:** Automated daily backups and Point-in-Time Recovery (PITR) are **not** included on the `₹0/month` Free tier.
- **Manual Logical Backup Procedure:**
  - Run `pg_dump` (schema + data) from an operator environment using encrypted secrets (never stored in git).
  - Record SHA-256 checksums and export Storage object manifests (`avatars`) separately.
  - Store backups outside the repository and outside any public bucket.
- **Restore Procedure:**
  - Restore into a clean/disposable PostgreSQL/Supabase instance.
  - Re-verify row counts, RLS policies, forced RLS, and triggers before switching traffic or config.
- **Deletion-Retention Note:** External backups retain previously deleted users' records until backup archives are rotated/expired.

---

## 11. Disaster Recovery

- **Emergency Local-Only Fallback (RTO < 5 minutes):**
  Remove `config.js` (or clear `supabaseUrl` / `supabaseAnonKey`) on `master`. GitHub Pages redeploys automatically in ~1 minute and all users immediately fall back to **Local Mode** while preserving browser-local prompts and history.
- **Free-Tier Inactivity Pause:** Free Supabase projects pause after 7 days of inactivity. Resume from the Supabase dashboard and verify `/auth/v1/health` before re-enabling traffic.
- **Secret/Token Compromise:** Revoke sessions or rotate the JWT secret in the Supabase dashboard (forces global re-login across all NVM products).
- **Zero-Cost RPO:** Bounded by the cadence of manual logical `pg_dump` backups (recommend weekly + before every schema change).

---

## 12. Email Configuration (SMTP 429 + Gated Signup)

- **Supabase Free Built-In SMTP:** Strictly rate-limited (**2 emails/hour, org members only**), intended for testing only — unsuitable for public sign-ups, confirmations, or password resets.
- **Rate-Limit Handling:** `identityClient.resendConfirmation()` translates HTTP `429` into a retryable error message (`"Email rate limit exceeded. Please wait before requesting another confirmation email."`).
- **Recommended `₹0/month` Options (before public registration):**
  - Configure Custom SMTP (e.g., **Brevo Free**, up to 300 emails/day, or **Resend Free**, 3,000/month / 100/day — both **require an owned custom domain** with SPF/DKIM/DMARC; sending from `@gmail.com` fails DMARC alignment). Without a custom domain, **Gmail App Password SMTP** (500/day) is suitable only for closed-beta/invite-only testing.
  - Verify signup confirmation, resend, password recovery, and email-change flows end-to-end.
- **Gated Signup Strategy:** Keep registration invite-only or communicate the hourly email cap until custom SMTP is verified on the production project.

---

## 13. Production Deployment

- **Hosting:** GitHub Pages deploys directly from `master` root (`/`) with `https_enforced: true`.
- **Activation Gate (do NOT enable until all prerequisites pass):**
  1. Provision a **dedicated production** Supabase project (separate from dev).
  2. Apply `0001_unified_identity_v2.sql` and verify RLS, forced RLS, triggers, Storage policies, and `delete-account` Edge Function.
  3. Configure Custom SMTP and Auth Site URL / Redirect URLs (`https://adilshaiikk.github.io/prompt-bench/`).
  4. Add external `config.js` (copied from [`config.example.js`](../config.example.js)) with **only** public `supabaseUrl` and `supabaseAnonKey`, loaded before `identityClient.js`.
  5. Run full disposable-account E2E verification (signup → confirm → login → profile → avatar → sync → export → delete → bystander isolation).
- **CI Workflow ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)):** Runs `node --check app.js`, `node --test tests/smoke.test.mjs`, and `node --test tests/docs.test.mjs` on pushes/PRs to `master`/`main`. (Follow-up: also run `node --check identityClient.js` and `node --check config.example.js` in CI to match `npm test`.)

---

## 14. Local Development

```bash
# Serve PromptBench locally (port 8093)
npm start
# or: python -m http.server 8093
# Open http://127.0.0.1:8093

# Run syntax checks and all tests (Node.js 20+)
node --check app.js
node --check identityClient.js
node --check config.example.js
node --test tests/*.test.mjs
```

- **Local-only mode:** Open `http://127.0.0.1:8093` with no `config.js` or `<meta>` tags. The topbar button reads **Local Mode**.
- **Dev Supabase testing:** Copy [`config.example.js`](../config.example.js) to `config.js` locally with dev credentials, load `<script src="config.js"></script>` before `identityClient.js`, and ensure `http://127.0.0.1:8093/` is in the dev project's Redirect URLs. Do **not** commit real dev/prod config into `master` while prod remains gated.

---

## 15. Troubleshooting

| Symptom | Likely Cause | Resolution |
| :--- | :--- | :--- |
| Button reads `Local Mode` | No `window.__NVM_IDENTITY_CONFIG__` or `<meta>` tags loaded | Confirm `config.js` loads before `identityClient.js` and defines both `supabaseUrl` and `supabaseAnonKey`. |
| Config script blocked in console | Inline `<script>` blocked by `script-src 'self'` CSP | Load `config.js` as a same-origin file or use `<meta name="nvm-supabase-*">` tags. |
| Confirmation/reset emails fail or return `429` | Built-in SMTP 2/hour (org members only) limit hit | Wait before retrying; configure custom SMTP (Brevo/Resend Free with a custom domain) before public launch. |
| OAuth callback fails (`Missing PKCE code_verifier`) | Callback opened in a different tab/origin or cleared `sessionStorage` | Restart sign-in in the same tab and origin; verify Redirect URL matches `https://adilshaiikk.github.io/prompt-bench/`. |
| Avatar upload rejected | File > 2 MiB, SVG/HTML, or spoofed MIME | Upload a genuine PNG, JPEG, or WebP <= 2 MiB. |
| Session drops on reload | Token expired without valid refresh token, or `persist` unchecked | Enable **Keep me signed in on this device** for persistence across browser restarts; otherwise sign in again. |
| `503` / network error during sync or login | Supabase paused, unreachable, or offline | Local data stays safe; check Supabase dashboard status and retry once reachable. |
| Migration fails mid-way | Network interruption, RPC error, or verification count mismatch | Verify `localStorage` is still intact, resolve the backend error, and click **Retry Migration**. |

---

## 16. Operational Runbook

### Pre-Launch Checklist

- [x] Fix swapped `downloadFile` arguments in `#account-export-btn` (`app.js`).
- [x] Fix undefined `confirmFn` in `#account-delete-btn` (`app.js`).
- [x] Fix `mapCloudVersionToLocal` / `mapCloudRunToLocal` to unwrap `snapshot_json` (`app.js`).
- [x] Add `config.example.js` (placeholder-only) and link `docs/phase4-production-readiness.md` from `README.md` and `docs/README.md`.
- [x] Add Phase 4 regression tests (expired session, refresh failure, 429 email limit, 503 unavailable, network failure, local-only mode, `snapshot_json` mapping, export/delete guards).
- [ ] Add `node --check identityClient.js` and `node --check config.example.js` to `.github/workflows/ci.yml`.
- [ ] Reconcile `user_preferences.pb_default_context_window` (`8000` vs `8192`) before wiring preferences UI.
- [ ] Provision dedicated prod Supabase project, apply schema/RLS/Storage/`delete-account`, and configure Custom SMTP.
- [ ] Run disposable-account cross-product E2E test and take baseline `pg_dump` backup + restore drill.

### Incident Response Procedure

1. **Triage:** Check `https://adilshaiikk.github.io/prompt-bench/` HTTP status, browser console (CSP/network errors), and Supabase `/auth/v1/health` + dashboard quota gauges.
2. **Contain:** If auth/cloud is degraded or compromised, remove `config.js` on `master` to revert to **Local Mode** immediately.
3. **Remediate:** Rotate secrets / revoke tokens if compromised; resume paused project or restore DB from latest `pg_dump` if needed.
4. **Verify:** Re-run `node --test tests/*.test.mjs`, verify live URLs, and validate one disposable login/sync/delete cycle before re-enabling public cloud identity.
5. **Post-Incident:** Document timeline, root cause, affected users, and add a regression test in [`tests/smoke.test.mjs`](../tests/smoke.test.mjs).
