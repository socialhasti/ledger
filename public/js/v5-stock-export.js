/**
 * StockOut Ledger V5 — Main Updated Stock List Daily OUT Export Helper (LEDGER-V5-FIX-001)
 * - Scopes the Excel "Challan Out (-)" column strictly to the report date in Asia/Kolkata (IST).
 * - Preserves original cumulative stock calculation for "Product Quantity (Stock)" and all other columns.
 * - Formats actual recorded transaction timestamps (entry.createdAt) in IST without inventing missing timestamps.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.StockOutV5StockExport = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const IST_TIMEZONE = 'Asia/Kolkata';

  function normalizeCode(val) {
    return String(val ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function getIstDateParts(dateObj) {
    const dt = dateObj instanceof Date ? dateObj : new Date(dateObj);
    const dtf = new Intl.DateTimeFormat('en-GB', {
      timeZone: IST_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const parts = {};
    for (const p of dtf.formatToParts(dt)) {
      if (p.type !== 'literal') parts[p.type] = p.value;
    }
    const hour24 = parts.hour === '24' ? '00' : parts.hour;
    return {
      dd: parts.day,
      mm: parts.month,
      yyyy: parts.year,
      hh: hour24,
      min: parts.minute,
      ss: parts.second,
      isoDate: `${parts.year}-${parts.month}-${parts.day}`,
      dateTag: `${parts.day}${parts.month}${parts.year}`,
      stampReadable: `${parts.day}-${parts.month}-${parts.year} ${hour24}:${parts.minute}:${parts.second} IST`,
    };
  }

  function parseRecordedTimestamp(rawTs) {
    if (rawTs === null || rawTs === undefined || rawTs === '') return null;
    if (typeof rawTs === 'number') {
      return Number.isFinite(rawTs) && rawTs > 0 ? rawTs : null;
    }
    if (typeof rawTs === 'string') {
      const trimmed = rawTs.trim();
      if (!trimmed) return null;
      if (/^\d+$/.test(trimmed)) {
        const n = Number(trimmed);
        return Number.isFinite(n) && n > 0 ? n : null;
      }
      const parsed = Date.parse(trimmed);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    }
    if (rawTs instanceof Date) {
      const t = rawTs.getTime();
      return Number.isFinite(t) && t > 0 ? t : null;
    }
    return null;
  }

  function formatIstTransactionTimestamp(epochMs) {
    const dt = new Date(epochMs);
    const dtf = new Intl.DateTimeFormat('en-GB', {
      timeZone: IST_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    const parts = {};
    for (const p of dtf.formatToParts(dt)) {
      if (p.type !== 'literal') parts[p.type] = p.value;
    }
    const dayPeriod = String(parts.dayPeriod || '').toUpperCase();
    return `${parts.day}-${parts.month}-${parts.year} ${parts.hour}:${parts.minute} ${dayPeriod}`.trim();
  }

  function formatDisplayDate(isoStr) {
    if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return isoStr || '';
    const [y, m, d] = isoStr.split('-');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${d} ${months[Number(m) - 1] || m} ${y}`;
  }

  /**
   * Builds the Main Updated Stock List export rows with:
   * - Cumulative "Product Quantity (Stock)", "OG Opening Stock", "Stock In (+)", "Goods Return (+)" UNCHANGED
   * - Daily-only "Challan Out (-)" filtered strictly by entry.date === reportIsoDate (IST)
   * - "Out Date & Time (IST)" populated from actual recorded entry.createdAt timestamps (never download time, never invented)
   */
  function buildUpdatedStockExportData({ rows, unlisted = [], entries = [], stockMeta = {}, now = new Date(), reportDateIso = null }) {
    const istNow = getIstDateParts(now);
    const targetIsoDate = reportDateIso && /^\d{4}-\d{2}-\d{2}$/.test(reportDateIso)
      ? reportDateIso
      : istNow.isoDate;
    const [targetY, targetM, targetD] = targetIsoDate.split('-');
    const targetDisplayDate = `${targetD}-${targetM}-${targetY}`;
    const dateTag = `${targetD}${targetM}${targetY}`;

    // Aggregate same-day outgoing entries strictly by entry.date === targetIsoDate
    const dailyOutByNorm = new Map();
    for (const ent of entries) {
      if (!ent || ent.date !== targetIsoDate) continue;
      const norm = normalizeCode(ent.productCode);
      if (!norm) continue;
      if (!dailyOutByNorm.has(norm)) {
        dailyOutByNorm.set(norm, { qty: 0, timestamps: [] });
      }
      const bucket = dailyOutByNorm.get(norm);
      bucket.qty += Number(ent.quantity) || 0;
      const ts = parseRecordedTimestamp(ent.createdAt);
      if (ts !== null) {
        bucket.timestamps.push(ts);
      }
    }

    const dataRows = rows.map((r) => {
      const norm = r.norm || normalizeCode(r.productCode);
      const daily = dailyOutByNorm.get(norm);
      const dailyOutQty = daily ? Math.round(daily.qty) : 0;
      const formattedTimestamps = daily && daily.timestamps.length > 0
        ? [...daily.timestamps]
            .sort((a, b) => a - b)
            .map((ts) => formatIstTransactionTimestamp(ts))
            .join('; ')
        : '';

      return [
        r.productCode,
        Math.round(r.systemClosing),
        Math.round(r.openingQty),
        Math.round(r.stockInQty),
        dailyOutQty,
        Math.round(r.returnQty),
        r.brand || '',
        formattedTimestamps,
      ];
    });

    const totalDailyOut = dataRows.reduce((s, row) => s + (Number(row[4]) || 0), 0);
    const baseDateReadable = formatDisplayDate(stockMeta.baselineDate || '2026-12-09');

    const sheetRows = [
      [
        'Product Code / SKU',
        'Product Quantity (Stock)',
        'OG Opening Stock',
        'Stock In (+)',
        'Challan Out (-)',
        'Goods Return (+)',
        'Brand / Note',
        'Out Date & Time (IST)',
      ],
      ...dataRows,
      [],
      [
        'TOTAL',
        rows.reduce((s, r) => s + Math.round(r.systemClosing), 0),
        rows.reduce((s, r) => s + Math.round(r.openingQty), 0),
        rows.reduce((s, r) => s + Math.round(r.stockInQty), 0),
        totalDailyOut,
        rows.reduce((s, r) => s + Math.round(r.returnQty), 0),
        '',
        '',
      ],
      [],
      [`Updated Stock List as on Date: ${targetDisplayDate}`, `Generated Timestamp: ${istNow.stampReadable}`],
      [
        `Baseline OG Stocklist Date: ${baseDateReadable}`,
        `Deduction Rule: ${stockMeta.includeBaselineDay ? 'On & After Baseline Date' : 'Strictly After Baseline Date'}`,
      ],
      [
        `Challan Out (-) Scope: Daily Outgoing for ${targetDisplayDate} (IST) only`,
        'Product Quantity (Stock): Cumulative Available Stock (Unchanged)',
      ],
    ];

    if (unlisted.length > 0) {
      sheetRows.push([
        `WARNING: ${unlisted.length} Unlisted SKU(s) in Challans not in OG Stocklist`,
        unlisted.map((u) => `${u.productCode} (Out: ${u.out})`).join(', '),
      ]);
    }

    const colWidths = [
      { wch: 24 },
      { wch: 26 },
      { wch: 18 },
      { wch: 14 },
      { wch: 16 },
      { wch: 18 },
      { wch: 24 },
      { wch: 44 },
    ];

    const filenameBase = `Updated_Stock_List_as_on_${dateTag}_${istNow.hh}-${istNow.min}-${istNow.ss}`;

    return {
      targetIsoDate,
      dateTag,
      sheetName: `Stock_${dateTag}`,
      xlsxFilename: `${filenameBase}.xlsx`,
      csvFilename: `${filenameBase}.csv`,
      sheetRows,
      colWidths,
      totalDailyOut,
    };
  }

  return {
    IST_TIMEZONE,
    getIstDateParts,
    parseRecordedTimestamp,
    formatIstTransactionTimestamp,
    buildUpdatedStockExportData,
  };
});
