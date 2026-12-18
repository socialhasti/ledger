# Acceptance and regression tests

## 1. Automated Vitest Suite (`npm test`) — PASS (16/16)
- `tests/api-security-sync.test.js` (8/8), `tests/w4-parity-regression.test.js` (4/4), `tests/frontend-guest-offline.test.js` (4/4).
- Private backup smoke test executed locally via `PRIVATE_BACKUP_SMOKE_PATH` (36 entries, 508 outgoing qty, 3 stock-in, 271 SKUs, 8 parties, 5 books).

## 2. Local Side-by-Side Chromium QA (`W4 :8787` vs `V5 :8788`) — PASS
- Visual parity, 8 tabs, dark mode, accent themes, Guest Mode zero-cloud-write, Backup 3.0 upload/preview/restore, Stock & Audit reconciliation, Daily Entry, Stock In, G.R., Mistake Log, CSV/JSON downloads, reload persistence, Account A & B isolation, two-tab `409` conflict preservation/resolution, `VIEWER` enforcement, and Cloud Version History `pre_restore` rollback.

## 3. Live Cloudflare Staging Smoke Tests (`https://v5-staging.stockout-ledger.pages.dev`)

### Live API & D1 Smoke Matrix (8/8 PASS)
| Check | Status | Observed Evidence |
| :--- | :--- | :--- |
| App Loading & Offline Shell Assets | **PASS** | `/`, `/sw.js`, `/vendor/tailwindcss.js`, `/vendor/xlsx.full.min.js` all HTTP `200`. |
| Health, Security Headers & Guest Mode | **PASS** | `/api/health` HTTP `200` (`env=staging`, `Cache-Control: no-store, private`, no wildcard CORS); `/api/auth/me` `mode=guest`; `/api/workspaces/fake_ws/ledger` `401`. |
| Public Registration & 15-Day Cookie | **PASS** | Two synthetic accounts registered (`201`); `HttpOnly`, `SameSite=Lax`, `Secure`, `Max-Age=1296000`. |
| Cloud Auto-Save & D1 Readback | **PASS** | `PUT` Rev 0 -> Rev 1 (`200`), `GET` returned `4` synthetic entries from remote D1. |
| Multi-Tenant Workspace Isolation | **PASS** | Cross-tenant read & write returned `403`; Account B own workspace had `0` entries. |
| Conflict Protection (`409`) | **PASS** | Rev 1 -> Rev 2 (`200`), stale Rev 1 write rejected `409 REVISION_CONFLICT` with `serverPayload` preserved. |
| Safe Backup Restore & Rollback | **PASS** | Restore created `pre_restore` Rev 3 + `restore` Rev 4; rollback from Rev 3 restored all `4` entries. |
| Logout Revocation & Re-Login | **PASS** | `POST /api/auth/logout` (`200`), old cookie rejected (`401`), fresh login (`200`) restored read access. |

### Live Staging Browser & True Offline Matrix (5/5 PASS)
| Check | Status | Observed Evidence |
| :--- | :--- | :--- |
| Initial Load & Zero Console Errors | **PASS** | Rendered `Guest • Local`, `0 entries • 0 qty`, all assets HTTP `200`, 0 console errors. |
| Guest Mode Local Auto-Save + Reload | **PASS** | Added `Staging Guest Shop` (`STG-1`, Qty `5`), `0` cloud requests; persisted across `reload`. |
| Cloud Signup & D1 Auto-Save + Reload | **PASS** | Registered synthetic account, declined guest import, saved `Staging Cloud Shop` (`CLD-9`, Qty `12`) -> `Cloud • Rev 1`, reloaded cleanly from D1. |
| Sign Out & Guest Isolation | **PASS** | Returned to `Guest • Local` with `Staging Guest Shop` (`1 entries • 5 qty`), cloud entry isolated. |
| True Offline Reload & Edit (Edge CDP) | **PASS** | `sw.js` `activated` (`stockout-ledger-v5-shell-1`), 8 shell files cached, `hasApiCached=false`; under `offline: true`, reload rendered `StockOut Ledger` + `XLSX`, added `Offline CDP Store` (`OFF-1`, Qty `3`), second offline reload persisted `1 entries • 3 qty`. |
| Cloud Offline Queue & Reconnection Sync (Edge CDP) | **PASS** | Authenticated cloud session went `offline: true`, added `Offline Cloud Shop` (`OFS-1`, Qty `7`) → `Offline • Queued`; reconnecting (`offline: false`) auto-flushed outbox to `Cloud • Rev 1`; hard reload from remote D1 confirmed `1 entries • 7 qty`. |

### Not Tested Yet
| Item | Status | Reason |
| :--- | :--- | :--- |
| Production Resend Email Delivery | **NOT TESTED** | Staging uses `EMAIL_PROVIDER=console` ($0); real email verification & password recovery await owner's `RESEND_API_KEY` + verified `EMAIL_FROM` domain. |

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
