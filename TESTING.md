# Acceptance and regression tests

## Automated Test Suite (`npm test`)

Run command:
```powershell
npm test
```

### Actual Verified Results (17 Dec 2026)
- **Runner**: Vitest v3.2.7 on Node v22.24.0
- **Test Files**: 3 passed (3)
- **Tests**: 15 passed (15)
  1. `tests/api-security-sync.test.js` (7/7 passed):
     - Public registration, 15-day remembered vs 24-hour short session, `HttpOnly`/`SameSite=Lax`/`Secure` cookies, PBKDF2-SHA256 non-plaintext password storage, generic login error messages, no wildcard CORS, `Cache-Control: no-store`.
     - Email verification single-use token, password reset token + full session revocation, CSRF missing/cross-origin `403`, immediate server-side logout revocation.
     - Two independent tenants (`divya@tenant-a.test`, `hasti@tenant-b.test`): forged workspace IDs rejected `403` on read/write/revisions/restore.
     - Atomic CAS concurrent same-revision writes: one accepted (`200`), one rejected (`409 REVISION_CONFLICT`) with `serverPayload` preserved; duplicate `operationId` idempotent replay (`200`, no duplicate revision).
     - RBAC matrix (`owner`, `admin`, `editor`, `viewer`) + email-scoped invitations (hijack rejected `403`).
     - Malformed/partial backup rejected `400` with zero mutation; stale restore rejected `409`; valid restore creates `pre_restore` checkpoint + rollback recovery verified.
     - Optional Cloudflare Access header enforcement on `/api/admin/status`.
  2. `tests/w4-parity-regression.test.js` (4/4 passed):
     - All 8 tabs, 6 modals, 12 original `stockout_ledger_*` storage keys preserved verbatim between `baseline/daily_outgoing_inventory_ledger_w4.html` and `public/index.html`.
     - Pinned local vendor assets (`tailwindcss.js`, `xlsx.full.min.js`) replace CDN links.
     - Service Worker (`public/sw.js`) caches app shell and explicitly excludes `/api/*`.
     - Exact W4 stock reconciliation formula (`opening + stockIn - out + returns`, baseline date filter, `normalizeCode`) verified on synthetic fixture.
     - Local private backup smoke test (outside public repo): verified `36` outgoing entries, `508` outgoing qty, `3` stock-in, `271` SKUs, `8` parties, `5` books.
  3. `tests/frontend-guest-offline.test.js` (4/4 passed):
     - Backup format 3.0 validator accepts valid backups and rejects malformed/partial payloads.
     - Visible storage quota error callback fires on `QuotaExceededError`.
     - Logout locks unsynced pending edits in `lockedPending`, wipes active cache so other accounts cannot view them, and unlocks them only when the same user signs back in.
     - Guest mode remains 100% local with zero network calls on mutations.

### Remaining Manual / Staging Verification
- Live browser visual verification and screenshot comparison on Cloudflare Pages staging URL (desktop + mobile + dark mode + print + offline reload).
- Real email delivery check if Resend is enabled in production.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
