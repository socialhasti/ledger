# Acceptance and regression tests

## 1. Automated Vitest Suite (`npm test`) — PASS (16/16)
- `tests/api-security-sync.test.js` (8/8 passed):
  - Public registration, 15-day remembered (`Max-Age=1296000`) vs 24h short (`Max-Age=86400`) sessions, `HttpOnly; SameSite=Lax; Secure` cookies, PBKDF2-SHA256 non-plaintext hashing, generic login errors, no wildcard CORS, `Cache-Control: no-store`.
  - Email verification single-use token, password reset + session revocation, CSRF `403`, immediate logout revocation.
  - Two-tenant isolation & forged workspace ID `403`.
  - Concurrent same-revision CAS (`200` + `409 REVISION_CONFLICT` preserving `serverPayload`) + idempotent `operationId` replay.
  - RBAC (`owner`, `admin`, `editor`, `viewer`) + email-scoped invitations.
  - Malformed backup `400` zero mutation, stale restore `409`, `pre_restore` checkpoint & rollback.
  - Optional Cloudflare Access `/api/admin/status` header check.
  - Fail-closed `500` on missing `APP_SECRET` in `production`/`staging`, `EMAIL_NOT_VERIFIED` `403`, and server-side session expiry `401`.
- `tests/w4-parity-regression.test.js` (4/4 passed):
  - W4 DOM/modal/storage-key parity, local vendor assets (`tailwindcss.js`, `xlsx.full.min.js`), SW `/api/*` exclusion, W4 stock reconciliation math, and optional `PRIVATE_BACKUP_SMOKE_PATH` smoke test (36 entries, 508 outgoing qty, 3 stock-in, 271 SKUs, 8 parties, 5 books).
- `tests/frontend-guest-offline.test.js` (4/4 passed):
  - Backup 3.0 validation, visible `QuotaExceededError` handler, logout `lockedPending` isolation, and Guest zero-network local mode.

## 2. Chromium Side-by-Side Browser QA (`W4 :8787` vs `V5 :8788`)

| Check | Status | Evidence |
| :--- | :--- | :--- |
| W4 vs V5 layout, 8 tabs, dark mode, accent themes | **PASS** | Identical layout at 1280×800; all 8 tabs, dark mode, Emerald & Rose accents verified; `Guest • Local` pill shown. |
| Guest Mode zero cloud writes | **PASS** | Zero `PUT`/`POST /api/workspaces/*` requests during all Guest edits. |
| Backup 3.0 upload, preview & safe restore | **PASS** | `synthetic_backup_v3.json` previewed `4` entries (`52` pcs), `4` SKUs; restored to `4 entries • 52 qty`. |
| Stock & Audit reconciliation + Daily Entry + Stock In + G.R. + Mistake Log | **PASS** | `SYN-10` `46` (phys `45`, var `-1`), `SYN.20` `5` (`<20` badge); adding `4` out -> `42`; Stock In `SYN-40` `+15` -> `25`; G.R. `+2`; Mistake logged. |
| Browser reload persistence & JSON/CSV export | **PASS** | `page.reload()` preserved `5 entries • 56 qty`; JSON backup + CSV exports downloaded cleanly. |
| Account A & B registration, Guest import prompt & tenant isolation | **PASS** | `Keep Cloud Workspace Only` kept Account A at `0 entries` (`Rev 0`); Account A synced to `Rev 1`; Account B isolated at `0 entries` (`Rev 0`). |
| Two-tab simultaneous edit & `409` conflict resolution | **PASS** | Tab 2 advanced to `Rev 2`; Tab 1 stale write hit `409`, triggered `Sync Conflict Detected`, exported both JSONs, resolved to `Rev 3`. |
| Team invitation & `VIEWER` read-only enforcement | **PASS** | Account B joined as `VIEWER`; `Restore` buttons hidden; writes blocked client/server with `Rev 3` untouched on reload. |
| Cloud Version History & `pre_restore` rollback | **PASS** | Restored `Rev #1` -> created `Rev #4 (pre_restore)` and `Rev #5 (restore)` cleanly. |
| Service Worker `sw.js` HTTP 200 & `/api/*` bypass | **PASS** | `sw.js` served HTTP 200 with static shell cache and explicit `/api/*` exclusion. |
| Browser `setOffline()` reload toggle | **NOT TESTED** | `webview_browser` runner does not expose `context.setOffline()`; verify manually in Chrome DevTools -> Network -> Offline on staging. |
| Live Cloudflare Staging URL smoke tests | **NOT TESTED** | Blocked awaiting `git push` + `wrangler login` authentication to deploy `v5-staging`. |

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
