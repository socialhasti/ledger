# Human / AI handoff

- **Branch & Commits**: Active branch `v5-staging` on `https://github.com/socialhasti/ledger.git`. Untouched W4 baseline preserved at commit `69717db`; V5 base commit `bd2dca3` preserved in history.
- **Cloudflare Staging Provisioned**:
  - Pages project: `stockout-ledger` (`stockout-ledger.pages.dev`)
  - Staging D1 database: `stockout-ledger-staging` (`1386b9e9-d85c-4be4-a0e5-722f58ad6c82`), `0001_initial.sql` applied remotely (11 tables verified).
  - Preview bindings/secrets configured (`DB`, `APP_SECRET`, `APP_ENV=staging`, `EMAIL_PROVIDER=console`).
- **Verification Status**: 16/16 Vitest tests passing; local Chromium side-by-side W4 vs V5 QA passed (all 8 tabs, Guest workflows, Backup 3.0, multi-tenant isolation, 2-tab `409` conflict resolution, `VIEWER` restriction, Cloud Version History restore).
- **Private Backup**: Kept strictly outside the public repository (local read-only smoke-tested via `PRIVATE_BACKUP_SMOKE_PATH`: 36 entries, 508 outgoing qty, 3 stock-in, 271 SKUs, 8 parties, 5 books).
- **Remaining Action**: User authentication for `git push -u origin v5-staging` and `npx wrangler login` -> `npx wrangler pages deploy public --project-name=stockout-ledger --branch=v5-staging`, followed by live staging smoke tests before any production approval.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
