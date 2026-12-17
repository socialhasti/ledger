import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeLedgerSummary,
  computeStockReconciliation,
  normalizeCode,
  validateLedgerPayload,
} from '../worker/src/validation.js';

const root = process.cwd();
const baselineHtml = fs.readFileSync(
  path.join(root, 'baseline/daily_outgoing_inventory_ledger_w4.html'),
  'utf8'
);
const v5Html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
const swJs = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');
const syntheticFixture = JSON.parse(
  fs.readFileSync(path.join(root, 'tests/fixtures/synthetic_backup_v3.json'), 'utf8')
);

describe('W4 Baseline Parity, Calculations, Offline Shell & Backup 3.0 Compatibility', () => {
  it('preserves all 8 W4 tabs, 6 modals, and 12 original storage keys in public/index.html', () => {
    const requiredIds = [
      'tab-entry',
      'tab-stockin',
      'tab-returns',
      'tab-explore',
      'tab-reports',
      'tab-stock',
      'tab-mistakes',
      'tab-settings',
      'editEntryModal',
      'skuModal',
      'stockImportModal',
      'entriesImportModal',
      'confirmModal',
      'bulkRenameModal',
      'entryForm',
      'stockInForm',
      'grForm',
      'mistakeForm',
      'exportJsonBackupBtn',
      'restoreJsonInput',
      'themeToggleBtn',
      'colorThemePicker',
    ];
    for (const id of requiredIds) {
      expect(baselineHtml).toContain(`id="${id}"`);
      expect(v5Html).toContain(`id="${id}"`);
    }

    const storageKeys = [
      'stockout_ledger_entries_v4',
      'stockout_ledger_stockin_v4',
      'stockout_ledger_returns_v4',
      'stockout_ledger_mistakes_v4',
      'stockout_ledger_mistake_types_v4',
      'stockout_ledger_parties_v4',
      'stockout_ledger_books_v4',
      'stockout_ledger_stock_v4',
      'stockout_ledger_physical_v4',
      'stockout_ledger_stock_meta_v4',
      'stockout_ledger_theme_v2',
      'stockout_ledger_accent_v1',
    ];
    for (const key of storageKeys) {
      expect(v5Html).toContain(key);
    }

    // Uses pinned local dependencies instead of remote CDN scripts
    expect(v5Html).toContain('./vendor/tailwindcss.js');
    expect(v5Html).toContain('./vendor/xlsx.full.min.js');
    expect(v5Html).not.toContain('https://cdn.tailwindcss.com');
    expect(v5Html).not.toContain('cdn.jsdelivr.net/npm/xlsx');
  });

  it('service worker caches app shell and strictly never caches /api/* responses', () => {
    expect(swJs).toContain("url.pathname.startsWith('/api/')");
    expect(swJs).toContain('/vendor/tailwindcss.js');
    expect(swJs).toContain('/vendor/xlsx.full.min.js');
  });

  it('reproduces exact W4 stock reconciliation calculations (opening + stockIn - out + returns with baseline date filter)', () => {
    expect(normalizeCode('S.82')).toBe('S82');
    expect(normalizeCode('s 82')).toBe('S82');
    expect(normalizeCode('SYN-10')).toBe('SYN10');

    const validated = validateLedgerPayload(syntheticFixture);
    expect(validated.valid).toBe(true);

    const { rows, unlisted } = computeStockReconciliation(validated.payload);
    expect(unlisted.length).toBe(0);

    const byNorm = new Map(rows.map((r) => [r.norm, r]));
    // SYN-10: opening 50 + stockIn 15 (12-10) - out (12 + 10 = 22) + return 3 (12-12) = 46
    expect(byNorm.get('SYN10').systemClosing).toBe(46);
    // SYN.20: opening 30 + 0 - 25 + 0 = 5 (< 20 low stock)
    expect(byNorm.get('SYN20').systemClosing).toBe(5);
    // SYN-30: opening 20; entries/stockIn on 2026-12-08 are BEFORE baseline 2026-12-09 so ignored -> 20
    expect(byNorm.get('SYN30').systemClosing).toBe(20);
    // SYN-40: opening 10, no movements -> 10
    expect(byNorm.get('SYN40').systemClosing).toBe(10);
  });

  it('validates local private backup smoke test outside public repo if present', () => {
    const privateBackupPath = process.env.PRIVATE_BACKUP_SMOKE_PATH || '';
    if (!privateBackupPath || !fs.existsSync(privateBackupPath)) {
      return; // Skipped cleanly in public CI unless PRIVATE_BACKUP_SMOKE_PATH is provided locally
    }
    const raw = JSON.parse(fs.readFileSync(privateBackupPath, 'utf8'));
    const validation = validateLedgerPayload(raw);
    expect(validation.valid).toBe(true);

    const summary = computeLedgerSummary(validation.payload);
    expect(summary.totalOutgoingEntries).toBe(36);
    expect(summary.totalOutgoingQty).toBe(508);
    expect(summary.totalStockInEntries).toBe(3);
    expect(summary.totalMasterSkus).toBe(271);
    expect(summary.totalParties).toBe(8);
    expect(summary.totalBooks).toBe(5);
  });
});
