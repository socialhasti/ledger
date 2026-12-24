# Current status

## Production Live & Verified — LEDGER-V5-FIX-001 Deployed (24 Dec 2026)
- **Production Website**: `https://stockout-ledger.pages.dev` (deployment `https://ef60d658.stockout-ledger.pages.dev`, `main` branch).
- **Staging Website**: `https://v5-staging.stockout-ledger.pages.dev` (`v5-staging` branch, synced with `main`).
- **LEDGER-V5-FIX-001**: Main Updated Stock List Excel export (`#exportUpdatedStockXlsxBtn` via `public/js/v5-stock-export.js`) is LIVE on production — `Challan Out (-)` strictly reflects same-day `Asia/Kolkata` (IST) outgoing entries and `Out Date & Time (IST)` preserves actual recorded timestamps without altering cumulative stock calculations or any other export.
- **Verification**: Full Vitest suite **19/19 PASS**; live production CDP check verified `sw.js` (`stockout-ledger-v5-shell-2`) active with `localStorage` preserved, `hasApiCached=false`, `S.82` `OUT=13` / cumulative `72` / IST timestamps intact, and `stockout-ledger-prod` counts identical pre- and post-deploy (`1` user, `1` workspace, `52` revisions, `3` sessions).

## Infrastructure Snapshot (18–24 Dec 2026)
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
