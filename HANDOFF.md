# Human / AI handoff

- **GitHub Branch**: `v5-staging` on `https://github.com/socialhasti/ledger.git` (W4 baseline `69717db` and V5 commit `bd2dca3` preserved).
- **Approved Production URL**: `https://stockout-ledger.pages.dev` (do NOT rename or recreate Pages project `stockout-ledger`; production NOT deployed yet).
- **Verified Live Staging URL**: `https://v5-staging.stockout-ledger.pages.dev` (deployment `https://6a45358d.stockout-ledger.pages.dev`), backed by `stockout-ledger-staging` D1 (`1386b9e9-d85c-4be4-a0e5-722f58ad6c82`).
- **Production D1 & Bindings Ready**: `stockout-ledger-prod` (`efe653d2-7969-42a2-8481-db3eabcc8ca1`, 11 tables migrated) bound to `stockout-ledger` Production (`APP_ENV=production`, `EMAIL_PROVIDER=resend`, `REQUIRE_EMAIL_VERIFICATION=true`, encrypted `APP_SECRET`).
- **Verification**: 16/16 Vitest tests, local W4 vs V5 Chromium QA, 8/8 live staging API/D1 smoke tests, 4/4 live staging browser smoke checks, and headless Chromium CDP true-offline reload/edit verification **PASSED**.
- **Only Remaining Prerequisites**: Add `RESEND_API_KEY` + verified `EMAIL_FROM` in Cloudflare Pages Production, obtain explicit owner approval, deploy `main` to `https://stockout-ledger.pages.dev`, verify live Resend email verification/recovery, and restore the private Backup 3.0 JSON into the owner workspace.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
