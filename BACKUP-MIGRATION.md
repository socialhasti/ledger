# Business Backup Migration & Recovery Guide (Backup 3.0)

> Keep the original private Backup 3.0 `.json` file outside Git at all times and preserve an untouched copy in a safe folder.

## 1. Create Hasti's Verified Production Account
1. Open `https://stockout-ledger.pages.dev` in Chrome/Edge.
2. Click **Guest • Local** (top right) → **Create Account**.
3. Enter Hasti's name, workspace/company name, email address, and a strong password (min 8 characters). Keep **"Keep me signed in for 15 days"** checked on trusted office devices.
4. Click **Create Private Workspace & Account**.
5. Open the verification email sent from `StockOut Ledger <ledger@mail.clickworthybydtc.com>` and click the `?verifyToken=...` link (or confirm email verification toast).

## 2. Safe Private Backup 3.0 Import
1. Go to **Data & Books** tab → click **Restore JSON Backup** and select the original Backup 3.0 `.json` file.
2. Inspect the **Confirm Backup Restore** modal carefully and verify exact counts:
   - Outgoing Entries: `36` (`508` total outgoing qty)
   - Stock In: `3`
   - Stock Master SKUs: `271`
   - Parties: `8`
   - Books: `5`
3. Click **Replace & Restore**.
   - The server validates the full schema, saves an automatic `pre_restore` safety checkpoint in `ledger_revisions`, and atomically commits the restored head to `stockout-ledger-prod`.
4. Confirm header shows `36 entries • 508 qty` and `Cloud • Rev 2` (or higher).
5. Open **Stock & Audit** and **Reports** to verify reconciliation totals match the original W4 HTML.

## 3. Cross-Device Readback & Fresh Safety Backup
1. Sign in to the same account on a second device (or Incognito window) at `https://stockout-ledger.pages.dev` and confirm `36 entries • 508 qty` loads from Cloudflare D1.
2. Click **Data & Books → Download Complete JSON Backup** to save a fresh timestamped manual backup locally.
3. Resume entering pending daily outgoing challans from 15 December 2026 onward.

## 4. Recovery & Rollback
- **Undo a bad restore or edit**: Click **Cloud • Rev N** → **Cloud Version History** → click **Restore** on any prior `pre_restore`, `daily`, `weekly`, `monthly`, or `autosave` revision.
- **Sync conflict (`409`)**: Never loses data — the **Sync Conflict Detected** modal lets you download both Local and Cloud JSON files before choosing which version to keep.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
