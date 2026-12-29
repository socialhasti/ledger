# Changelog

## 29 Dec 2026 — LEDGER-V5-FIX-002: Permanent Recurring Stocklist Upload & Same-Day Baseline Cutoff (Verified on Staging, Awaiting Prod Approval)
- Root cause: `confirmStockMasterImport()` in `public/index.html` replaced `state.stockMaster` with a newly uploaded OG Stocklist snapshot without updating `state.stockMeta`, leaving `baselineDate` stuck at `2026-12-09` (`includeBaselineDay: true`) and causing all prior transactions to be re-applied a second time. Date-only filtering alone also excluded legitimate post-upload transactions on the same calendar day.
- Upgraded [`public/js/v5-stock-baseline.js`](public/js/v5-stock-baseline.js), [`public/index.html`](public/index.html), [`public/js/v5-sync.js`](public/js/v5-sync.js), [`worker/src/validation.js`](worker/src/validation.js), and [`worker/src/ledger.js`](worker/src/ledger.js):
  - **IST Auto-Baseline & Separate Cutoff/Upload Timestamps**: Full snapshot uploads (`replace`) default to today's `Asia/Kolkata` (IST) business date with `includeBaselineDay: false`, recording `uploadedAt` separately from `baselineCutoffAt` (set for same-day snapshots so post-upload same-day outgoing, stock-in, returns, and multiple uploads on the same day work accurately; omitted for earlier snapshot dates or legacy Backup 3.0 files; missing `createdAt` timestamps are never fabricated).
  - **Two Distinct Modes**: Full Updated OG Stocklist Snapshot (`replace`) vs. Add New SKUs Only (`merge`, which adds only genuinely new SKUs including zero-stock SKUs without altering existing inventory or historical baseline).
  - **Omitted-SKU Protection**: Detects existing SKUs omitted from a full snapshot upload and preserves them at their current computed closing stock by default; intentional removal requires explicit user confirmation.
  - **Recoverable Checkpoints**: Saves a local pre-import checkpoint (`stockout_v5_pre_stock_import_checkpoints`) and automatically promotes the prior cloud revision to a protected `pre_restore` checkpoint in D1 `ledger_revisions` (zero schema changes).
- Updated `public/sw.js` (`stockout-ledger-v5-shell-4`) and documented specification in [`STOCK-BASELINE-RECONCILIATION.md`](STOCK-BASELINE-RECONCILIATION.md).
- Added comprehensive Tests A–H in `tests/stock-baseline-reconciliation.test.js`; full Vitest suite passes **25/25** (preserving `LEDGER-V5-FIX-001` daily OUT export).
- Production (`main`) remains untouched pending explicit owner approval after staging verification.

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
