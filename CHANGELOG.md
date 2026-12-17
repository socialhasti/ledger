# Changelog

## 17 Dec 2026 — V5 Local + Cloud Implementation Complete (Pre-Deployment)
- Established untouched W4 baseline commit (`baseline/daily_outgoing_inventory_ledger_w4.html`) and `.gitignore` blocking secrets and real business backups.
- Added D1 schema migration `migrations/0001_initial.sql` (11 tables, strict `workspace_id` isolation, unique revision/operation/membership constraints).
- Implemented same-origin Cloudflare Pages Functions API (`functions/api/[[path]].js` + `worker/src/*`) for auth, 15-day/24h sessions, CSRF, rate limiting, independent workspaces, 4-role RBAC, atomic CAS sync, idempotency, versioned cloud history, and safe restore with automatic `pre_restore` checkpoints.
- Upgraded `public/index.html` in place from W4 HTML with pinned local offline vendor assets (`tailwindcss.js`, `xlsx.full.min.js`), Service Worker (`public/sw.js`), IndexedDB durable outbox & logout isolation (`public/js/v5-storage.js`), debounced cloud sync (`public/js/v5-sync.js`), and minimal V5 modals (`public/js/v5-cloud-ui.js`).
- Added automated Vitest suite (15 passing tests) covering security, tenant isolation, RBAC, CAS conflicts, idempotency, W4 calculation parity, offline guest mode, and backup format 3.0 compatibility.
- Added release packaging script (`scripts/package-release.ps1`) and step-by-step GitHub + Cloudflare deployment instructions in `DEPLOYMENT.md`.

## 17 Dec 2026 — Revised Specification
- Public registration, guest mode, tenant isolation, optional sharing, 15-day session, public repository. Supersedes earlier private allowlist design.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
