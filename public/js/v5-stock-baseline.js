/**
 * StockOut Ledger V5 — Baseline Date & Snapshot Import Guard (LEDGER-V5-FIX-002)
 *
 * Prevents double-deduction / double-addition of historical transactions when
 * uploading an updated OG Stocklist snapshot mid-stream while preserving exact
 * W4 stockMeta schema ({ baselineDate, includeBaselineDay }) and reconciliation math.
 */
(function initStockOutV5StockBaseline(global) {
  'use strict';

  const DEFAULT_BASELINE_DATE = '2026-12-09';

  function isIsoDate(val) {
    return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
  }

  function normalizeStockMeta(stockMeta) {
    const raw = stockMeta && typeof stockMeta === 'object' ? stockMeta : {};
    const baselineDate = isIsoDate(raw.baselineDate)
      ? raw.baselineDate.trim()
      : DEFAULT_BASELINE_DATE;
    const includeBaselineDay =
      raw.includeBaselineDay !== undefined ? Boolean(raw.includeBaselineDay) : true;
    return { baselineDate, includeBaselineDay };
  }

  function isDateInBaselineWindow(dateStr, stockMeta) {
    const meta = normalizeStockMeta(stockMeta);
    if (!dateStr) return true;
    return meta.includeBaselineDay ? dateStr >= meta.baselineDate : dateStr > meta.baselineDate;
  }

  function findLatestTransactionDate(entries = [], stockIn = [], returns = []) {
    let latest = '';
    const scan = (list) => {
      if (!Array.isArray(list)) return;
      for (const item of list) {
        const d = item && typeof item.date === 'string' ? item.date.trim() : '';
        if (isIsoDate(d) && (!latest || d > latest)) {
          latest = d;
        }
      }
    };
    scan(entries);
    scan(stockIn);
    scan(returns);
    return latest;
  }

  function analyzeBaselineImpact({ entries = [], stockIn = [], returns = [], stockMeta = {} } = {}) {
    const meta = normalizeStockMeta(stockMeta);
    let outgoingCount = 0;
    let outgoingQty = 0;
    let stockInCount = 0;
    let stockInQty = 0;
    let returnCount = 0;
    let returnQty = 0;

    for (const ent of Array.isArray(entries) ? entries : []) {
      if (!ent || !isDateInBaselineWindow(ent.date, meta)) continue;
      outgoingCount += 1;
      outgoingQty += Number(ent.quantity) || 0;
    }
    for (const rec of Array.isArray(stockIn) ? stockIn : []) {
      if (!rec || !isDateInBaselineWindow(rec.date, meta)) continue;
      stockInCount += 1;
      stockInQty += Number(rec.quantity) || 0;
    }
    for (const ret of Array.isArray(returns) ? returns : []) {
      if (!ret || !isDateInBaselineWindow(ret.date, meta)) continue;
      returnCount += 1;
      returnQty += Number(ret.quantity) || 0;
    }

    const latestTxnDate = findLatestTransactionDate(entries, stockIn, returns);
    const hasAnyHistory =
      (Array.isArray(entries) && entries.length > 0) ||
      (Array.isArray(stockIn) && stockIn.length > 0) ||
      (Array.isArray(returns) && returns.length > 0);

    return {
      stockMeta: meta,
      outgoingCount,
      outgoingQty,
      stockInCount,
      stockInQty,
      returnCount,
      returnQty,
      totalAffectedTxns: outgoingCount + stockInCount + returnCount,
      latestTxnDate,
      hasAnyHistory,
    };
  }

  function recommendImportBaseline({
    mode = 'replace',
    currentStockMeta = {},
    entries = [],
    stockIn = [],
    returns = [],
    todayIso = '',
  } = {}) {
    const current = normalizeStockMeta(currentStockMeta);
    const latestTxnDate = findLatestTransactionDate(entries, stockIn, returns);
    const hasAnyHistory = Boolean(latestTxnDate);

    if (mode !== 'replace') {
      return {
        baselineDate: current.baselineDate,
        includeBaselineDay: current.includeBaselineDay,
        reason: 'merge-preserve',
        latestTxnDate,
      };
    }

    if (!hasAnyHistory) {
      return {
        baselineDate: current.baselineDate,
        includeBaselineDay: current.includeBaselineDay,
        reason: 'no-history',
        latestTxnDate: '',
      };
    }

    const refDate = isIsoDate(todayIso) ? todayIso.trim() : latestTxnDate;

    // If transactions already exist on or after today (e.g., uploading an end-of-day
    // Updated Stock List after today's challans were already entered), exclude that
    // baseline day so today's already-accounted entries are NOT deducted a second time.
    if (latestTxnDate >= refDate) {
      return {
        baselineDate: latestTxnDate,
        includeBaselineDay: false,
        reason: 'closing-snapshot-exclude-day',
        latestTxnDate,
      };
    }

    // If all existing transactions are strictly before today (e.g., uploading a fresh
    // opening stock snapshot on a new day before entering today's challans), set
    // baselineDate = today with includeBaselineDay = true so prior days are excluded
    // while new entries made today ARE deducted.
    return {
      baselineDate: refDate,
      includeBaselineDay: true,
      reason: 'opening-snapshot-include-today',
      latestTxnDate,
    };
  }

  function applyStockImportBaseline(currentStockMeta, selection) {
    const fallback = normalizeStockMeta(currentStockMeta);
    if (!selection || typeof selection !== 'object') return fallback;
    const baselineDate = isIsoDate(selection.baselineDate)
      ? selection.baselineDate.trim()
      : fallback.baselineDate;
    const includeBaselineDay =
      selection.includeBaselineDay !== undefined
        ? Boolean(selection.includeBaselineDay)
        : fallback.includeBaselineDay;
    return { baselineDate, includeBaselineDay };
  }

  global.StockOutV5StockBaseline = {
    DEFAULT_BASELINE_DATE,
    isIsoDate,
    normalizeStockMeta,
    isDateInBaselineWindow,
    findLatestTransactionDate,
    analyzeBaselineImpact,
    recommendImportBaseline,
    applyStockImportBaseline,
  };
})(typeof window !== 'undefined' ? window : globalThis);
