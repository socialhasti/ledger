# Changelog

## 29 Dec 2026 — LEDGER-V5-FIX-002: Baseline Snapshot Import Guard (Verified on Staging, Awaiting Prod Approval)
- Root cause: `confirmStockMasterImport()` in `public/index.html` replaced `state.stockMaster` with a newly uploaded OG Stocklist snapshot without prompting for or updating `state.stockMeta` (`baselineDate` / `includeBaselineDay`). When an updated closing stocklist was uploaded mid-stream, `baselineDate` stayed at `2026-12-09` (`includeBaselineDay: true`), causing all prior transactions to be re-applied a second time (double-deducting outgoing entries and double-adding stock-in / returns).
- Added [`public/js/v5-stock-baseline.js`](public/js/v5-stock-baseline.js) (`StockOutV5StockBaseline`) and updated `#stockImportModal` & `confirmStockMasterImport()` in `public/index.html`:
  - Auto-recommends the safe `baselineDate` and `includeBaselineDay` when replacing Stock Master on a ledger with existing history (closing snapshot excludes same-day entries; next-day opening snapshot includes today while excluding prior days; fresh ledger & merge mode preserve existing `stockMeta`).
  - Displays a live impact notice inside `#stockImportModal` warning whenever existing outgoing, stock-in, or return entries fall inside the selected baseline window.
  - Saves `stockMeta` atomically alongside `stockMaster` so UI and cloud sync capture both in a single revision while preserving the exact W4 `stockMeta` schema.
- Updated `public/sw.js` (`stockout-ledger-v5-shell-3`) to cache `/js/v5-stock-baseline.js`.
- Added `tests/stock-baseline-reconciliation.test.js` (7 tests); full Vitest suite passes **26/26**.
- Deployed and verified live on staging (`https://v5-staging.stockout-ledger.pages.dev`, deployment `a5cc8f47`). Production (`main`) remains untouched pending owner approval.

## 24 Dec 2026 — LEDGER-V5-FIX-001: Daily OUT Excel Export Correction (Live on Production & Staging)
- Added [`public/js/v5-stock-export.js`](public/js/v5-stock-export.js) and updated `#exportUpdatedStockXlsxBtn` in `public/index.html` so the Main Updated Stock List Excel export (`Updated_Stock_List_as_on_*.xlsx`):
  - Populates `Challan Out (-)` strictly with same-day outgoing entries matching the report generation date in `Asia/Kolkata` (IST), excluding previous/backdated entries.
  - Adds minimal `Out Date & Time (IST)` column containing actual recorded transaction timestamps (`entry.createdAt`) in IST (preserving multiple same-day timestamps; leaving blank when no qualifying entries exist or when older records lack timestamps; never substituting download time).
  - Keeps `Product Quantity (Stock)` (cumulative available stock), `OG Opening Stock`, `Stock In (+)`, `Goods Return (+)`, `Brand / Note`, and all other UI/calculations/exports completely unchanged.
- Updated `public/sw.js` (`stockout-ledger-v5-shell-2`) to cache `/js/v5-stock-export.js` without clearing `localStorage` or `IndexedDB`.
- Added `tests/daily-out-excel-export.test.js` (3 tests); full Vitest suite passes **19/19**.
- Verified on staging (`https://v5-staging.stockout-ledger.pages.dev`, `dd06262c`), approved by owner, merged into `main`, and deployed to production (`https://stockout-ledger.pages.dev`, `ef60d658`) with 100% production D1 data preservation.

## 18 Dec 2026 — Production Launch (`https://stockout-ledger.pages.dev`)
- Configured authorized sender `EMAIL_FROM="StockOut Ledger <ledger@mail.clickworthybydtc.com>"` alongside encrypted `RESEND_API_KEY` and `APP_SECRET` on Cloudflare Pages Production.
- Hardened `worker/src/auth.js` (`sendAuthEmail`) so missing `RESEND_API_KEY` under `EMAIL_PROVIDER=resend` never falls back silently.
- Verified Cloud offline-to-online reconnection sync on staging via headless Chromium CDP (`Offline • Queued` → `Cloud • Rev 1`).
- Merged `v5-staging` → `main` (`--no-ff`) and deployed production to `https://stockout-ledger.pages.dev` (`https://48e005bc.stockout-ledger.pages.dev`).
- Passed **9/9** live production smoke, security, Resend trigger, email verification enforcement, conflict, restore/rollback, and prod/staging D1 isolation checks; purged synthetic test rows from `stockout-ledger-prod`.
- Added context-recovery & migration docs (`FORGOTTEN-CONTEXT.md`, `LAST-SESSION-STATUS.md`, `BACKUP-MIGRATION.md`), updated all tracking MDs, and regenerated final `release/stockout-ledger-v5-source.zip`.

## 17 Dec 2026 — Staging Deployment, Browser QA & Production D1 Prep
- Preserved untouched W4 baseline (`69717db`), implemented V5 (`bd2dca3`), passed 16/16 Vitest tests, local W4 vs V5 Chromium QA, live staging API/browser/offline checks, and created/migrated `stockout-ledger-staging` & `stockout-ledger-prod`.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
