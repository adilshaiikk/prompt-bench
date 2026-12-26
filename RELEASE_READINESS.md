# PromptBench — Release Readiness

**Status:** Preparation only; no release or deployment performed.

## Version
- Current package metadata: **1.4.1**.
- Application is a zero-dependency static HTML/CSS/JavaScript product.
- Optional unified identity uses browser-delivered public Supabase configuration; never place service-role credentials in client assets.

## Build and test
```bash
npm test
python -m http.server 8093
```

The static application does not currently require a bundling step. Validate from a clean checkout and test the actual browser experience over localhost.

## Release verification
- Test export/import round-trip with PromptBench Lite's `promptbench-lite/v1` contract.
- Test malformed and oversized import files.
- Test local-only mode with no Supabase configuration and verify zero Supabase network requests.
- Test account export and deletion error paths without deleting a real account.
- Confirm 429 rate-limit messaging for signup, resend and password reset.
- Verify keyboard navigation, focus visibility, responsive layout and accessible labels.
- Verify no external dependency is silently downloaded during normal startup.

## Known release gates
- Live Supabase RLS and migration execution have not been independently verified.
- Deployed account-deletion Edge Function source has not been audited.
- Backup/restore runtime has not been demonstrated.
- Public registration must remain gated until email deliverability and backend verification are complete.

No merge, tag, GitHub release, public deployment or package publication is authorized.
