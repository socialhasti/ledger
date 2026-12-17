# Carry-forward context

- Project serves independent businesses (e.g., Hasti or any newly registered tenant) with zero hardcoded identity or email allowlist.
- Public GitHub repository: `https://github.com/socialhasti/ledger` (`v5-staging` branch for staging; `main` for production once approved).
- Untouched W4 baseline preserved at commit `69717db` (`baseline/daily_outgoing_inventory_ledger_w4.html`).
- V5 Local + Cloud architecture runs on Cloudflare Pages (`public/`), Pages Functions (`functions/api/[[path]].js`), and D1 (`migrations/0001_initial.sql`).
- Cloudflare staging D1 database `stockout-ledger-staging` (`1386b9e9-d85c-4be4-a0e5-722f58ad6c82`) and Cloudflare Pages project `stockout-ledger` (`stockout-ledger.pages.dev`) are provisioned with preview `DB` binding and encrypted `APP_SECRET`.
- Original W4 UI, calculations, Backup 3.0 format, and Guest local-only mode remain sacred. Continue from `CURRENT_STATUS.md` and `TESTING.md` evidence only.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
