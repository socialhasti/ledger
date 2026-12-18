# Changelog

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
