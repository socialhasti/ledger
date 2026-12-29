# Stock Baseline Reconciliation & Recurring OG Stocklist Upload Specification

## Purpose
This document defines the permanent, production-safe reconciliation and Stock Master upload workflow implemented under **LEDGER-V5-FIX-002** so that recurring OG Stocklist uploads (same-day, daily, weekly, monthly, or whenever new SKUs are introduced) never double-deduct historical challans, never ignore legitimate post-upload same-day entries, and never silently delete omitted SKUs.

## 1. Two Distinct Stocklist Operations
1. **Upload Updated OG Stocklist (Full Snapshot & New Baseline)** (`mode = "replace"`):
   - Updates quantities for all SKUs in the uploaded file, automatically adds newly introduced SKUs, and retains zero-stock SKUs.
   - Establishes a new confirmed baseline (`baselineDate`, `includeBaselineDay`, `baselineCutoffAt`, `uploadedAt`).
   - Detects any existing SKUs omitted from the uploaded file and preserves them at their current computed closing stock by default (explicit confirmation required to intentionally remove omitted SKUs).
   - Creates a recoverable checkpoint before mutation (local `stockout_v5_pre_stock_import_checkpoints` + Cloud Version History `pre_restore` protection).
2. **Add New SKUs Only (Partial File)** (`mode = "merge"`):
   - Adds only genuinely new SKUs (including zero-stock SKUs) without altering any existing SKU's opening quantity, computed closing stock, or historical baseline metadata.

## 2. Canonical Baseline & Cutoff Rules
Shared identically by `public/js/v5-stock-baseline.js`, `public/index.html`, and `worker/src/validation.js`:

- `stockMeta` schema (100% backward-compatible with Backup 3.0):
  ```json
  {
    "baselineDate": "YYYY-MM-DD",
    "includeBaselineDay": false,
    "baselineCutoffAt": 1798551000000,
    "uploadedAt": 1798551000000
  }
  ```
  - `uploadedAt` records the actual upload timestamp separately from the effective cutoff.
  - `baselineCutoffAt` is set only when `includeBaselineDay === false` and `baselineDate` equals the current `Asia/Kolkata` (IST) business date. When the user selects an earlier snapshot date (e.g., yesterday's closing stock) or checks `includeBaselineDay`, `baselineCutoffAt` is omitted so date-level boundary rules apply.
- Transaction inclusion (`isTransactionInBaselineWindow(record, stockMeta)`):
  - `record.date > baselineDate` → **Included** (all future calendar days).
  - `record.date < baselineDate` → **Excluded** (all prior calendar days, including backdated entries created later).
  - `record.date === baselineDate`:
    - `includeBaselineDay === true` → **Included** (opening stock of that date).
    - `includeBaselineDay === false`:
      - If `baselineCutoffAt` is a valid epoch ms AND `record.createdAt` is a valid epoch ms → **Included only if `record.createdAt > baselineCutoffAt`** (enables same-day post-upload outgoing, stock-in, returns, and multiple uploads on the same day).
      - Otherwise (date-only cutoff or older record missing `createdAt` — missing timestamps are never fabricated) → **Excluded**.

## 3. Data Safety & Rollback
- Historical outgoing entries, stock-in entries, goods returns, accounts, and cloud revisions are never deleted during a Stock Master upload.
- Every full snapshot upload saves a local checkpoint (last 5) and protects the prior cloud revision as `pre_restore` in D1 `ledger_revisions`.
- Concurrent multi-device edits continue to fail closed with atomic CAS (`409 REVISION_CONFLICT`).

## 4. Verification Summary
- Automated Vitest regression suite (`npm test`): **25/25 PASS** (including mandatory Tests A–H in `tests/stock-baseline-reconciliation.test.js` and `LEDGER-V5-FIX-001` daily OUT Excel export in `tests/daily-out-excel-export.test.js`).
- Staging verification: deployed and verified on `https://v5-staging.stockout-ledger.pages.dev` before production approval.
