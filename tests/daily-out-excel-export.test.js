import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { computeStockReconciliation } from '../worker/src/validation.js';

const root = process.cwd();

function loadStockExportHelper() {
  const code = fs.readFileSync(path.join(root, 'public/js/v5-stock-export.js'), 'utf8');
  const sandbox = { window: {}, console, Intl, Date, Map, Number, String, Array, Math };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.window.StockOutV5StockExport;
}

const { buildUpdatedStockExportData } = loadStockExportHelper();

// Load pinned SheetJS from public/vendor/xlsx.full.min.js for real .xlsx verification
function loadPinnedXlsx() {
  const code = fs.readFileSync(path.join(root, 'public/vendor/xlsx.full.min.js'), 'utf8');
  const sandbox = { window: {}, global: {}, self: {}, console };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.XLSX || sandbox.window.XLSX;
}

describe('LEDGER-V5-FIX-001 — Main Updated Stock List Daily OUT & IST Timestamp Export', () => {
  const stockMeta = { baselineDate: '2026-12-09', includeBaselineDay: true };

  it('satisfies exact acceptance scenario: OUT=13 (not 43), only 24 Dec IST timestamps, cumulative stock unchanged', () => {
    const ledger = {
      stockMeta,
      stockMaster: [
        { productCode: 'S.82', brand: 'DemoLine', openingQty: 100 },
        { productCode: 'M-14', brand: 'Classic', openingQty: 50 },
        { productCode: 'OLD-1', brand: 'Legacy', openingQty: 30 },
      ],
      stockIn: [
        { id: 'in_1', date: '2026-12-20', productCode: 'S.82', quantity: 10 },
      ],
      returns: [
        { id: 'gr_1', date: '2026-12-21', partyName: 'Alpha', productCode: 'S.82', quantity: 5 },
      ],
      entries: [
        // 15-12-2026, 11:30 AM IST -> 06:00 UTC
        { id: 'e1', date: '2026-12-15', shopName: 'Alpha', bookName: 'A Book', productCode: 'S.82', quantity: 10, createdAt: Date.parse('2026-12-15T06:00:00Z') },
        // 19-12-2026, 02:15 PM IST -> 08:45 UTC
        { id: 'e2', date: '2026-12-19', shopName: 'Alpha', bookName: 'A Book', productCode: 'S.82', quantity: 20, createdAt: Date.parse('2026-12-19T08:45:00Z') },
        // 24-12-2026, 10:30 AM IST -> 05:00 UTC
        { id: 'e3', date: '2026-12-24', shopName: 'Beta', bookName: 'A Book', productCode: 'S.82', quantity: 5, createdAt: Date.parse('2026-12-24T05:00:00Z') },
        // 24-12-2026, 04:45 PM IST -> 11:15 UTC
        { id: 'e4', date: '2026-12-24', shopName: 'Gamma', bookName: 'B Book', productCode: 'S 82', quantity: 8, createdAt: Date.parse('2026-12-24T11:15:00Z') },
        // Previous-day only SKU (M-14)
        { id: 'e5', date: '2026-12-19', shopName: 'Alpha', bookName: 'A Book', productCode: 'M-14', quantity: 10, createdAt: Date.parse('2026-12-19T09:00:00Z') },
        // Backdated entry created on 24-12-2026 but with transaction date 15-12-2026 (must NOT count in 24 Dec OUT)
        { id: 'e6', date: '2026-12-15', shopName: 'Alpha', bookName: 'A Book', productCode: 'M-14', quantity: 4, createdAt: Date.parse('2026-12-24T06:30:00Z') },
        // Older record on 24-12-2026 WITHOUT recorded timestamp (must include qty=6, leave timestamp blank)
        { id: 'e7', date: '2026-12-24', shopName: 'Legacy Shop', bookName: 'C Book', productCode: 'OLD-1', quantity: 6 },
      ],
    };

    const { rows, unlisted } = computeStockReconciliation(ledger);
    // Download triggered at 24-12-2026 07:15 PM IST (13:45 UTC)
    const downloadNow = new Date('2026-12-24T13:45:00Z');
    const result = buildUpdatedStockExportData({
      rows,
      unlisted,
      entries: ledger.entries,
      stockMeta,
      now: downloadNow,
    });

    expect(result.targetIsoDate).toBe('2026-12-24');
    expect(result.sheetName).toBe('Stock_24122026');
    expect(result.xlsxFilename).toBe('Updated_Stock_List_as_on_24122026_19-15-00.xlsx');

    // Header row preserves original 7 columns + 1 minimal timestamp column
    expect(result.sheetRows[0]).toEqual([
      'Product Code / SKU',
      'Product Quantity (Stock)',
      'OG Opening Stock',
      'Stock In (+)',
      'Challan Out (-)',
      'Goods Return (+)',
      'Brand / Note',
      'Out Date & Time (IST)',
    ]);

    const s82 = result.sheetRows[1];
    // Cumulative closing: 100 + 10 - (10+20+5+8=43) + 5 = 72 (UNCHANGED!)
    expect(s82[0]).toBe('S.82');
    expect(s82[1]).toBe(72);
    expect(s82[2]).toBe(100);
    expect(s82[3]).toBe(10);
    expect(s82[4]).toBe(13); // Daily OUT only (5 + 8), NOT 43!
    expect(s82[5]).toBe(5);
    expect(s82[6]).toBe('DemoLine');
    expect(s82[7]).toBe('24-12-2026 10:30 AM; 24-12-2026 04:45 PM');
    expect(s82[7]).not.toContain('07:15'); // Never substitutes download time

    // M-14: no outgoing entries on 24-12-2026 (backdated 15 Dec entry excluded from today's OUT)
    const m14 = result.sheetRows[2];
    expect(m14[0]).toBe('M-14');
    expect(m14[1]).toBe(36); // Cumulative: 50 - 10 - 4 = 36 (UNCHANGED!)
    expect(m14[4]).toBe(0);  // Daily OUT = 0
    expect(m14[7]).toBe(''); // Blank timestamp when no qualifying entries

    // OLD-1: record without createdAt -> qty included, timestamp stays blank (never invented)
    const old1 = result.sheetRows[3];
    expect(old1[0]).toBe('OLD-1');
    expect(old1[1]).toBe(24); // 30 - 6
    expect(old1[4]).toBe(6);
    expect(old1[7]).toBe('');

    // TOTAL row sums daily OUT (13 + 0 + 6 = 19) while preserving cumulative stock total (72 + 36 + 24 = 132)
    const totalRow = result.sheetRows[5];
    expect(totalRow[0]).toBe('TOTAL');
    expect(totalRow[1]).toBe(132);
    expect(totalRow[4]).toBe(19);
  });

  it('handles IST midnight boundary correctly even when UTC date is still the previous day', () => {
    const ledger = {
      stockMeta,
      stockMaster: [{ productCode: 'MID-1', brand: '', openingQty: 50 }],
      stockIn: [],
      returns: [],
      entries: [
        // 23-12-2026 11:55 PM IST -> 2026-12-23T18:25:00Z
        { id: 'm1', date: '2026-12-23', shopName: 'Night Shop', bookName: 'A Book', productCode: 'MID-1', quantity: 9, createdAt: Date.parse('2026-12-23T18:25:00Z') },
        // 24-12-2026 12:05 AM IST -> 2026-12-23T18:35:00Z
        { id: 'm2', date: '2026-12-24', shopName: 'Midnight Shop', bookName: 'A Book', productCode: 'MID-1', quantity: 4, createdAt: Date.parse('2026-12-23T18:35:00Z') },
      ],
    };

    const { rows, unlisted } = computeStockReconciliation(ledger);
    // Report generated at 2026-12-23T18:40:00Z = 2026-12-24 12:10 AM IST!
    const istAfterMidnight = new Date('2026-12-23T18:40:00Z');
    const result = buildUpdatedStockExportData({
      rows,
      unlisted,
      entries: ledger.entries,
      stockMeta,
      now: istAfterMidnight,
    });

    expect(result.targetIsoDate).toBe('2026-12-24');
    expect(result.sheetRows[1][1]).toBe(37); // Cumulative 50 - 9 - 4 = 37
    expect(result.sheetRows[1][4]).toBe(4);  // Only 24-12-2026 entry
    expect(result.sheetRows[1][7]).toBe('24-12-2026 12:05 AM');
  });

  it('generates a valid .xlsx workbook via pinned SheetJS and preserves unrelated export handlers', () => {
    const XLSX = loadPinnedXlsx();
    const ledger = {
      stockMeta,
      stockMaster: [{ productCode: 'S.82', brand: 'Demo', openingQty: 100 }],
      stockIn: [],
      returns: [],
      entries: [
        { id: 'x1', date: '2026-12-15', shopName: 'A', bookName: 'A Book', productCode: 'S.82', quantity: 10, createdAt: Date.parse('2026-12-15T06:00:00Z') },
        { id: 'x2', date: '2026-12-24', shopName: 'B', bookName: 'A Book', productCode: 'S.82', quantity: 5, createdAt: Date.parse('2026-12-24T05:00:00Z') },
        { id: 'x3', date: '2026-12-24', shopName: 'C', bookName: 'A Book', productCode: 'S.82', quantity: 8, createdAt: Date.parse('2026-12-24T11:15:00Z') },
      ],
    };

    const { rows, unlisted } = computeStockReconciliation(ledger);
    const exp = buildUpdatedStockExportData({
      rows,
      unlisted,
      entries: ledger.entries,
      stockMeta,
      now: new Date('2026-12-24T13:45:00Z'),
    });

    const ws = XLSX.utils.aoa_to_sheet(exp.sheetRows);
    ws['!cols'] = exp.colWidths;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, exp.sheetName);
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    const parsedWb = XLSX.read(buf, { type: 'buffer' });
    expect(parsedWb.SheetNames).toEqual(['Stock_24122026']);
    const parsedRows = XLSX.utils.sheet_to_json(parsedWb.Sheets['Stock_24122026'], { header: 1, defval: '' });
    expect(parsedRows[1][0]).toBe('S.82');
    expect(parsedRows[1][1]).toBe(77); // Cumulative 100 - 23
    expect(parsedRows[1][4]).toBe(13); // Daily OUT 5 + 8
    expect(parsedRows[1][7]).toBe('24-12-2026 10:30 AM; 24-12-2026 04:45 PM');

    // Confirm unrelated exports in public/index.html were NOT modified or removed
    const indexHtml = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
    expect(indexHtml).toContain('exportAllCsvBtn');
    expect(indexHtml).toContain('exportFilteredCsvBtn');
    expect(indexHtml).toContain('exportDeductionReportCsvBtn');
    expect(indexHtml).toContain('exportJsonBackupBtn');
    expect(indexHtml).toContain('./js/v5-stock-export.js');
  });
});
