# Forgotten Context — StockOut Ledger V5

Updated: 18 December 2026

## Purpose
Restores essential project context if an AI conversation reaches its context limit or starts fresh.

## Project Background
- StockOut Ledger V5 upgrades the original W4 daily outgoing inventory and audit ledger **in place** without redesigning its UI, UX, calculations, workflows, or Backup Format 3.0 compatibility.
- Supports Guest local-only mode (no mandatory signup) plus open public registration with isolated per-user company workspaces and optional team roles (`owner`, `admin`, `editor`, `viewer`).
- Hasti is the intended business owner; Divya is the developer. No hardcoded email allowlists exist.

## Approved Infrastructure (Free-Tier First)
- **GitHub (Public)**: `https://github.com/socialhasti/ledger` (`main` = production, `v5-staging` = staging).
- **Production Website**: `https://stockout-ledger.pages.dev` (Pages project `stockout-ledger` — do NOT rename or recreate).
- **Staging Website**: `https://v5-staging.stockout-ledger.pages.dev`.
- **Production D1**: `stockout-ledger-prod` (`efe653d2-7969-42a2-8481-db3eabcc8ca1`, APAC).
- **Staging D1**: `stockout-ledger-staging` (`1386b9e9-d85c-4be4-a0e5-722f58ad6c82`, APAC).
- **Email Provider**: Resend (`EMAIL_PROVIDER=resend`, sender `StockOut Ledger <ledger@mail.clickworthybydtc.com>`, `RESEND_API_KEY` stored as Cloudflare encrypted secret).

## Non-Negotiables
- Original W4 UI, 8 tabs, 6 modals, calculations, 12 storage keys, and Backup 3.0 format remain untouched.
- Never commit secrets, API keys, or real business JSON/Excel backups to the public repository.
- Always read `AGENTS.md`, `GOAL.md`, `CURRENT_STATUS.md`, `CARRY_FORWARD.md`, `HANDOFF.md`, `NEXT-STEPS.md`, and `LAST-SESSION-STATUS.md` before making changes.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
