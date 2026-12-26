# Unified Identity & Cloud Sync Guide (PromptBench)

> **Current Production Status:** Cloud identity is **not yet activated** on `https://adilshaiikk.github.io/prompt-bench/`. Without `window.__NVM_IDENTITY_CONFIG__`, the app runs in local-only mode.

## Architecture & Cross-Origin Behavior
- **Provider:** Shared Supabase Auth + PostgreSQL (RLS) + Supabase Storage (`avatars`) + `delete-account` Edge Function.
- **PKCE & Storage:** `S256` PKCE with `sessionStorage` default and opt-in `localStorage` persistence.
- **Origin Isolation:** Sessions are origin-specific (`https://adilshaiikk.github.io/prompt-bench/` vs `https://promptbench-lite.amplify.app/`). No silent cross-domain SSO is claimed.

## Production Configuration (GitHub Pages)
Initialize public configuration before `identityClient.js` and `app.js` load:

```html
<script>
  window.__NVM_IDENTITY_CONFIG__ = {
    supabaseUrl: "https://YOUR_PROJECT_REF.supabase.co",
    supabaseAnonKey: "YOUR_PUBLIC_ANON_KEY"
  };
</script>
```

Add `https://adilshaiikk.github.io/prompt-bench/` to Supabase Auth Redirect URLs. Never include `service_role` keys.

## Email Onboarding & ₹0/month SMTP Limitation
- Supabase Free built-in SMTP is capped at **2–4 emails/hour**. Configure Custom SMTP (e.g., Brevo Free, 300/day with verified sender) before enabling public registration.

## Data Persistence, Export & Account Deletion
- **Cloud Sync:** `pb_saved_prompts` and `pb_heuristic_runs` are RLS-protected per user. Consent-based migration preserves `localStorage` until verified.
- **Export & Deletion:** Users can export profile, saved versions, and history as JSON (`Export My Data`) or trigger `Delete Account`, which cleans up Storage objects via the Storage API and deletes `auth.users`. External backups (if any) retain deleted data until rotated.
