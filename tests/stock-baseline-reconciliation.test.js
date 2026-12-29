import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { computeStockReconciliation, normalizeCode } from '../worker/src/validation.js';

const root = process.cwd();

function loadBaselineHelper() {
  const code = fs.readFileSync(path.join(root, 'public/js/v5-stock-baseline.js'), 'utf8');
  const sandbox = { window: {}, console, Number, String, Array, Boolean };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.window.StockOutV5StockBaseline;
}

const {
  normalizeStockMeta,
  isDateInBaselineWindow,
  analyzeBaselineImpact,
  recommendImportBaseline,
  applyStockImportBaseline,
} = loadBaselineHelper();

describe('LEDGER-V5-FIX-002 — Baseline Snapshot Import & Double-Deduction Prevention', () => {
  const historicalEntries = [
    { id: 'e1', date: '2026-12-19', shopName: 'Demo Retail', bookName: 'A Book', productCode: 'SB72', quantity: 1 },
    { id: 'e2', date: '2026-12-19', shopName: 'Demo Wholesale', bookName: 'B Book', productCode: 'SB72', quantity: 90 },
    { id: 'e3', date: '2026-12-22', shopName: 'Demo Store', bookName: 'C Book', productCode: 'SB72', quantity: 1 },
    { id: 'e4', date: '2026-12-25', shopName: 'Demo Mart', bookName: 'C Book', productCode: 'SB72', quantity: 4 },
    { id: 'e5', date: '2026-12-28', shopName: 'Demo Retail', bookName: 'A Book', productCode: 'S.57', quantity: 20 },
  ];
  const historicalStockIn = [
    { id: 'in1', date: '2026-12-21', productCode: 'TC.43', quantity: 100 },
  ];
  const historicalReturns = [
    { id: 'gr1', date: '2026-12-23', partyName: 'Demo Store', productCode: 'S.57', quantity: 5 },
  ];

  // Snapshot taken at end of 28 Dec 2026 (already reflects all Dec 15–28 movements)
  const closingSnapshotStockMaster = [
    { productCode: 'SB.72', brand: '', openingQty: 6 },
    { productCode: 'S.57', brand: '', openingQty: 85 },
    { productCode: 'TC.43', brand: '', openingQty: 200 },
  ];

  it('normalizes SB.72 and SB72 to the exact same SKU key', () => {
    expect(normalizeCode('SB.72')).toBe('SB72');
    expect(normalizeCode('SB72')).toBe('SB72');
    expect(normalizeCode('sb 72')).toBe('SB72');
  });

  it('reproduces the -90 pcs discrepancy under stale baselineDate (2026-12-09) and proves exact 6 pcs under corrected closing baseline', () => {
    // 1. Stale baseline (the production defect): 6 - 96 = -90
    const staleLedger = {
      stockMeta: { baselineDate: '2026-12-09', includeBaselineDay: true },
      stockMaster: closingSnapshotStockMaster,
      entries: historicalEntries,
      stockIn: historicalStockIn,
      returns: historicalReturns,
    };
    const staleRec = computeStockReconciliation(staleLedger);
    const staleSb72 = staleRec.rows.find((r) => r.norm === 'SB72');
    expect(staleSb72.openingQty).toBe(6);
    expect(staleSb72.outgoingQty).toBe(96);
    expect(staleSb72.systemClosing).toBe(-90);

    // 2. Recommended baseline when uploading on 2026-12-28 (same day as latest entry)
    const recMeta = recommendImportBaseline({
      mode: 'replace',
      currentStockMeta: staleLedger.stockMeta,
      entries: historicalEntries,
      stockIn: historicalStockIn,
      returns: historicalReturns,
      todayIso: '2026-12-28',
    });
    expect(recMeta.baselineDate).toBe('2026-12-28');
    expect(recMeta.includeBaselineDay).toBe(false);
    expect(recMeta.reason).toBe('closing-snapshot-exclude-day');

    // 3. Reconcile with recommended baseline: 0 historical txns re-applied, all SKUs exact
    const fixedLedger = {
      stockMeta: { baselineDate: recMeta.baselineDate, includeBaselineDay: recMeta.includeBaselineDay },
      stockMaster: closingSnapshotStockMaster,
      entries: historicalEntries,
      stockIn: historicalStockIn,
      returns: historicalReturns,
    };
    const fixedRec = computeStockReconciliation(fixedLedger);
    const fixedSb72 = fixedRec.rows.find((r) => r.norm === 'SB72');
    const fixedS57 = fixedRec.rows.find((r) => r.norm === 'S57');
    const fixedTc43 = fixedRec.rows.find((r) => r.norm === 'TC43');

    expect(fixedSb72.outgoingQty).toBe(0);
    expect(fixedSb72.systemClosing).toBe(6);
    expect(fixedS57.outgoingQty).toBe(0);
    expect(fixedS57.returnQty).toBe(0);
    expect(fixedS57.systemClosing).toBe(85);
    expect(fixedTc43.stockInQty).toBe(0);
    expect(fixedTc43.systemClosing).toBe(200);
  });

  it('deducts subsequent 29 Dec movements accurately without re-deducting prior 96 pcs', () => {
    const ledgerWithNewDay = {
      stockMeta: { baselineDate: '2026-12-28', includeBaselineDay: false },
      stockMaster: closingSnapshotStockMaster,
      entries: [
        ...historicalEntries,
        { id: 'e6', date: '2026-12-29', shopName: 'Demo Retail', bookName: 'A Book', productCode: 'SB72', quantity: 2 },
      ],
      stockIn: historicalStockIn,
      returns: historicalReturns,
    };
    const rec = computeStockReconciliation(ledgerWithNewDay);
    const sb72 = rec.rows.find((r) => r.norm === 'SB72');
    expect(sb72.openingQty).toBe(6);
    expect(sb72.outgoingQty).toBe(2);
    expect(sb72.systemClosing).toBe(4);
  });

  it('recommends opening-of-today (includeBaselineDay: true) when uploading on a new day after prior history', () => {
    const recMeta = recommendImportBaseline({
      mode: 'replace',
      currentStockMeta: { baselineDate: '2026-12-09', includeBaselineDay: true },
      entries: historicalEntries,
      stockIn: historicalStockIn,
      returns: historicalReturns,
      todayIso: '2026-12-29',
    });
    expect(recMeta.baselineDate).toBe('2026-12-29');
    expect(recMeta.includeBaselineDay).toBe(true);
    expect(recMeta.reason).toBe('opening-snapshot-include-today');

    const impact = analyzeBaselineImpact({
      entries: historicalEntries,
      stockIn: historicalStockIn,
      returns: historicalReturns,
      stockMeta: recMeta,
    });
    expect(impact.totalAffectedTxns).toBe(0);
    expect(isDateInBaselineWindow('2026-12-28', recMeta)).toBe(false);
    expect(isDateInBaselineWindow('2026-12-29', recMeta)).toBe(true);
  });

  it('preserves existing stockMeta on fresh empty ledger and in merge mode', () => {
    const initialMeta = { baselineDate: '2026-12-09', includeBaselineDay: true };
    const freshRec = recommendImportBaseline({
      mode: 'replace',
      currentStockMeta: initialMeta,
      entries: [],
      stockIn: [],
      returns: [],
      todayIso: '2026-12-29',
    });
    expect(freshRec.baselineDate).toBe('2026-12-09');
    expect(freshRec.includeBaselineDay).toBe(true);
    expect(freshRec.reason).toBe('no-history');

    const mergeRec = recommendImportBaseline({
      mode: 'merge',
      currentStockMeta: initialMeta,
      entries: historicalEntries,
      stockIn: historicalStockIn,
      returns: historicalReturns,
      todayIso: '2026-12-29',
    });
    expect(mergeRec.baselineDate).toBe('2026-12-09');
    expect(mergeRec.includeBaselineDay).toBe(true);
    expect(mergeRec.reason).toBe('merge-preserve');
  });

  it('reports exact affected transaction counts for stale baseline warning and validates applied meta', () => {
    const impact = analyzeBaselineImpact({
      entries: historicalEntries,
      stockIn: historicalStockIn,
      returns: historicalReturns,
      stockMeta: { baselineDate: '2026-12-09', includeBaselineDay: true },
    });
    expect(impact.outgoingCount).toBe(5);
    expect(impact.outgoingQty).toBe(116);
    expect(impact.stockInCount).toBe(1);
    expect(impact.stockInQty).toBe(100);
    expect(impact.returnCount).toBe(1);
    expect(impact.returnQty).toBe(5);
    expect(impact.totalAffectedTxns).toBe(7);
    expect(impact.latestTxnDate).toBe('2026-12-28');

    expect(
      applyStockImportBaseline(
        { baselineDate: '2026-12-09', includeBaselineDay: true },
        { baselineDate: '2026-12-28', includeBaselineDay: false }
      )
    ).toEqual({ baselineDate: '2026-12-28', includeBaselineDay: false });

    expect(
      applyStockImportBaseline(
        { baselineDate: '2026-12-09', includeBaselineDay: true },
        { baselineDate: 'invalid-date', includeBaselineDay: false }
      )
    ).toEqual({ baselineDate: '2026-12-09', includeBaselineDay: false });

    expect(normalizeStockMeta(null)).toEqual({ baselineDate: '2026-12-09', includeBaselineDay: true });
  });

  it('wires stock import baseline controls into public/index.html and caches helper in public/sw.js', () => {
    const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
    const sw = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');

    expect(html).toContain('./js/v5-stock-baseline.js');
    expect(html).toContain('id="stockImportBaselineDate"');
    expect(html).toContain('id="stockImportIncludeBaselineDay"');
    expect(html).toContain('id="stockImportBaselineNotice"');
    expect(html).toContain('initializeStockImportBaselineControls()');
    expect(html).toContain('saveStorage(STORAGE_KEYS.STOCK_META, state.stockMeta)');

    expect(sw).toContain("'/js/v5-stock-baseline.js'");
    expect(sw).toContain('stockout-ledger-v5-shell-3');
  });
});
