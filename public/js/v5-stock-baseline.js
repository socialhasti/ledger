/**
 * StockOut Ledger V5 — Permanent Stocklist Upload & Baseline Cutoff Engine (LEDGER-V5-FIX-002)
 *
 * Supports recurring full OG Stocklist snapshot uploads (including multiple uploads on the
 * same IST calendar day with subsequent same-day outgoing/stock-in/return transactions),
 * partial new-SKU additions without altering existing inventory or baseline, omitted-SKU
 * preservation, and full backward compatibility with Backup 3.0 ({ baselineDate, includeBaselineDay }).
 */
(function initStockOutV5StockBaseline(global) {
  'use strict';

  const DEFAULT_BASELINE_DATE = '2026-12-09';
  const IST_TIMEZONE = 'Asia/Kolkata';

  function isIsoDate(val) {
    return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
  }

  function isValidEpochMs(val) {
    return typeof val === 'number' && Number.isFinite(val) && val > 0;
  }

  function normalizeCode(val) {
    return String(val ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function getIstDateIso(now = new Date()) {
    const dt = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: IST_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(dt);
    const map = {};
    for (const p of parts) map[p.type] = p.value;
    return `${map.year}-${map.month}-${map.day}`;
  }

  function formatIstTime(epochMs) {
    if (!isValidEpochMs(epochMs)) return '';
    return (
      new Intl.DateTimeFormat('en-IN', {
        timeZone: IST_TIMEZONE,
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }).format(new Date(epochMs)) + ' IST'
    );
  }

  function normalizeStockMeta(stockMeta) {
    const raw = stockMeta && typeof stockMeta === 'object' ? stockMeta : {};
    const baselineDate = isIsoDate(raw.baselineDate)
      ? raw.baselineDate.trim()
      : DEFAULT_BASELINE_DATE;
    const includeBaselineDay =
      raw.includeBaselineDay !== undefined ? Boolean(raw.includeBaselineDay) : true;

    const normalized = { baselineDate, includeBaselineDay };
    if (isValidEpochMs(raw.baselineCutoffAt)) {
      normalized.baselineCutoffAt = Math.trunc(raw.baselineCutoffAt);
    }
    if (isValidEpochMs(raw.uploadedAt)) {
      normalized.uploadedAt = Math.trunc(raw.uploadedAt);
    }
    return normalized;
  }

  /**
   * Canonical baseline inclusion rule (identical to worker/src/validation.js):
   * - Strictly later calendar day (date > baselineDate): ALWAYS included.
   * - Strictly earlier calendar day (date < baselineDate): ALWAYS excluded (even if backdated later).
   * - Same calendar day (date === baselineDate):
   *   - includeBaselineDay === true: included (opening stock of date).
   *   - includeBaselineDay === false:
   *     - If stockMeta.baselineCutoffAt is set AND record has a real numeric createdAt:
   *       included ONLY if record.createdAt > stockMeta.baselineCutoffAt.
   *     - Otherwise (date-only cutoff or missing createdAt — never fabricate timestamps):
   *       excluded (already reflected in snapshot).
   */
  function isTransactionInBaselineWindow(recordOrDate, stockMeta) {
    const meta = normalizeStockMeta(stockMeta);
    const isObj = recordOrDate && typeof recordOrDate === 'object';
    const dateStr = isObj ? String(recordOrDate.date || '').trim() : String(recordOrDate || '').trim();
    if (!dateStr) return true;

    if (dateStr > meta.baselineDate) return true;
    if (dateStr < meta.baselineDate) return false;

    // Same calendar day (dateStr === meta.baselineDate)
    if (meta.includeBaselineDay) return true;

    if (isValidEpochMs(meta.baselineCutoffAt) && isObj && isValidEpochMs(recordOrDate.createdAt)) {
      return recordOrDate.createdAt > meta.baselineCutoffAt;
    }
    return false;
  }

  function isDateInBaselineWindow(dateStr, stockMeta) {
    return isTransactionInBaselineWindow(dateStr, stockMeta);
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
      if (!ent || !isTransactionInBaselineWindow(ent, meta)) continue;
      outgoingCount += 1;
      outgoingQty += Number(ent.quantity) || 0;
    }
    for (const rec of Array.isArray(stockIn) ? stockIn : []) {
      if (!rec || !isTransactionInBaselineWindow(rec, meta)) continue;
      stockInCount += 1;
      stockInQty += Number(rec.quantity) || 0;
    }
    for (const ret of Array.isArray(returns) ? returns : []) {
      if (!ret || !isTransactionInBaselineWindow(ret, meta)) continue;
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

  /**
   * Recommends the default baseline metadata when opening the Stock Master import modal.
   * - Partial SKU addition ('merge'): preserves currentStockMeta untouched.
   * - Full updated snapshot ('replace'): ALWAYS defaults to current business date in Asia/Kolkata
   *   (IST) with includeBaselineDay = false and baselineCutoffAt = nowMs so prior movements
   *   are never re-deducted while subsequent same-day movements ARE deducted normally.
   */
  function recommendImportBaseline({
    mode = 'replace',
    currentStockMeta = {},
    entries = [],
    stockIn = [],
    returns = [],
    todayIso = '',
    now = new Date(),
  } = {}) {
    const current = normalizeStockMeta(currentStockMeta);
    const latestTxnDate = findLatestTransactionDate(entries, stockIn, returns);

    if (mode !== 'replace') {
      return {
        ...current,
        reason: 'partial-preserve',
        latestTxnDate,
      };
    }

    const dt = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
    const nowMs = Math.trunc(dt.getTime());
    const istToday = isIsoDate(todayIso) ? todayIso.trim() : getIstDateIso(dt);

    return {
      baselineDate: istToday,
      includeBaselineDay: false,
      baselineCutoffAt: nowMs,
      uploadedAt: nowMs,
      reason: 'ist-snapshot-cutoff',
      latestTxnDate,
    };
  }

  /**
   * Resolves the final persisted stockMeta when the user confirms Stock Master import.
   * Records actual uploadedAt separately from effective baselineCutoffAt:
   * - If mode !== 'replace': returns currentStockMeta completely unchanged.
   * - If mode === 'replace':
   *   - uploadedAt is always set to the actual upload timestamp (nowMs).
   *   - If includeBaselineDay === false AND selected baselineDate === current IST date:
   *     baselineCutoffAt = nowMs (enables subsequent same-day transactions & multiple same-day uploads).
   *   - If user selected an earlier date (e.g. yesterday's closing stock) OR checked includeBaselineDay:
   *     baselineCutoffAt is omitted so date-level boundary applies cleanly.
   */
  function resolveImportStockMeta({
    mode = 'replace',
    currentStockMeta = {},
    selectedBaselineDate = '',
    selectedIncludeBaselineDay = false,
    todayIso = '',
    now = new Date(),
  } = {}) {
    const current = normalizeStockMeta(currentStockMeta);
    if (mode !== 'replace') {
      return current;
    }

    const dt = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
    const nowMs = Math.trunc(dt.getTime());
    const istToday = isIsoDate(todayIso) ? todayIso.trim() : getIstDateIso(dt);
    const baselineDate = isIsoDate(selectedBaselineDate) ? selectedBaselineDate.trim() : istToday;
    const includeBaselineDay = Boolean(selectedIncludeBaselineDay);

    const next = {
      baselineDate,
      includeBaselineDay,
      uploadedAt: nowMs,
    };
    if (!includeBaselineDay && baselineDate === istToday) {
      next.baselineCutoffAt = nowMs;
    }
    return next;
  }

  function applyStockImportBaseline(currentStockMeta, selection) {
    const fallback = normalizeStockMeta(currentStockMeta);
    if (!selection || typeof selection !== 'object') return fallback;
    return normalizeStockMeta({
      baselineDate: isIsoDate(selection.baselineDate) ? selection.baselineDate.trim() : fallback.baselineDate,
      includeBaselineDay:
        selection.includeBaselineDay !== undefined
          ? Boolean(selection.includeBaselineDay)
          : fallback.includeBaselineDay,
      baselineCutoffAt: selection.baselineCutoffAt,
      uploadedAt: selection.uploadedAt,
    });
  }

  /**
   * Compares existing Stock Master against pending uploaded rows to detect:
   * - omittedSkus: existing SKUs missing from the uploaded file (risk of accidental deletion)
   * - newSkus: brand-new SKUs introduced in the uploaded file
   * - existingMatches: SKUs present in both
   */
  function analyzeOmittedSkus(currentStockMaster = [], pendingStockImport = []) {
    const existingByNorm = new Map();
    for (const item of Array.isArray(currentStockMaster) ? currentStockMaster : []) {
      const norm = normalizeCode(item?.productCode);
      if (norm && !existingByNorm.has(norm)) existingByNorm.set(norm, item);
    }

    const incomingNorms = new Set();
    const newSkus = [];
    const existingMatches = [];
    for (const item of Array.isArray(pendingStockImport) ? pendingStockImport : []) {
      const norm = normalizeCode(item?.productCode);
      if (!norm || incomingNorms.has(norm)) continue;
      incomingNorms.add(norm);
      if (existingByNorm.has(norm)) {
        existingMatches.push(item);
      } else {
        newSkus.push(item);
      }
    }

    const omittedSkus = [];
    for (const [norm, item] of existingByNorm.entries()) {
      if (!incomingNorms.has(norm)) {
        omittedSkus.push(item);
      }
    }

    return { omittedSkus, newSkus, existingMatches };
  }

  /**
   * Builds the next Stock Master array safely for both modes:
   * - 'replace' (Full Updated Snapshot):
   *   - Uses uploaded quantities (combining duplicates inside the file, keeping zero-stock SKUs).
   *   - If preserveOmitted is true, carries forward omitted existing SKUs at their current
   *     computed closing stock (currentClosingMap) so they are neither deleted nor double-deducted.
   * - 'merge' (Partial New-SKU Addition):
   *   - Preserves ALL existing SKUs completely untouched (never alters openingQty or baseline).
   *   - Appends ONLY genuinely new SKUs (including zero-stock new SKUs) not already in Stock Master.
   */
  function buildMergedStockMaster({
    mode = 'replace',
    currentStockMaster = [],
    currentClosingMap = null,
    pendingStockImport = [],
    preserveOmitted = true,
  } = {}) {
    if (mode !== 'replace') {
      const resultMap = new Map();
      for (const item of Array.isArray(currentStockMaster) ? currentStockMaster : []) {
        const norm = normalizeCode(item?.productCode);
        if (!norm) continue;
        resultMap.set(norm, { ...item });
      }
      let addedCount = 0;
      let skippedExistingCount = 0;
      const incomingNewMap = new Map();
      for (const item of Array.isArray(pendingStockImport) ? pendingStockImport : []) {
        const norm = normalizeCode(item?.productCode);
        if (!norm) continue;
        if (resultMap.has(norm)) {
          skippedExistingCount += 1;
          continue;
        }
        if (incomingNewMap.has(norm)) {
          const existingNew = incomingNewMap.get(norm);
          existingNew.openingQty = (Number(existingNew.openingQty) || 0) + (Number(item.openingQty) || 0);
          if (!existingNew.brand && item.brand) existingNew.brand = item.brand;
        } else {
          incomingNewMap.set(norm, {
            productCode: item.productCode,
            brand: item.brand || '',
            openingQty: Number(item.openingQty) || 0,
            ...(item.rate ? { rate: item.rate } : {}),
          });
        }
      }
      for (const [norm, newItem] of incomingNewMap.entries()) {
        resultMap.set(norm, newItem);
        addedCount += 1;
      }
      return {
        stockMaster: Array.from(resultMap.values()),
        addedCount,
        skippedExistingCount,
        preservedOmittedCount: 0,
        removedOmittedCount: 0,
      };
    }

    // Full snapshot replace mode
    const existingByNorm = new Map();
    for (const item of Array.isArray(currentStockMaster) ? currentStockMaster : []) {
      const norm = normalizeCode(item?.productCode);
      if (norm && !existingByNorm.has(norm)) existingByNorm.set(norm, item);
    }

    const nextMap = new Map();
    let addedCount = 0;
    for (const item of Array.isArray(pendingStockImport) ? pendingStockImport : []) {
      const norm = normalizeCode(item?.productCode);
      if (!norm) continue;
      if (nextMap.has(norm)) {
        const existing = nextMap.get(norm);
        existing.openingQty = (Number(existing.openingQty) || 0) + (Number(item.openingQty) || 0);
        if (!existing.brand && item.brand) existing.brand = item.brand;
      } else {
        const prev = existingByNorm.get(norm);
        if (!prev) addedCount += 1;
        nextMap.set(norm, {
          productCode: item.productCode,
          brand: item.brand || (prev ? prev.brand || '' : ''),
          openingQty: Number(item.openingQty) || 0,
          ...(item.rate ? { rate: item.rate } : prev && prev.rate ? { rate: prev.rate } : {}),
        });
      }
    }

    let preservedOmittedCount = 0;
    let removedOmittedCount = 0;
    for (const [norm, prev] of existingByNorm.entries()) {
      if (nextMap.has(norm)) continue;
      if (preserveOmitted) {
        const closingRow = currentClosingMap && typeof currentClosingMap.get === 'function'
          ? currentClosingMap.get(norm)
          : null;
        const carryQty = closingRow && Number.isFinite(Number(closingRow.systemClosing))
          ? Number(closingRow.systemClosing)
          : Number(prev.openingQty) || 0;
        nextMap.set(norm, {
          ...prev,
          openingQty: carryQty,
        });
        preservedOmittedCount += 1;
      } else {
        removedOmittedCount += 1;
      }
    }

    return {
      stockMaster: Array.from(nextMap.values()),
      addedCount,
      skippedExistingCount: 0,
      preservedOmittedCount,
      removedOmittedCount,
    };
  }

  global.StockOutV5StockBaseline = {
    DEFAULT_BASELINE_DATE,
    IST_TIMEZONE,
    isIsoDate,
    isValidEpochMs,
    getIstDateIso,
    formatIstTime,
    normalizeStockMeta,
    isTransactionInBaselineWindow,
    isDateInBaselineWindow,
    findLatestTransactionDate,
    analyzeBaselineImpact,
    recommendImportBaseline,
    resolveImportStockMeta,
    applyStockImportBaseline,
    analyzeOmittedSkus,
    buildMergedStockMaster,
  };
})(typeof window !== 'undefined' ? window : globalThis);
