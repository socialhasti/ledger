# Deployment Guide — GitHub & Cloudflare Pages + Functions + D1

> **IMPORTANT**: Do NOT deploy to production without running staging verification and obtaining explicit owner approval. Never commit `.dev.vars`, `.env`, secrets, or real business JSON/Excel backups to the public repository.

## 1. Push Source Code to Public GitHub (`https://github.com/socialhasti/ledger`)

1. Verify `git status` shows no `.dev.vars`, `stockout_backup_*.json`, `.xlsx`, or private files:
   ```powershell
   git status
   ```
2. Add the GitHub remote and push `main` (and create a `staging` branch for Cloudflare Preview/Staging):
   ```powershell
   git remote add origin https://github.com/socialhasti/ledger.git
   git push -u origin main
   git checkout -b staging
   git push -u origin staging
   git checkout main
   ```

## 2. Create Cloudflare D1 Databases (Staging & Production)

Log in to Cloudflare (`social.hasti@gmail.com`):
```powershell
npx wrangler login
```

Create two separate D1 databases (Free Tier supports 5 GB storage, 5M reads/day, 100k writes/day):
```powershell
npx wrangler d1 create stockout-ledger-staging
npx wrangler d1 create stockout-ledger-prod
```

Copy the returned `database_id` values into `wrangler.toml`:
- `REPLACE_WITH_STAGING_D1_DATABASE_ID` -> staging DB ID
- `REPLACE_WITH_PRODUCTION_D1_DATABASE_ID` -> production DB ID

Commit and push the updated `wrangler.toml` (it contains only public DB IDs, no secrets).

## 3. Apply D1 Migrations (Staging First, Then Production)

```powershell
# Staging
npx wrangler d1 migrations apply stockout-ledger-staging --remote --env staging

# Production (ONLY after staging verification passes!)
npx wrangler d1 migrations apply stockout-ledger-prod --remote --env production
```

## 4. Configure Cloudflare Pages Project

In Cloudflare Dashboard (`dash.cloudflare.com` -> Workers & Pages -> Create -> Pages -> Connect to Git):
1. Select repository: `socialhasti/ledger`
2. **Production branch**: `main`
3. **Framework preset**: `None`
4. **Build command**: *(leave empty — static assets are ready in `public/`)*
5. **Build output directory**: `public`
   - Cloudflare Pages automatically detects `functions/api/[[path]].js` and serves `/api/*` on the exact same origin!
6. Under **Settings -> Functions -> D1 database bindings**:
   - **Preview (staging)**: Variable name `DB` -> `stockout-ledger-staging`
   - **Production**: Variable name `DB` -> `stockout-ledger-prod`
7. Under **Settings -> Environment variables** (mark secrets as Encrypted):
   - `APP_SECRET`: generate a 32-byte random hex string (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
   - `EMAIL_PROVIDER`: `console` for staging, `resend` for production (Resend free tier: 3,000 emails/month)
   - `RESEND_API_KEY`: *(optional, required only if `EMAIL_PROVIDER=resend`)*
   - `EMAIL_FROM`: *(e.g. `StockOut Ledger <noreply@yourdomain.com>`)*
   - `REQUIRE_EMAIL_VERIFICATION`: `false` for staging, `true` for production (when email provider is active)
8. *(Optional)* To protect internal `/api/admin/status` with **Cloudflare Access**:
   - In Cloudflare Zero Trust -> Access -> Applications -> add a Self-Hosted app for `https://<your-domain>/api/admin/*`. Customer routes (`/`, `/api/auth/*`, `/api/workspaces/*`) remain public.

## 5. Staging Verification Checklist (Before Production Approval)

1. Open staging URL (`https://staging.stockout-ledger.pages.dev`).
2. Verify `/api/health` returns `200 OK` and `Cache-Control: no-store, private`.
3. Verify unauthenticated `GET /api/workspaces/fake/ledger` returns `401`.
4. Verify Guest Mode works offline after first load (DevTools -> Network -> Offline -> refresh -> add entry -> persists).
5. Register two separate test accounts, verify complete tenant isolation, test 15-day login, logout, conflict detection, and safe JSON restore.
6. Smoke-test private JSON backup locally in staging, verify counts match (36 entries, 508 outgoing qty, 3 stock-in, 271 SKUs, 8 parties, 5 books).

## 6. Rollback Steps

- **Frontend / Worker rollback**: In Cloudflare Pages -> Deployments -> select previous healthy deployment -> **Rollback to this deployment**.
- **Data rollback**: Every restore automatically records a `pre_restore` revision in `ledger_revisions`. Owners/Admins can restore any prior cloud revision from **Cloud Sync & Account -> Cloud Version History**.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
