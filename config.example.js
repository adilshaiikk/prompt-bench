/**
 * PromptBench — Unified Identity Configuration Template (Public Values Only)
 *
 * Copy to `config.js` (or your host-specific config script) and load it
 * BEFORE `identityClient.js` and `app.js` in `index.html`:
 *
 *   <script src="config.js"></script>
 *   <script src="identityClient.js"></script>
 *   <script src="app.js"></script>
 *
 * IMPORTANT:
 * - Content-Security-Policy in `index.html` sets `script-src 'self'`, so do NOT
 *   paste an inline `<script>` block for config; serve it as a same-origin file
 *   OR use the `<meta>` tag alternative below:
 *
 *     <meta name="nvm-supabase-url" content="https://YOUR_PROJECT_REF.supabase.co" />
 *     <meta name="nvm-supabase-anon-key" content="YOUR_PUBLIC_ANON_KEY" />
 *
 * - NEVER put `service_role` keys, database passwords, SMTP credentials, or
 *   OAuth client secrets in this file or any browser-delivered asset.
 * - Without `supabaseUrl` and `supabaseAnonKey`, PromptBench automatically runs
 *   in local-only mode using browser `localStorage`.
 */
(function (root) {
  "use strict";

  root.__NVM_IDENTITY_CONFIG__ = {
    supabaseUrl: "https://YOUR_PROJECT_REF.supabase.co",
    supabaseAnonKey: "YOUR_PUBLIC_ANON_KEY"
  };
})(typeof window !== "undefined" ? window : globalThis);
