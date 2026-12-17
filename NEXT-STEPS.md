# Next Steps — Production Readiness & Launch Checklist

> **Project**: `stockout-ledger` (Cloudflare Pages — **do NOT rename or recreate this project**)
> - **Approved Production URL**: `https://stockout-ledger.pages.dev`
> - **Verified Live Staging URL**: `https://v5-staging.stockout-ledger.pages.dev`
> - **GitHub Repository**: `https://github.com/socialhasti/ledger` (`v5-staging` branch; merge to `main` only at production launch)

Do NOT deploy to production or migrate real business data until Steps 1–4 are complete and explicitly approved by the owner.

---

## 1. Manual Offline Browser Check (Staging)
1. Open `https://v5-staging.stockout-ledger.pages.dev` in Chrome.
2. Open DevTools (`F12`) → **Application → Service Workers** and confirm `sw.js` is `activated and running`.
3. Open **Network** tab → switch throttling to **Offline** → hard-reload the page.
4. Confirm the app shell (`index.html`, `tailwindcss.js`, `xlsx.full.min.js`) loads offline, add a synthetic Guest entry, reload offline again, and confirm local persistence.
5. Switch back to **Online** and confirm Guest mode makes zero unauthorized cloud requests.

---

## 2. Configure Email Delivery (Resend Free Tier) & Test Real Emails
- **Free Tier**: 3,000 emails/month (100/day) at $0 on Resend (`https://resend.com`).
- **Prerequisites**:
  1. Verify a sender domain in Resend (add SPF/DKIM DNS records).
  2. Create a Resend API key (`re_...`).
- **Verification**:
  - Set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY` (encrypted secret), `EMAIL_FROM` (e.g. `StockOut Ledger <noreply@yourdomain.com>`), and `REQUIRE_EMAIL_VERIFICATION=true` in Cloudflare Pages Production (and optionally test briefly in Preview first).
  - Register a test user, confirm real verification email arrives, click `?verifyToken=...`, confirm unverified login is blocked (`403 EMAIL_NOT_VERIFIED`) before verification and allowed after, and test password recovery (`?resetToken=...`).

---

## 3. Create & Migrate Production D1 Database (`stockout-ledger-prod`)
Run from `C:\Users\Admin\.gemini\antigravity\scratch\stockout-ledger-v5`:
```powershell
$env:Path = "C:\Users\Admin\.local\tools\node;C:\Users\Admin\.local\tools\git\cmd;" + $env:Path
npx.cmd wrangler d1 create stockout-ledger-prod
```
1. Copy the returned `database_id` into `wrangler.toml` under `[[env.production.d1_databases]]` (`REPLACE_WITH_PRODUCTION_D1_DATABASE_ID`).
2. Apply the SQL migration remotely to production D1:
   ```powershell
   npx.cmd wrangler d1 migrations apply stockout-ledger-prod --remote --env production
   ```
3. Verify all 11 tables exist in `stockout-ledger-prod` (keep `stockout-ledger-staging` `1386b9e9-d85c-4be4-a0e5-722f58ad6c82` completely isolated).

---

## 4. Configure Production Pages Bindings & Secrets
In Cloudflare Dashboard (`Workers & Pages` → `stockout-ledger` → `Settings` → **Production**):
1. **D1 Binding**: `DB` → `stockout-ledger-prod`.
2. **Encrypted Secrets** (`secret_text`):
   - `APP_SECRET`: generate a **new** 32-byte random hex string distinct from staging:
     ```powershell
     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
     ```
   - `RESEND_API_KEY`: your Resend API key.
3. **Environment Variables** (`plain_text`):
   - `APP_ENV=production`
   - `EMAIL_PROVIDER=resend`
   - `EMAIL_FROM=StockOut Ledger <noreply@yourdomain.com>`
   - `REQUIRE_EMAIL_VERIFICATION=true`
   - `SESSION_REMEMBER_DAYS=15`, `SESSION_SHORT_HOURS=24`, `MAX_LEDGER_PAYLOAD_BYTES=900000`, `RETENTION_DAILY_DAYS=30`, `RETENTION_WEEKLY_WEEKS=12`, `RETENTION_MONTHLY_MONTHS=12`
4. *(Optional)* Protect `/api/admin/*` with Cloudflare Access (Zero Trust Self-Hosted App). Do **not** gate `/`, `/api/auth/*`, or `/api/workspaces/*`.

---

## 5. Production Deployment (Requires Explicit Owner Approval)
1. Merge verified `v5-staging` into `main` and push:
   ```powershell
   git checkout main
   git merge --no-ff v5-staging
   git push origin main
   ```
2. Deploy production branch to the existing `stockout-ledger` Pages project:
   ```powershell
   npx.cmd wrangler pages deploy public --project-name=stockout-ledger --branch=main
   ```
3. Smoke-test `https://stockout-ledger.pages.dev/api/health` (`env=production`) and public signup + real email verification.

---

## 6. Safe Business Backup Migration (After Production Launch)
1. Keep the private Backup 3.0 JSON file outside Git at all times.
2. Open `https://stockout-ledger.pages.dev`, click **Guest • Local → Create Account**, register the owner account, verify email, and sign in.
3. Go to **Data & Books → Restore JSON Backup**, select the private Backup 3.0 `.json` file, and inspect the **Confirm Backup Restore** summary modal (verify expected counts: 36 outgoing entries / 508 qty, 3 stock-in, 271 SKUs, 8 parties, 5 books).
4. Click **Replace & Restore** (server validates schema, saves `pre_restore` checkpoint, and commits Revision 1+ atomically to `stockout-ledger-prod`).
5. Verify **Stock & Audit** reconciliation totals and **Reports** match the original W4 HTML exactly.

---

## Continuation Prompt for Next Session
```text
Resume StockOut Ledger V5 from NEXT-STEPS.md, CURRENT_STATUS.md, CARRY_FORWARD.md, and HANDOFF.md on branch v5-staging in C:\Users\Admin\.gemini\antigravity\scratch\stockout-ledger-v5.

Do NOT repeat completed Phase 1-5 staging tests or recreate the Cloudflare Pages project `stockout-ledger` (final approved URL: https://stockout-ledger.pages.dev).

Verify git status and proceed only with the remaining production steps in NEXT-STEPS.md (offline browser check, Resend email setup & verification test, production D1 creation/migration, production bindings/secrets, and production deployment ONLY after my explicit approval).
```

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
