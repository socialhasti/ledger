# Changelog

## 17 Dec 2026 — Production D1 & Pages Configuration + Offline CDP Verification (`v5-staging`)
- Verified true offline Service Worker caching & offline reload/edit persistence on `https://v5-staging.stockout-ledger.pages.dev` via headless Chromium CDP (`msedge.exe`, `offline: true`).
- Created isolated production D1 database `stockout-ledger-prod` (`efe653d2-7969-42a2-8481-db3eabcc8ca1`, APAC), applied `migrations/0001_initial.sql` (11 tables verified), and updated `wrangler.toml`.
- Configured Cloudflare Pages `stockout-ledger` Production environment (`DB` → `stockout-ledger-prod`, `APP_ENV=production`, `EMAIL_PROVIDER=resend`, `REQUIRE_EMAIL_VERIFICATION=true`, distinct encrypted `APP_SECRET`) without deploying production.
- Updated `NEXT-STEPS.md`, `CURRENT_STATUS.md`, `TESTING.md`, `DEPLOYMENT.md`, `HANDOFF.md`, and regenerated `release/stockout-ledger-v5-source.zip`.

## 17 Dec 2026 — Live Cloudflare Pages Staging Deployed & Verified (`v5-staging`)
- Updated `wrangler.toml` (`[env.preview]`), pushed `v5-staging`, deployed `https://v5-staging.stockout-ledger.pages.dev`, and passed 8/8 API/D1 smoke tests + 4/4 browser checks.

## 17 Dec 2026 — V5 Local + Cloud Implementation (`bd2dca3`) & W4 Baseline (`69717db`)
- Preserved untouched W4 baseline (`69717db`) and upgraded `public/index.html` in place with D1 + Pages Functions + IndexedDB sync.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
