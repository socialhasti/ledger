# Current status

## Production Preparation Complete (Awaiting Resend Secrets & Owner Approval)
- **GitHub Branch**: `v5-staging` on `https://github.com/socialhasti/ledger.git` (baseline `69717db` and V5 commit `bd2dca3` preserved).
- **Verified Live Staging URL**: `https://v5-staging.stockout-ledger.pages.dev` (deployment `https://6a45358d.stockout-ledger.pages.dev`).
- **Approved Production URL**: `https://stockout-ledger.pages.dev` (Pages project `stockout-ledger` — **do NOT rename/recreate**; production NOT deployed yet).
- **Staging D1**: `stockout-ledger-staging` (`1386b9e9-d85c-4be4-a0e5-722f58ad6c82`, APAC) — isolated & live.
- **Production D1**: `stockout-ledger-prod` (`efe653d2-7969-42a2-8481-db3eabcc8ca1`, APAC) — created, `migrations/0001_initial.sql` applied remotely (11 tables verified), bound to `stockout-ledger` Pages **Production** environment (`DB`) and recorded in `wrangler.toml`.
- **Production Pages Config**: `APP_ENV=production`, `EMAIL_PROVIDER=resend`, `REQUIRE_EMAIL_VERIFICATION=true`, and distinct 32-byte encrypted `APP_SECRET` bound on `production` (`preview` untouched).
- **Offline Browser Verification (Staging)**: **PASS** via headless Chromium CDP (`msedge.exe`) with `Network.emulateNetworkConditions({ offline: true })`: verified `sw.js` active (`stockout-ledger-v5-shell-1`), 8 shell assets cached, 0 `/api/*` entries cached, offline reload rendered app + `XLSX`, offline Guest entry (`1 entries • 3 qty`) persisted across a second offline reload.

## Remaining Before Production Launch (Requires User Input & Approval)
1. **Resend Credentials**: Add `RESEND_API_KEY` (encrypted secret) and `EMAIL_FROM` (verified Resend sender domain) to Cloudflare Pages Production (and optionally test email verification/recovery).
2. **Owner Approval**: Explicit approval to merge `v5-staging` → `main` and deploy `https://stockout-ledger.pages.dev`.
3. **Post-Launch Migration**: Safely restore private Backup 3.0 JSON into the owner production workspace.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
