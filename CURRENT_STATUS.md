# Current status

## Production Live & Verified — LEDGER-V5-FIX-002 Deployed (29 Dec 2026)
- **Production Website**: `https://stockout-ledger.pages.dev` (deployment `https://beee5ac8.stockout-ledger.pages.dev`, `main` branch).
- **Staging Website**: `https://v5-staging.stockout-ledger.pages.dev` (deployment `https://8fce30e3.stockout-ledger.pages.dev`, `v5-staging` branch, synced with `main`).
- **LEDGER-V5-FIX-002**: Permanent recurring OG Stocklist upload & same-day baseline cutoff (`public/js/v5-stock-baseline.js`, `public/index.html`, `public/js/v5-sync.js`, `worker/src/validation.js`, `worker/src/ledger.js`, `public/sw.js` `stockout-ledger-v5-shell-4`) is LIVE on production — supports multiple same-day uploads, subsequent same-day outgoing/stock-in/return transactions, partial new-SKU additions without resetting baseline, omitted-SKU preservation guard, and automatic `pre_restore` cloud checkpoints.
- **LEDGER-V5-FIX-001**: Main Updated Stock List Excel export (`#exportUpdatedStockXlsxBtn` via `public/js/v5-stock-export.js`) remains LIVE and verified (`3/3` passing).
- **Verification**: Full Vitest suite **25/25 PASS** (including Tests A–H); live staging browser E2E PASS; live production HTTP/SW v4/API health PASS; `stockout-ledger-prod` counts identical pre- and post-deploy (`1` user, `1` workspace, `56` revisions, `3` sessions; current head `Rev 131`).
- **Actual Inventory Recovery COMPLETE (`Rev 132`)**: Executed Option B atomically on `stockout-ledger-prod` (`Rev 131` preserved as `pre_restore` checkpoint; `Rev 132` `manual` active). Verified all **274/274 SKUs** against `OG_Stocklist_Template.xlsx` (`0` mismatches, `SB.72 = 6 pcs`, `GS.1/GS.3/GS.6/GS.7 = 0`, `PC.4 = -1`, `TC.19 = -6`, `totalClosing = 32,322 pcs`, `baselineDate = "2026-12-28"`, `includeBaselineDay = false`, all `425` outgoing / `22` stock-in / `9` goods returns preserved). Private backups archived at `F:\Tools\backup JSON- STOCK LEDGER\stockout_pre_recovery_29-12-26_rev131.json` and `stockout_post_recovery_29-12-26_rev132.json`.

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
