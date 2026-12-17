# Current status

## Completed & Live on Staging
- **GitHub Branch**: `v5-staging` pushed to `https://github.com/socialhasti/ledger.git` (preserving baseline `69717db` and V5 commit `bd2dca3`).
- **Cloudflare Staging URL**: `https://v5-staging.stockout-ledger.pages.dev` (deployment `https://6a45358d.stockout-ledger.pages.dev`).
- **Cloudflare Staging Infrastructure (Free Tier)**:
  - Pages project: `stockout-ledger` (`env.preview` configured in `wrangler.toml` with `APP_ENV=staging`).
  - Staging D1 database: `stockout-ledger-staging` (`1386b9e9-d85c-4be4-a0e5-722f58ad6c82`, APAC) with `migrations/0001_initial.sql` applied remotely (11 tables verified).
  - Encrypted `APP_SECRET` bound on `preview`, `EMAIL_PROVIDER=console`, `REQUIRE_EMAIL_VERIFICATION=false`.
- **Verification Completed**:
  - Phase 1: Security audit, fail-closed `APP_SECRET` check, secret/path scan clean, 16/16 Vitest tests passing.
  - Phase 2: Local W4 vs V5 side-by-side Chromium regression passed across all 8 tabs, Guest workflows, Backup 3.0, multi-tenant isolation, 2-tab `409` conflict resolution, `VIEWER` restriction, and Cloud Version History restore.
  - Phase 5: Live staging smoke tests passed (**8/8** API & D1 checks + **4/4** live Chromium browser checks on `https://v5-staging.stockout-ledger.pages.dev`).

## Pending (Requires Owner Approval)
- Production D1 creation (`stockout-ledger-prod`), production Resend email secret setup (`RESEND_API_KEY`, `EMAIL_FROM`), and production deployment (`main` branch).
- Manual Chrome DevTools offline reload toggle verification on `https://v5-staging.stockout-ledger.pages.dev`.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
