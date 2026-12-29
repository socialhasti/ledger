# Acceptance and regression tests

## 1. Automated Vitest Suite (`npm test`) — PASS (25/25)
- `tests/api-security-sync.test.js` (8/8), `tests/w4-parity-regression.test.js` (4/4), `tests/frontend-guest-offline.test.js` (4/4), `tests/daily-out-excel-export.test.js` (3/3 — LEDGER-V5-FIX-001), `tests/stock-baseline-reconciliation.test.js` (6/6 — LEDGER-V5-FIX-002 Tests A–H: IST auto-baseline, same-day post-upload outgoing `-2`, second same-day upload + new SKU `SB.99=50`, subsequent outgoing `-1`, post-snapshot stock-in `+10` & goods return `+2`, partial new-SKU addition preserving existing stock & baseline, repeated uploads, missing timestamps, backdated txns, earlier snapshot date, zero-stock & omitted-SKU guard, cloud sync/cross-device readback, Backup 3.0 compatibility, `pre_restore` checkpoint protection, and CAS `409`).
- Private backup smoke test verified locally via `PRIVATE_BACKUP_SMOKE_PATH` (36 entries, 508 outgoing qty, 3 stock-in, 271 SKUs, 8 parties, 5 books).

## 2. Local Side-by-Side Chromium QA (`W4 :8787` vs `V5 :8788`) — PASS
- Visual parity, 8 tabs, dark mode, accent themes, Guest Mode zero-cloud-write, Backup 3.0 upload/preview/restore, Stock & Audit reconciliation, Daily Entry, Stock In, G.R., Mistake Log, CSV/JSON downloads, reload persistence, Account A & B isolation, two-tab `409` conflict preservation/resolution, `VIEWER` enforcement, and Cloud Version History `pre_restore` rollback.

## 3. Live Staging Verification (`https://v5-staging.stockout-ledger.pages.dev`) — PASS
- Live API/D1 smoke tests: **8/8 PASS**
- Live Chromium browser smoke checks: **4/4 PASS**
- True Offline Guest Reload & Edit (Edge CDP, `offline: true`): **PASS** (`sw.js` active, 8 shell files cached, 0 `/api/*` cached, offline edit persisted across second offline reload).
- True Offline Cloud Queue & Auto-Reconnection Sync (Edge CDP): **PASS** (`Offline • Queued` → reconnected → `Cloud • Rev 1` persisted on hard reload from D1).

## 4. Live Production Smoke & Isolation Tests (`https://stockout-ledger.pages.dev`) — 9/9 PASS

| Check | Status | Observed Evidence |
| :--- | :--- | :--- |
| App Loading & Offline Shell Assets | **PASS** | `/`, `/sw.js`, `/vendor/tailwindcss.js`, `/vendor/xlsx.full.min.js` all HTTP `200`. |
| Health, Security Headers & Guest Mode | **PASS** | `/api/health` HTTP `200` (`env=production`, `Cache-Control: no-store, private`, no wildcard CORS); `/api/auth/me` `mode=guest`; unauthenticated workspace `401`. |
| Registration, Resend Trigger, 15-Day Cookie & No Token Leak | **PASS** | Registered two synthetic Resend sink accounts (`201`); `HttpOnly; SameSite=Lax; Secure; Max-Age=1296000`; `devVerificationToken` hidden (`undefined`). |
| Email Verification Enforcement | **PASS** | Unverified login blocked with HTTP `403` (`code=EMAIL_NOT_VERIFIED`). |
| Password Recovery Endpoint | **PASS** | `POST /api/auth/forgot-password` returned generic HTTP `200`; `devResetToken` hidden (`undefined`). |
| Cloud Auto-Save & D1 Readback | **PASS** | `PUT` Rev 0 → Rev 1 (`200`), `GET` read back 4 synthetic entries from `stockout-ledger-prod`. |
| Multi-Tenant Isolation | **PASS** | Cross-tenant read (`403`) & write (`403`) blocked; second account workspace remained at `0` entries. |
| Conflict Protection (`409`) & Safe Restore/Rollback | **PASS** | Stale write rejected (`409`); restore created `pre_restore` Rev 3 + Rev 4; rollback restored all `4` entries. |
| Logout Revocation & Prod/Staging D1 Isolation | **PASS** | `POST /api/auth/logout` (`200`), old cookie rejected (`401`); `stagingHasProdUsers=0`; synthetic smoke rows purged from `stockout-ledger-prod`. |
| LEDGER-V5-FIX-001 Live Prod Export, SW v2 & Data Preservation (24 Dec 2026) | **PASS** | Deployment `ef60d658` verified via isolated synthetic Guest CDP on `https://stockout-ledger.pages.dev`: `sw.js` `stockout-ledger-v5-shell-2` activated (`hasExportHelperCached=true`, `hasApiCached=false`, `localStorage` sentinel preserved); `S.82` `OUT=13` / cumulative `72` / `24-12-2026 10:30 AM; 24-12-2026 04:45 PM`; `M-14` `OUT=0` / blank timestamp; `stockout-ledger-prod` counts identical pre/post deploy (`1` user, `1` workspace, `52` revisions, `3` sessions). |

### Remaining Live Inbox Confirmation (Owner Step)
- Confirm real inbox receipt of the verification & password-reset emails from `StockOut Ledger <ledger@mail.clickworthybydtc.com>` when Hasti registers her account on `https://stockout-ledger.pages.dev`.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
