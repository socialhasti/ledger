# Carry-forward context

- Project serves independent businesses with zero hardcoded identity or email allowlist.
- Public GitHub repository: `https://github.com/socialhasti/ledger` (`v5-staging` branch pushed and synced; `main` reserved for approved production release).
- Untouched W4 baseline preserved at commit `69717db` (`baseline/daily_outgoing_inventory_ledger_w4.html`).
- Cloudflare Pages project `stockout-ledger` is created and **must NOT be renamed or recreated**:
  - **Live Production URL (`main`)**: `https://stockout-ledger.pages.dev` (deployment `ef60d658`, backed by production D1 `stockout-ledger-prod`, UUID `efe653d2-7969-42a2-8481-db3eabcc8ca1`; includes `LEDGER-V5-FIX-001`).
  - **Live Staging URL (`v5-staging`)**: `https://v5-staging.stockout-ledger.pages.dev` (backed by staging D1 `stockout-ledger-staging`, UUID `1386b9e9-d85c-4be4-a0e5-722f58ad6c82`; includes `LEDGER-V5-FIX-002` permanent recurring stocklist upload & same-day baseline cutoff — see `STOCK-BASELINE-RECONCILIATION.md`).
- Remaining production steps and continuation prompt are documented in `NEXT-STEPS.md`.
- Original W4 UI, calculations, Backup 3.0 format, and Guest local-only mode remain sacred. Continue from `CURRENT_STATUS.md`, `TESTING.md`, and `NEXT-STEPS.md` without repeating completed staging work.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
