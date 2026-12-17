# Changelog

## 17 Dec 2026 — Pre-Deployment Verification & Staging Setup (`v5-staging`)
- **Security Hardening**: Fail closed (`HTTP 500`) if `APP_SECRET` is missing in `staging`/`production`; scrubbed personal email and local paths from tracked files; added unit test coverage (16/16 passing).
- **Local Dev Fix**: Updated `package.json` `dev` script (`wrangler pages dev public --local`) so Wrangler binds directly to `wrangler.toml`'s migrated D1 database.
- **Browser QA Passed**: Completed side-by-side W4 vs V5 Chromium regression across all 8 tabs, dark/accent themes, Guest workflows, Backup 3.0 restore/export, reload persistence, multi-tenant isolation, debounced sync, two-session `409` conflict resolution, `VIEWER` restrictions, and Cloud Version History restore.
- **Cloudflare Staging Provisioned**: Created D1 `stockout-ledger-staging` (`1386b9e9-d85c-4be4-a0e5-722f58ad6c82`), applied `migrations/0001_initial.sql` remotely (11 tables), and created Cloudflare Pages project `stockout-ledger` with preview `DB` binding and encrypted `APP_SECRET`.
- **Documentation & Source ZIP**: Updated all 8 tracking Markdown files and regenerated `release/stockout-ledger-v5-source.zip`.

## 17 Dec 2026 — V5 Local + Cloud Implementation (`bd2dca3`)
- Added D1 schema, same-origin Pages Functions API, IndexedDB storage/outbox, debounced cloud sync, conflict modal, and offline app shell.

## 17 Dec 2026 — Untouched W4 Baseline (`69717db`)
- Committed untouched `baseline/daily_outgoing_inventory_ledger_w4.html` and original 22 Markdown specifications.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
