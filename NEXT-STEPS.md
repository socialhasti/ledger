# Next Steps — Final Production Launch Checklist

> **Project**: `stockout-ledger` (Cloudflare Pages — **do NOT rename or recreate this project**)
> - **Approved Production URL**: `https://stockout-ledger.pages.dev`
> - **Verified Live Staging URL**: `https://v5-staging.stockout-ledger.pages.dev`
> - **GitHub Repository**: `https://github.com/socialhasti/ledger` (`v5-staging` branch; merge to `main` on production launch)

---

## Completed Production Prerequisites
- [x] **Offline Browser Verification (`PASS`)**: Verified on `https://v5-staging.stockout-ledger.pages.dev` via headless Chromium CDP (`offline: true`) — `sw.js` active (`stockout-ledger-v5-shell-1`), 0 `/api/*` cached, offline reload & Guest edits persist across reloads.
- [x] **Production D1 Database (`stockout-ledger-prod`)**: Created (`efe653d2-7969-42a2-8481-db3eabcc8ca1`, APAC), `migrations/0001_initial.sql` applied remotely (11 tables verified), and ID updated in `wrangler.toml`.
- [x] **Production Pages Bindings & `APP_SECRET`**: Configured on `stockout-ledger` **Production** (`DB` → `stockout-ledger-prod`, `APP_ENV=production`, `EMAIL_PROVIDER=resend`, `REQUIRE_EMAIL_VERIFICATION=true`, encrypted 32-byte `APP_SECRET` distinct from staging).

---

## Remaining Steps Before & At Production Launch

### 1. Configure Resend Email Credentials (Owner Action — Free Tier: 3,000 emails/month)
1. Create a Resend account at `https://resend.com`, verify your sender domain (SPF/DKIM DNS), and create an API key (`re_...`).
2. Add the two missing production values in Cloudflare Dashboard (`Workers & Pages` → `stockout-ledger` → `Settings` → `Environment variables` → **Production**):
   - `RESEND_API_KEY` *(Secret / Encrypted)* = your `re_...` API key
   - `EMAIL_FROM` *(Plain text)* = e.g. `StockOut Ledger <noreply@yourdomain.com>`
   *(Or via CLI: `npx.cmd wrangler pages secret put RESEND_API_KEY --project-name=stockout-ledger`)*

### 2. Approve & Deploy Production (`https://stockout-ledger.pages.dev`)
Once you approve production deployment:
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
