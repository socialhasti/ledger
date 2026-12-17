# Deployment Guide — GitHub & Cloudflare Pages + Functions + D1

> **IMPORTANT**: Do NOT deploy to production without explicit owner approval. Never commit `.dev.vars`, `.env`, secrets, or real business JSON/Excel backups to the public repository.

## Provisioned Cloudflare Infrastructure (17 Dec 2026)
- **Cloudflare Pages Project**: `stockout-ledger` (**do NOT rename or recreate**)
  - **Live Staging URL**: `https://v5-staging.stockout-ledger.pages.dev`
  - **Approved Production URL**: `https://stockout-ledger.pages.dev` *(awaiting Resend secrets & owner approval to deploy)*
- **Staging D1 (`preview`)**: `stockout-ledger-staging` (UUID: `1386b9e9-d85c-4be4-a0e5-722f58ad6c82`, APAC) — migrated (11 tables), `APP_ENV=staging`, `EMAIL_PROVIDER=console`, encrypted `APP_SECRET`.
- **Production D1 (`production`)**: `stockout-ledger-prod` (UUID: `efe653d2-7969-42a2-8481-db3eabcc8ca1`, APAC) — migrated (11 tables), `APP_ENV=production`, `EMAIL_PROVIDER=resend`, `REQUIRE_EMAIL_VERIFICATION=true`, distinct encrypted `APP_SECRET`.

## Free-Tier Quotas & Growth Budget (Verified)
- **Cloudflare Pages**: Unlimited static requests & bandwidth; 500 builds/month.
- **Cloudflare Pages Functions / Workers**: 100,000 requests/day, 10 ms CPU/invocation (compatible with 100k PBKDF2-SHA256).
- **Cloudflare D1**: 5 GB storage, 5,000,000 row reads/day, 100,000 row writes/day; `900,000`-byte payload cap + retention pruning.
- **Resend Email (Production)**: Free tier includes 3,000 emails/month (100/day) using a verified sending domain.

## 1. Remaining Production Secrets (Resend)
In Cloudflare Dashboard (`stockout-ledger` → `Settings` → `Environment variables` → **Production**):
- Set encrypted secret `RESEND_API_KEY` (your Resend API key)
- Set `EMAIL_FROM` (e.g. `StockOut Ledger <noreply@yourdomain.com>`)
- *(Optional)* Protect `/api/admin/*` with Cloudflare Access (Zero Trust Self-Hosted App). Do **not** gate `/`, `/api/auth/*`, or `/api/workspaces/*`.

## 2. Deploy Staging (`v5-staging`)
```powershell
$env:Path = "C:\Users\Admin\.local\tools\node;C:\Users\Admin\.local\tools\git\cmd;" + $env:Path
git push origin v5-staging
npx.cmd wrangler pages deploy public --project-name=stockout-ledger --branch=v5-staging
```

## 3. Deploy Production (`main` — ONLY After Owner Approval)
```powershell
$env:Path = "C:\Users\Admin\.local\tools\node;C:\Users\Admin\.local\tools\git\cmd;" + $env:Path
git checkout main
git merge --no-ff v5-staging
git push origin main
npx.cmd wrangler pages deploy public --project-name=stockout-ledger --branch=main
```

## 4. Rollback Steps
- **Deployment rollback**: Cloudflare Pages → Deployments → previous healthy deployment → **Rollback to this deployment**.
- **Data rollback**: Every restore automatically saves a `pre_restore` checkpoint in `ledger_revisions`. Owners/Admins can restore any prior revision from **Cloud Sync & Account → Cloud Version History**.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
