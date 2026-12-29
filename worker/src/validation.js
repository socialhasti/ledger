/**
 * Strict schema validation and W4-compatible stock reconciliation & backup format 3.0 validation.
 * Preserves all original W4 field names, calculations, and normalization rules.
 */

export const DEFAULT_BOOKS = ['A Book', 'B Book', 'C Book', 'D Book', 'E Book'];
export const DEFAULT_MISTAKE_TYPES = [
  'Wrong Challan Made',
  'Incoming Not Updated on Time',
  'No Stock',
  'Complimentary Not Marked',
];

export const DEFAULT_MAX_PAYLOAD_BYTES = 900_000; // Safeguard below D1 1MB row limit

export function cleanText(val) {
  return String(val ?? '').trim().replace(/\s+/g, ' ');
}

export function normalizeCode(val) {
  return String(val ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatDisplayCode(val) {
  return cleanText(val).toUpperCase();
}

export function normalizeEmail(email) {
  return String(email ?? '').trim().toLowerCase();
}

export function isValidEmail(email) {
  const e = normalizeEmail(email);
  return e.length >= 5 && e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

export function validatePasswordStrength(password) {
  if (typeof password !== 'string') return 'Password is required.';
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (password.length > 128) return 'Password must be 128 characters or fewer.';
  return null;
}

export function createEmptyLedgerPayload() {
  return {
    entries: [],
    stockIn: [],
    returns: [],
    mistakes: [],
    mistakeTypes: [...DEFAULT_MISTAKE_TYPES],
    partyMaster: [],
    books: [...DEFAULT_BOOKS],
    stockMaster: [],
    physicalCounts: {},
    stockMeta: {
      baselineDate: '2026-12-09',
      includeBaselineDay: true,
    },
  };
}

function isIsoDate(val) {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function isFiniteInt(val) {
  return typeof val === 'number' && Number.isFinite(val) && Math.round(val) === val;
}

/**
 * Validates full ledger state or W4 Backup Format 3.0 payload before any local or cloud write.
 * Rejects partial, malformed, or oversized payloads without mutation.
 */
export function validateLedgerPayload(raw, maxBytes = DEFAULT_MAX_PAYLOAD_BYTES) {
  const errors = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['Payload must be a JSON object.'] };
  }

  // Require all core arrays/objects to prevent silent partial overwrites
  const requiredArrays = [
    'entries',
    'stockIn',
    'returns',
    'mistakes',
    'mistakeTypes',
    'partyMaster',
    'books',
    'stockMaster',
  ];
  for (const key of requiredArrays) {
    if (!Array.isArray(raw[key])) {
      errors.push(`Field "${key}" must be an array.`);
    }
  }
  if (!raw.physicalCounts || typeof raw.physicalCounts !== 'object' || Array.isArray(raw.physicalCounts)) {
    errors.push('Field "physicalCounts" must be an object.');
  }
  if (!raw.stockMeta || typeof raw.stockMeta !== 'object' || Array.isArray(raw.stockMeta)) {
    errors.push('Field "stockMeta" must be an object.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  // Validate entries
  for (let i = 0; i < raw.entries.length; i++) {
    const e = raw.entries[i];
    if (!e || typeof e !== 'object') {
      errors.push(`entries[${i}] must be an object.`);
      break;
    }
    if (!isIsoDate(e.date)) {
      errors.push(`entries[${i}].date must be YYYY-MM-DD.`);
      break;
    }
    if (typeof e.shopName !== 'string' || !cleanText(e.shopName)) {
      errors.push(`entries[${i}].shopName is required.`);
      break;
    }
    if (typeof e.productCode !== 'string' || !cleanText(e.productCode)) {
      errors.push(`entries[${i}].productCode is required.`);
      break;
    }
    const qty = Number(e.quantity);
    if (!isFiniteInt(qty) || qty <= 0) {
      errors.push(`entries[${i}].quantity must be a positive integer.`);
      break;
    }
  }

  // Validate stockIn
  for (let i = 0; i < raw.stockIn.length; i++) {
    const r = raw.stockIn[i];
    if (!r || typeof r !== 'object' || !isIsoDate(r.date) || !cleanText(r.productCode)) {
      errors.push(`stockIn[${i}] has invalid date or productCode.`);
      break;
    }
    const qty = Number(r.quantity);
    if (!isFiniteInt(qty) || qty <= 0) {
      errors.push(`stockIn[${i}].quantity must be a positive integer.`);
      break;
    }
  }

  // Validate returns
  for (let i = 0; i < raw.returns.length; i++) {
    const r = raw.returns[i];
    if (!r || typeof r !== 'object' || !isIsoDate(r.date) || !cleanText(r.productCode) || !cleanText(r.partyName)) {
      errors.push(`returns[${i}] has invalid date, partyName, or productCode.`);
      break;
    }
    const qty = Number(r.quantity);
    if (!isFiniteInt(qty) || qty <= 0) {
      errors.push(`returns[${i}].quantity must be a positive integer.`);
      break;
    }
  }

  // Validate mistakes
  for (let i = 0; i < raw.mistakes.length; i++) {
    const m = raw.mistakes[i];
    if (!m || typeof m !== 'object' || !isIsoDate(m.date) || !cleanText(m.person) || !cleanText(m.description)) {
      errors.push(`mistakes[${i}] has invalid date, person, or description.`);
      break;
    }
  }

  // Validate stockMaster
  for (let i = 0; i < raw.stockMaster.length; i++) {
    const s = raw.stockMaster[i];
    if (!s || typeof s !== 'object' || !cleanText(s.productCode)) {
      errors.push(`stockMaster[${i}].productCode is required.`);
      break;
    }
    const oq = Number(s.openingQty);
    if (!Number.isFinite(oq)) {
      errors.push(`stockMaster[${i}].openingQty must be numeric.`);
      break;
    }
  }

  // Validate physicalCounts
  for (const [k, v] of Object.entries(raw.physicalCounts)) {
    if (!k || typeof v !== 'number' || !Number.isFinite(v)) {
      errors.push(`physicalCounts["${k}"] must be a finite number.`);
      break;
    }
  }

  // Validate stockMeta (backward-compatible with Backup 3.0 + optional cutoff/upload timestamps)
  if (raw.stockMeta.baselineDate && !isIsoDate(raw.stockMeta.baselineDate)) {
    errors.push('stockMeta.baselineDate must be YYYY-MM-DD.');
  }
  if (
    raw.stockMeta.baselineCutoffAt !== undefined &&
    raw.stockMeta.baselineCutoffAt !== null &&
    (!isFiniteInt(Number(raw.stockMeta.baselineCutoffAt)) || Number(raw.stockMeta.baselineCutoffAt) <= 0)
  ) {
    errors.push('stockMeta.baselineCutoffAt must be a positive integer epoch timestamp.');
  }
  if (
    raw.stockMeta.uploadedAt !== undefined &&
    raw.stockMeta.uploadedAt !== null &&
    (!isFiniteInt(Number(raw.stockMeta.uploadedAt)) || Number(raw.stockMeta.uploadedAt) <= 0)
  ) {
    errors.push('stockMeta.uploadedAt must be a positive integer epoch timestamp.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const normalized = {
    entries: raw.entries,
    stockIn: raw.stockIn,
    returns: raw.returns,
    mistakes: raw.mistakes,
    mistakeTypes: raw.mistakeTypes.length ? raw.mistakeTypes : [...DEFAULT_MISTAKE_TYPES],
    partyMaster: raw.partyMaster,
    books: raw.books.length ? raw.books : [...DEFAULT_BOOKS],
    stockMaster: raw.stockMaster,
    physicalCounts: raw.physicalCounts,
    stockMeta: {
      baselineDate: raw.stockMeta.baselineDate || '2026-12-09',
      includeBaselineDay:
        raw.stockMeta.includeBaselineDay !== undefined
          ? Boolean(raw.stockMeta.includeBaselineDay)
          : true,
      ...(raw.stockMeta.baselineCutoffAt !== undefined &&
      raw.stockMeta.baselineCutoffAt !== null &&
      Number.isFinite(Number(raw.stockMeta.baselineCutoffAt)) &&
      Number(raw.stockMeta.baselineCutoffAt) > 0
        ? { baselineCutoffAt: Math.trunc(Number(raw.stockMeta.baselineCutoffAt)) }
        : {}),
      ...(raw.stockMeta.uploadedAt !== undefined &&
      raw.stockMeta.uploadedAt !== null &&
      Number.isFinite(Number(raw.stockMeta.uploadedAt)) &&
      Number(raw.stockMeta.uploadedAt) > 0
        ? { uploadedAt: Math.trunc(Number(raw.stockMeta.uploadedAt)) }
        : {}),
    },
  };

  const json = JSON.stringify(normalized);
  const bytes = new TextEncoder().encode(json).byteLength;
  if (bytes > maxBytes) {
    return {
      valid: false,
      errors: [`Ledger payload size (${bytes} bytes) exceeds maximum allowed limit (${maxBytes} bytes).`],
    };
  }

  return {
    valid: true,
    errors: [],
    payload: normalized,
    json,
    bytes,
  };
}

/**
 * Exact W4 stock reconciliation algorithm for verification and summaries.
 */
export function computeStockReconciliation(ledger) {
  const base = ledger.stockMeta?.baselineDate || '2026-12-09';
  const includeBaselineDay =
    ledger.stockMeta?.includeBaselineDay !== undefined
      ? Boolean(ledger.stockMeta.includeBaselineDay)
      : true;
  const rawCutoff = ledger.stockMeta?.baselineCutoffAt;
  const baselineCutoffAt =
    typeof rawCutoff === 'number' && Number.isFinite(rawCutoff) && rawCutoff > 0
      ? Math.trunc(rawCutoff)
      : null;

  const isAfter = (record) => {
    const dateStr = record && typeof record === 'object' ? record.date : record;
    if (!dateStr) return true;
    if (dateStr > base) return true;
    if (dateStr < base) return false;
    if (includeBaselineDay) return true;
    if (
      baselineCutoffAt !== null &&
      record &&
      typeof record === 'object' &&
      typeof record.createdAt === 'number' &&
      Number.isFinite(record.createdAt) &&
      record.createdAt > 0
    ) {
      return record.createdAt > baselineCutoffAt;
    }
    return false;
  };

  const skuMap = new Map();
  for (const item of ledger.stockMaster || []) {
    const norm = normalizeCode(item.productCode);
    if (!norm) continue;
    if (!skuMap.has(norm)) {
      skuMap.set(norm, {
        norm,
        productCode: formatDisplayCode(item.productCode),
        brand: cleanText(item.brand || ''),
        openingQty: Number(item.openingQty) || 0,
        stockInQty: 0,
        outgoingQty: 0,
        returnQty: 0,
        systemClosing: 0,
      });
    } else {
      const existing = skuMap.get(norm);
      existing.openingQty += Number(item.openingQty) || 0;
      if (!existing.brand && item.brand) existing.brand = cleanText(item.brand);
    }
  }

  const unlistedMap = new Map();
  const addUnlisted = (norm, code, field, qty) => {
    if (!unlistedMap.has(norm)) {
      unlistedMap.set(norm, { norm, productCode: formatDisplayCode(code), stockIn: 0, out: 0, gr: 0 });
    }
    unlistedMap.get(norm)[field] += qty;
  };

  for (const rec of ledger.stockIn || []) {
    if (!isAfter(rec)) continue;
    const norm = normalizeCode(rec.productCode);
    if (!norm) continue;
    const qty = Number(rec.quantity) || 0;
    if (skuMap.has(norm)) skuMap.get(norm).stockInQty += qty;
    else addUnlisted(norm, rec.productCode, 'stockIn', qty);
  }

  for (const ent of ledger.entries || []) {
    if (!isAfter(ent)) continue;
    const norm = normalizeCode(ent.productCode);
    if (!norm) continue;
    const qty = Number(ent.quantity) || 0;
    if (skuMap.has(norm)) skuMap.get(norm).outgoingQty += qty;
    else addUnlisted(norm, ent.productCode, 'out', qty);
  }

  for (const ret of ledger.returns || []) {
    if (!isAfter(ret)) continue;
    const norm = normalizeCode(ret.productCode);
    if (!norm) continue;
    const qty = Number(ret.quantity) || 0;
    if (skuMap.has(norm)) skuMap.get(norm).returnQty += qty;
    else addUnlisted(norm, ret.productCode, 'gr', qty);
  }

  const rows = Array.from(skuMap.values()).map((r) => {
    r.systemClosing = r.openingQty + r.stockInQty - r.outgoingQty + r.returnQty;
    return r;
  });

  return { rows, unlisted: Array.from(unlistedMap.values()) };
}

export function computeLedgerSummary(ledger) {
  const entries = ledger.entries || [];
  const totalOutgoingQty = entries.reduce((s, e) => s + (Number(e.quantity) || 0), 0);
  return {
    totalOutgoingEntries: entries.length,
    totalOutgoingQty,
    totalStockInEntries: (ledger.stockIn || []).length,
    totalGoodsReturns: (ledger.returns || []).length,
    totalMasterSkus: (ledger.stockMaster || []).length,
    totalParties: (ledger.partyMaster || []).length,
    totalBooks: (ledger.books || []).length,
    totalMistakesLogged: (ledger.mistakes || []).length,
  };
}
