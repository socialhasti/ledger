# Human / AI handoff

- **GitHub Branch**: `v5-staging` on `https://github.com/socialhasti/ledger.git` (local HEAD matches `origin/v5-staging`; W4 baseline `69717db` and V5 commit `bd2dca3` preserved).
- **Approved Production URL**: `https://stockout-ledger.pages.dev` (do NOT rename or recreate the `stockout-ledger` Pages project; production not deployed yet).
- **Verified Live Staging URL**: `https://v5-staging.stockout-ledger.pages.dev` (deployment `https://6a45358d.stockout-ledger.pages.dev`), backed by `stockout-ledger-staging` D1 (`1386b9e9-d85c-4be4-a0e5-722f58ad6c82`).
- **Verification**: 16/16 Vitest tests, local W4 vs V5 Chromium QA, 8/8 live staging API/D1 smoke tests, and 4/4 live staging browser smoke checks **PASSED**.
- **Private Backup**: Kept strictly outside the public repository (local read-only smoke-tested via `PRIVATE_BACKUP_SMOKE_PATH`: 36 entries, 508 outgoing qty, 3 stock-in, 271 SKUs, 8 parties, 5 books).
- **Next Session**: Follow `NEXT-STEPS.md` directly (do NOT repeat completed Phase 1–5 tests) to run the manual Chrome offline check, configure Resend email delivery, create/migrate `stockout-ledger-prod`, deploy production with owner approval, and import the business backup safely.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
