# Human / AI handoff

- **Production Website (LIVE — Untouched at `6c56886`)**: `https://stockout-ledger.pages.dev` (`main` branch, deployment `https://48e005bc.stockout-ledger.pages.dev`).
- **Staging Website (`v5-staging` — LEDGER-V5-FIX-001 Deployed)**: `https://v5-staging.stockout-ledger.pages.dev` (Daily OUT + IST timestamp correction for Main Updated Stock List `.xlsx` export; awaiting explicit owner approval before merging to `main` and deploying production).
- **GitHub Repository**: `https://github.com/socialhasti/ledger` (`main` & `v5-staging` synced; W4 baseline `69717db` and V5 commit `bd2dca3` preserved).
- **Databases**: `stockout-ledger-prod` (`efe653d2-7969-42a2-8481-db3eabcc8ca1`, clean 0 users/workspaces) and `stockout-ledger-staging` (`1386b9e9-d85c-4be4-a0e5-722f58ad6c82`) strictly isolated.
- **Email & Auth**: `EMAIL_PROVIDER=resend`, `EMAIL_FROM="StockOut Ledger <ledger@mail.clickworthybydtc.com>"`, `REQUIRE_EMAIL_VERIFICATION=true`, encrypted `APP_SECRET` and `RESEND_API_KEY` bound on Production.
- **Immediate Business Action**: Follow `BACKUP-MIGRATION.md` to create Hasti's verified production account on `https://stockout-ledger.pages.dev`, import the original private Backup 3.0 JSON, verify counts (`36` entries / `508` qty, `3` stock-in, `271` SKUs, `8` parties, `5` books), download a fresh backup, and resume daily entries from 15 December 2026.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
