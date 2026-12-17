# Changelog

## 17 Dec 2026 — Live Cloudflare Pages Staging Deployed & Verified (`v5-staging`)
- Fixed `wrangler.toml` (`[env.preview]` + `[[env.preview.d1_databases]]`) and `package.json` (`db:migrate:staging --env preview`) for Wrangler 4.175.0 Pages compatibility while preserving `APP_ENV="staging"` and isolated preview/production D1 bindings.
- Pushed `v5-staging` to `https://github.com/socialhasti/ledger.git` and deployed staging to `https://v5-staging.stockout-ledger.pages.dev` (`https://6a45358d.stockout-ledger.pages.dev`).
- Passed 8/8 live staging API/D1 smoke tests and 4/4 live staging Chromium browser smoke checks.
- Updated documentation and regenerated final deployment-ready `release/stockout-ledger-v5-source.zip`.

## 17 Dec 2026 — Pre-Deployment Verification & Staging Setup (`v5-staging`)
- Hardened `worker/src/auth.js`, scrubbed local paths/emails, passed 16/16 Vitest tests and local W4 vs V5 Chromium regression, provisioned `stockout-ledger-staging` D1 (`1386b9e9-d85c-4be4-a0e5-722f58ad6c82`), and created `stockout-ledger` Pages project.

## 17 Dec 2026 — V5 Local + Cloud Implementation (`bd2dca3`) & W4 Baseline (`69717db`)
- Preserved untouched W4 baseline (`69717db`) and upgraded `public/index.html` in place with D1 + Pages Functions + IndexedDB sync.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
