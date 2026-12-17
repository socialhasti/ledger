# Deployment Guide — GitHub & Cloudflare Pages + Functions + D1

> **IMPORTANT**: Do NOT deploy to production without running staging verification and obtaining explicit owner approval. Never commit `.dev.vars`, `.env`, secrets, or real business JSON/Excel backups to the public repository.

## Provisioned Staging Infrastructure (17 Dec 2026)
- **Live Staging URL**: `https://v5-staging.stockout-ledger.pages.dev` (Pages project `stockout-ledger`, `[env.preview]` with `APP_ENV="staging"`)
- **Staging D1 Database**: `stockout-ledger-staging` (UUID: `1386b9e9-d85c-4be4-a0e5-722f58ad6c82`, APAC region) — `migrations/0001_initial.sql` applied remotely (11 tables verified).
- **Staging Bindings & Secrets**: Preview `DB` bound to `stockout-ledger-staging`; `APP_SECRET` stored as encrypted `secret_text`; `APP_ENV=staging`, `EMAIL_PROVIDER=console`, `REQUIRE_EMAIL_VERIFICATION=false`.

## Free-Tier Quotas & Growth Budget (Verified)
- **Cloudflare Pages**: Unlimited static requests & bandwidth; 500 builds/month.
- **Cloudflare Pages Functions / Workers**: 100,000 requests/day, 10 ms CPU/invocation (compatible with 100k PBKDF2-SHA256).
- **Cloudflare D1**: 5 GB storage, 5,000,000 row reads/day, 100,000 row writes/day.
  - Payload cap enforced at `900,000` bytes (`MAX_LEDGER_PAYLOAD_BYTES=900000`) below D1's 1 MB row limit.
  - Retention pruning keeps head + last 20 `pre_restore` checkpoints + 30 daily + 12 weekly + 12 monthly + 40 autosave revisions per workspace.
- **Resend Email (Production)**: Free tier includes 3,000 emails/month (100/day) using a verified sending domain. Staging uses `EMAIL_PROVIDER=console` ($0).

## 1. Push Staging Branch to Public GitHub (`https://github.com/socialhasti/ledger`)

Verify `git status` and run:
```powershell
git push -u origin v5-staging
```
*(If prompted, sign in to GitHub in the browser / Git Credential Manager — never paste tokens into chat.)*

## 2. Deploy Staging to Cloudflare Pages (`v5-staging`)

Authenticate Wrangler CLI once and deploy the `v5-staging` preview branch:
```powershell
npx wrangler login
npx wrangler pages deploy public --project-name=stockout-ledger --branch=v5-staging
```
This deploys static assets in `public/` plus same-origin `/api/*` Pages Functions in `functions/api/[[path]].js` using the configured staging D1 binding and secrets.

## 3. Production Setup (ONLY After Staging Acceptance & Owner Approval)

1. Create production D1 database:
   ```powershell
   npx wrangler d1 create stockout-ledger-prod
   ```
2. Update `REPLACE_WITH_PRODUCTION_D1_DATABASE_ID` in `wrangler.toml`, then apply migrations:
   ```powershell
   npx wrangler d1 migrations apply stockout-ledger-prod --remote --env production
   ```
3. In Cloudflare Pages (`stockout-ledger` -> Settings -> Functions & Environment Variables -> **Production**):
   - Bind `DB` -> `stockout-ledger-prod`.
   - Set encrypted `APP_SECRET` (new 32-byte random hex, distinct from staging).
   - Configure email delivery: `EMAIL_PROVIDER=resend`, `RESEND_API_KEY` (encrypted secret), `EMAIL_FROM`, `REQUIRE_EMAIL_VERIFICATION=true`.
4. *(Optional)* Protect internal `/api/admin/status` with **Cloudflare Access** (Zero Trust -> Self-Hosted App for `https://<domain>/api/admin/*`). Do NOT gate `/`, `/api/auth/*`, or `/api/workspaces/*`.
5. Push `main` and deploy production only after explicit owner sign-off:
   ```powershell
   npx wrangler pages deploy public --project-name=stockout-ledger --branch=main
   ```

## 4. Rollback Steps

- **Deployment rollback**: Cloudflare Pages -> Deployments -> previous healthy deployment -> **Rollback to this deployment**.
- **Data rollback**: Every restore automatically saves a `pre_restore` checkpoint in `ledger_revisions`. Owners/Admins can restore any prior revision from **Cloud Sync & Account -> Cloud Version History**.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
