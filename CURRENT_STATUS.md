# Current status

## Session Closeout (17 Dec 2026) — Safe to Shut Down
- **GitHub Repository (`v5-staging`)**: Synced with `https://github.com/socialhasti/ledger.git`; working tree clean; baseline `69717db` and V5 commit `bd2dca3` preserved.
- **Verified Live Staging URL**: `https://v5-staging.stockout-ledger.pages.dev` (deployment `https://6a45358d.stockout-ledger.pages.dev`).
- **Approved Production URL**: `https://stockout-ledger.pages.dev` (Pages project `stockout-ledger` — do not rename or recreate; production NOT deployed yet).
- **Staging D1 Database**: `stockout-ledger-staging` (`1386b9e9-d85c-4be4-a0e5-722f58ad6c82`, APAC) migrated (`migrations/0001_initial.sql`, 11 tables) and bound to `preview` (`APP_ENV=staging`, encrypted `APP_SECRET`, `EMAIL_PROVIDER=console`).
- **Completed Verification**:
  - Phase 1: Security hardening, fail-closed `APP_SECRET`, secret/private-data scan clean, 16/16 Vitest tests passing.
  - Phase 2: Local W4 vs V5 side-by-side Chromium regression passed across all 8 tabs, Guest workflows, Backup 3.0, multi-tenant isolation, 2-tab `409` conflict resolution, `VIEWER` enforcement, and Cloud Version History restore.
  - Phase 5: Live staging smoke tests passed (**8/8** API & D1 checks + **4/4** live Chromium browser checks on `https://v5-staging.stockout-ledger.pages.dev`).
- **Release Package**: `release/stockout-ledger-v5-source.zip` regenerated and verified clean (zero secrets, `node_modules`, `.wrangler`, or real backups).

## Remaining Tasks (See `NEXT-STEPS.md`)
1. Manual Chrome DevTools offline reload test on `https://v5-staging.stockout-ledger.pages.dev`.
2. Resend free-tier email setup (`RESEND_API_KEY`, `EMAIL_FROM`) & live email verification / password recovery test.
3. Production D1 (`stockout-ledger-prod`) creation & migration (`wrangler.toml` `REPLACE_WITH_PRODUCTION_D1_DATABASE_ID`).
4. Production Pages bindings/secrets & deployment to `https://stockout-ledger.pages.dev` (after explicit owner approval).
5. Safe migration of private Backup 3.0 JSON into the owner production workspace.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
