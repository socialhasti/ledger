# Current status

## Implemented & Verified (Local)
- **Baseline & Inventory**: Untouched original W4 HTML committed at `baseline/daily_outgoing_inventory_ledger_w4.html` (commit `69717db`), scanned clean of embedded private business data.
- **Database & Migrations**: `migrations/0001_initial.sql` implemented with 11 tenant-isolated tables (`users`, `auth_tokens`, `sessions`, `workspaces`, `memberships`, `invitations`, `ledger_heads`, `ledger_revisions`, `audit_events`, `idempotency_keys`, `rate_limits`), unique constraints, and workspace-scoped indexes. Verified against both Node 22 SQLite and Wrangler local D1.
- **Backend API (Cloudflare Pages Functions + D1)**: Implemented in `worker/src/` (`app.js`, `auth.js`, `crypto.js`, `ledger.js`, `workspaces.js`, `validation.js`) and wired via `functions/api/[[path]].js`:
  - Public registration, PBKDF2-SHA256 (100k iterations + random salt) password hashing, email verification & password recovery tokens.
  - 15-day remembered / 24-hour short server-side revocable sessions (`HttpOnly; Secure; SameSite=Lax`), CSRF double-check (`Origin` + `X-CSRF-Token`), sliding-window rate limiting, `Cache-Control: no-store, private`.
  - Independent tenant workspaces, server-side RBAC (`owner`, `admin`, `editor`, `viewer`), email-scoped expiring/revocable invitations.
  - Atomic compare-and-swap (CAS) revisioning (`409 REVISION_CONFLICT` preserves both versions), idempotency keys, versioned history (`daily`/`weekly`/`monthly`/`pre_restore`/`restore`), and retention pruning.
  - Optional Cloudflare Access header check on `/api/admin/status` only.
- **Frontend V5 Integration (`public/`)**:
  - Original W4 HTML upgraded in place to `public/index.html` with all 8 tabs, 6 modals, calculations, themes/accents, CSV/Excel/JSON flows, and 12 original storage keys preserved.
  - Pinned local offline dependencies (`public/vendor/tailwindcss.js`, `public/vendor/xlsx.full.min.js`) + offline app-shell Service Worker (`public/sw.js`) that never caches `/api/*`.
  - IndexedDB durable storage & outbox (`public/js/v5-storage.js`), debounced cloud sync (`public/js/v5-sync.js`), and minimal V5 Cloud/Account/Conflict/Restore modals (`public/js/v5-cloud-ui.js`).
- **Automated Tests**: 15/15 tests passing (`npm test`) across `tests/api-security-sync.test.js`, `tests/w4-parity-regression.test.js`, and `tests/frontend-guest-offline.test.js`, including local private backup smoke test (36 entries, 508 outgoing qty, 3 stock-in, 271 SKUs, 8 parties, 5 books).

## Pending (Requires User Approval / Credentials)
- Push to public GitHub repository (`https://github.com/socialhasti/ledger`).
- Create Cloudflare D1 staging & production databases, set secrets, run remote migrations, and deploy staging for owner acceptance.
- Production deployment (blocked until staging verification & explicit owner approval).

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
