# Next Steps — Production Inventory Recovery (LEDGER-V5-FIX-002)

> **Project**: `stockout-ledger` (Cloudflare Pages — **do NOT rename or recreate this project**)
> - **Live Production URL**: `https://stockout-ledger.pages.dev` (deployment `beee5ac8`, `LEDGER-V5-FIX-002` LIVE)
> - **Live Staging URL**: `https://v5-staging.stockout-ledger.pages.dev` (deployment `8fce30e3`, synced with `main`)
> - **GitHub Repository**: `https://github.com/socialhasti/ledger` (`main` and `v5-staging` synchronized)

---

## Completed
- [x] **LEDGER-V5-FIX-001 & LEDGER-V5-FIX-002 Live on Production**: Deployed to `https://stockout-ledger.pages.dev` (`beee5ac8`), `25/25` Vitest PASS, live staging E2E PASS, `sw.js` (`stockout-ledger-v5-shell-4`) active, `stockout-ledger-prod` counts preserved (`1` user, `1` workspace, `56` revisions, `3` sessions).
- [x] **Private Pre-Recovery Backup Captured**: `F:\Tools\backup JSON- STOCK LEDGER\stockout_pre_recovery_29-12-26_rev131.json` (live head `Rev 131`).

- [x] **Production Inventory Recovery Committed (`Rev 132`)**: Option B baseline recovery applied (`baselineDate: "2026-12-28"`, `includeBaselineDay: false`, `274/274` SKUs exact match, `SB.72 = 6 pcs`, `totalClosing = 32,322 pcs`, `Rev 131` preserved as `pre_restore`, `0` deleted transactions). Private post-recovery backup saved at `F:\Tools\backup JSON- STOCK LEDGER\stockout_post_recovery_29-12-26_rev132.json`.

## Ready for Normal Daily Operations
- Refresh `https://stockout-ledger.pages.dev` on active devices to pull `Rev 132` and activate `stockout-ledger-v5-shell-4`. Resume normal daily entries, recurring full OG Stocklist uploads, and partial new-SKU additions.
```powershell
$env:Path = "C:\Users\Admin\.local\tools\node;C:\Users\Admin\.local\tools\git\cmd;" + $env:Path
cd C:\Users\Admin\.gemini\antigravity\scratch\stockout-ledger-v5
git checkout main
git merge --no-ff v5-staging
git push origin main
npx.cmd wrangler pages deploy public --project-name=stockout-ledger --branch=main
```

### 3. Live Production Email & Health Verification
1. Verify `https://stockout-ledger.pages.dev/api/health` returns `200 OK` with `env: "production"`.
2. Register the owner account on `https://stockout-ledger.pages.dev`, confirm real verification email arrives via Resend, click `?verifyToken=...`, and verify password recovery (`?resetToken=...`) works.

### 4. Safe Business Backup Migration
1. Keep the private Backup 3.0 JSON file outside Git at all times.
2. Sign in to the owner account on `https://stockout-ledger.pages.dev`.
3. Open **Data & Books → Restore JSON Backup**, upload the private Backup 3.0 `.json` file, verify counts in the **Confirm Backup Restore** modal (36 entries / 508 qty, 3 stock-in, 271 SKUs, 8 parties, 5 books), and click **Replace & Restore**.
4. Verify **Stock & Audit** reconciliation and **Reports** match W4 exactly.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
