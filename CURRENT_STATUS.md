# Current status

## Completed
- **Phase 1 — Security & Source Audit**:
  - `worker/src/auth.js` fails closed (`HTTP 500`) if `APP_SECRET` is missing in `staging` or `production`.
  - Scrubbed personal email and local Windows paths from tracked files; `baseline/daily_outgoing_inventory_ledger_w4.html` preserved untouched at `69717db`.
  - Zero secrets or real business backups in Git tracked files or release ZIP.
  - PBKDF2-SHA256 100k Workers ceiling, server pepper mitigation, and Resend free-tier email specs documented in `SECURITY.md` and `DECISIONS.md`.
- **Phase 2 — Side-by-Side Chromium Browser QA (W4 vs V5)**:
  - Verified W4 (`http://127.0.0.1:8787`) vs V5 (`http://127.0.0.1:8788` Wrangler Pages + local D1): visual/layout parity, all 8 tabs, dark mode, accent themes, Guest Mode zero-cloud-write guarantee, Backup 3.0 restore/export, Stock & Audit reconciliation, Daily Entry, Stock In, G.R., Mistake Log, CSV/JSON downloads, reload persistence, Account A & B registration, explicit Guest import prompt, debounced cloud sync, two-tab `409 REVISION_CONFLICT` preservation & resolution, team invitation + `VIEWER` read-only enforcement, and Cloud Version History restore with automatic `pre_restore` checkpoint.
- **Phase 3 — GitHub Branch Prep**:
  - Local `v5-staging` branch created and verified against `https://github.com/socialhasti/ledger.git`.
- **Phase 4 — Cloudflare Staging Infrastructure (Free Tier)**:
  - Created staging D1 database `stockout-ledger-staging` (`1386b9e9-d85c-4be4-a0e5-722f58ad6c82`, APAC) and applied `migrations/0001_initial.sql` remotely (11 tables verified).
  - Created Cloudflare Pages project `stockout-ledger` (`stockout-ledger.pages.dev`) with preview `DB` binding, `APP_ENV=staging`, `EMAIL_PROVIDER=console`, `REQUIRE_EMAIL_VERIFICATION=false`, and encrypted `APP_SECRET`.

## Pending (Blocked on User Authentication)
- `git push -u origin v5-staging` (requires GitHub authentication).
- `npx wrangler login` and `npx wrangler pages deploy public --project-name=stockout-ledger --branch=v5-staging` (or GitHub-connected Cloudflare Pages deploy).
- **Phase 5**: Live staging smoke tests against deployed `https://v5-staging.stockout-ledger.pages.dev` URL.
- **Production**: NOT deployed; awaiting staging acceptance & explicit owner approval.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
