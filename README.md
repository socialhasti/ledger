# StockOut Ledger V5 — Local + Cloud Edition

Upgrade of StockOut Ledger W4 preserving 100% of its original UI, UX, workflows, calculations, and Backup Format 3.0 compatibility, while adding optional multi-tenant Cloud Sync on **Cloudflare Pages + Pages Functions + D1**.

## Key Features
- **100% W4 Feature Parity**: Daily Entry, Stock In, Goods Return (G.R.), Explore & Divide, Reports, Stock & Audit, Mistake Log, Data & Books, Excel/CSV/JSON import & export, dark mode, 6 accent themes.
- **Guest Mode (Local-Only)**: Zero forced login; local IndexedDB + legacy `localStorage` autosave, offline Service Worker app shell, pinned local dependencies (`tailwindcss.js`, `xlsx.full.min.js`).
- **Cloud Accounts & Multi-Tenant Workspaces**: Open public registration, PBKDF2-SHA256 password hashing, 15-day remembered / 24h short revocable HttpOnly sessions, CSRF protection, isolated per-workspace data, optional team sharing (`owner`, `admin`, `editor`, `viewer`).
- **Sync & Backup Safety**: 1.5s debounced cloud autosave with durable local outbox, atomic CAS revision checks (`409` conflict resolver preserving both versions), idempotent retries, versioned cloud history (`daily`/`weekly`/`monthly`/`pre_restore`), and validated safe JSON restore.

## Project Layout
- `public/` — Cloudflare Pages static deployment folder (`index.html`, `sw.js`, `manifest.webmanifest`, `vendor/`, `js/`).
- `functions/api/[[path]].js` — Same-origin Cloudflare Pages Functions entry point.
- `worker/src/` — Backend API modules (`app.js`, `auth.js`, `crypto.js`, `ledger.js`, `workspaces.js`, `validation.js`).
- `migrations/` — D1 SQL migrations (`0001_initial.sql`).
- `tests/` — Automated Vitest suite + synthetic fixtures (`tests/fixtures/synthetic_backup_v3.json`).
- `baseline/` — Untouched original W4 HTML baseline.

## Quick Commands
```powershell
npm install
npm test
npm run db:migrate:local
npm run dev
npm run package:zip
```

See `DEPLOYMENT.md` for exact GitHub (`https://github.com/socialhasti/ledger`) and Cloudflare Pages + D1 setup instructions.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
