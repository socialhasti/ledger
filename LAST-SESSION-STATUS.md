# Last Session Status

Updated: 29 December 2026

## Production Launch & LEDGER-V5-FIX-002 Checkpoint
- **Production Website**: `https://stockout-ledger.pages.dev` (`main` branch, deployment `https://beee5ac8.stockout-ledger.pages.dev`, includes `LEDGER-V5-FIX-001` & `LEDGER-V5-FIX-002`).
- **Staging Website**: `https://v5-staging.stockout-ledger.pages.dev` (`v5-staging` branch, deployment `https://8fce30e3.stockout-ledger.pages.dev`, synced with `main`).
- **GitHub Repository**: `https://github.com/socialhasti/ledger` (untouched W4 baseline `69717db` and V5 commit `bd2dca3` preserved).
- **Databases (Strictly Isolated)**:
  - Production D1: `stockout-ledger-prod` (`efe653d2-7969-42a2-8481-db3eabcc8ca1`, 11 tables).
  - Staging D1: `stockout-ledger-staging` (`1386b9e9-d85c-4be4-a0e5-722f58ad6c82`, 11 tables).
- **Email & Auth (Production)**:
  - `EMAIL_PROVIDER=resend`, `EMAIL_FROM="StockOut Ledger <ledger@mail.clickworthybydtc.com>"`, `REQUIRE_EMAIL_VERIFICATION=true`.
  - Encrypted secrets bound on Production: `APP_SECRET` (distinct from staging) and `RESEND_API_KEY`.
- **Verified Tests**:
  - Automated Vitest: `16/16 PASS`
  - Local W4 vs V5 Chromium QA: `PASS`
  - Live Staging API/D1 (`8/8`), Browser (`4/4`), True Offline Guest + Cloud Reconnect CDP (`2/2`): `PASS`
  - Live Production Smoke & Isolation Suite: see `TESTING.md`.

## Pending Business Operation
- Owner (Hasti) registers verified account on `https://stockout-ledger.pages.dev` and safely imports the private Backup 3.0 JSON following `BACKUP-MIGRATION.md` to resume pending entries from 15 December 2026.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
