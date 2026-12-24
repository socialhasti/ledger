# Current status

## Active Staging Fix — LEDGER-V5-FIX-001 (24 Dec 2026 — Awaiting Owner Staging Inspection)
- **Branch**: `v5-staging` (deployed to `https://v5-staging.stockout-ledger.pages.dev` ONLY; `main` and production `https://stockout-ledger.pages.dev` remain untouched at `6c56886`).
- **Targeted Change**: Main Updated Stock List Excel export (`#exportUpdatedStockXlsxBtn` via `public/js/v5-stock-export.js`) now scopes `Challan Out (-)` strictly to the report date in `Asia/Kolkata` (IST) and includes actual recorded IST timestamps in `Out Date & Time (IST)` without altering cumulative available stock or any other calculation/export.
- **Verification**: Full Vitest suite **19/19 PASS** (including `tests/daily-out-excel-export.test.js` with real SheetJS `.xlsx` round-trip, IST midnight boundary, backdated entry exclusion, and missing-timestamp preservation).

## Production Live & Verified (18 Dec 2026 — Untouched)
- **Production Website**: `https://stockout-ledger.pages.dev` (deployment `https://48e005bc.stockout-ledger.pages.dev`, `main` branch).
- **Staging Website**: `https://v5-staging.stockout-ledger.pages.dev` (`v5-staging` branch).
- **GitHub Repository**: `https://github.com/socialhasti/ledger` (`main` and `v5-staging` synced; untouched W4 baseline `69717db` and V5 commit `bd2dca3` preserved).
- **Databases (Strictly Isolated, Free Tier)**:
  - **Production D1**: `stockout-ledger-prod` (`efe653d2-7969-42a2-8481-db3eabcc8ca1`, APAC, 11 tables, cleaned to 0 synthetic users after smoke tests — ready for Hasti's workspace).
  - **Staging D1**: `stockout-ledger-staging` (`1386b9e9-d85c-4be4-a0e5-722f58ad6c82`, APAC, 11 tables).
- **Production Auth & Email**:
  - `APP_ENV="production"`, `EMAIL_PROVIDER="resend"`, `EMAIL_FROM="StockOut Ledger <ledger@mail.clickworthybydtc.com>"`, `REQUIRE_EMAIL_VERIFICATION="true"`.
  - Encrypted secrets bound: `APP_SECRET` (distinct from staging) and `RESEND_API_KEY`.
- **Verified Acceptance Results**:
  - Automated Vitest: **16/16 PASS**
  - Local W4 vs V5 Side-by-Side Chromium QA: **PASS**
  - Live Staging API/D1 (`8/8`), Browser (`4/4`), True Offline Guest + Cloud Reconnect CDP (`2/2`): **PASS**
  - Live Production Smoke & Isolation Suite: **9/9 PASS**

## Next Step (Owner Business Migration)
- Follow `BACKUP-MIGRATION.md` to register Hasti's verified account on `https://stockout-ledger.pages.dev`, verify email delivery to her real inbox, import the original private Backup 3.0 JSON, confirm counts (`36` entries / `508` qty, `3` stock-in, `271` SKUs, `8` parties, `5` books), and resume daily entries from 15 December 2026.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
