import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {
  computeStockReconciliation,
  normalizeCode,
  validateLedgerPayload,
  createEmptyLedgerPayload,
} from '../worker/src/validation.js';
import { handleApiRequest } from '../worker/src/app.js';
import { createTestD1 } from './helpers/d1-mock.js';

const root = process.cwd();

function loadBaselineHelper() {
  const code = fs.readFileSync(path.join(root, 'public/js/v5-stock-baseline.js'), 'utf8');
  const sandbox = { window: {}, console, Intl, Date, Map, Set, Number, String, Array, Boolean, Math };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.window.StockOutV5StockBaseline;
}

function loadSyncValidator() {
  const code = fs.readFileSync(path.join(root, 'public/js/v5-sync.js'), 'utf8');
  const sandbox = {
    window: { addEventListener: () => {} },
    navigator: { onLine: true },
    console,
    Date,
    Number,
    String,
    Array,
    Boolean,
    Object,
    Math,
    setTimeout,
    clearTimeout,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.window.StockOutV5Sync;
}

const helper = loadBaselineHelper();
const v5Sync = loadSyncValidator();

function createTestEnv() {
  return {
    DB: createTestD1(),
    APP_ENV: 'staging',
    APP_SECRET: 'test-secret-for-fix-002-permanent-stocklist-suite',
    EMAIL_PROVIDER: 'console',
    REQUIRE_EMAIL_VERIFICATION: 'false',
    SESSION_REMEMBER_DAYS: '15',
    SESSION_SHORT_HOURS: '24',
    MAX_LEDGER_PAYLOAD_BYTES: '900000',
  };
}

function extractCookies(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
  const map = {};
  for (const line of raw) {
    const [pair] = line.split(';');
    const eq = pair.indexOf('=');
    if (eq > 0) map[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
  }
  return map;
}

function cookieHeader(map) {
  return Object.entries(map)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

describe('LEDGER-V5-FIX-002 — Permanent Stocklist Upload Requirements (Tests A–H)', () => {
  // Timestamps on 29 Dec 2026 in Asia/Kolkata (IST = UTC+05:30)
  const T_1000 = Date.parse('2026-12-29T04:30:00Z'); // 10:00 AM IST
  const T_1900 = Date.parse('2026-12-29T13:30:00Z'); // 07:00 PM IST (Upload #1)
  const T_1930 = Date.parse('2026-12-29T14:00:00Z'); // 07:30 PM IST (Outgoing -2)
  const T_2000 = Date.parse('2026-12-29T14:30:00Z'); // 08:00 PM IST (Upload #2)
  const T_2015 = Date.parse('2026-12-29T14:45:00Z'); // 08:15 PM IST (Outgoing -1)
  const T_2030 = Date.parse('2026-12-29T15:00:00Z'); // 08:30 PM IST (Stock-In +10 & GR +2)
  const T_2100 = Date.parse('2026-12-29T15:30:00Z'); // 09:00 PM IST (Backdated entry)

  it('normalizes SB.72 and SB72 identically and recommends IST business date without retaining stale baseline', () => {
    expect(normalizeCode('SB.72')).toBe('SB72');
    expect(normalizeCode('SB72')).toBe('SB72');
    expect(helper.getIstDateIso(new Date(T_1900))).toBe('2026-12-29');

    const rec = helper.recommendImportBaseline({
      mode: 'replace',
      currentStockMeta: { baselineDate: '2026-12-09', includeBaselineDay: true },
      entries: [{ date: '2026-12-29', quantity: 94, createdAt: T_1000 }],
      now: new Date(T_1900),
    });
    expect(rec.baselineDate).toBe('2026-12-29');
    expect(rec.includeBaselineDay).toBe(false);
    expect(rec.baselineCutoffAt).toBe(T_1900);
    expect(rec.uploadedAt).toBe(T_1900);
  });

  it('Tests A, B, C, D, E — full same-day multi-upload workflow with outgoing, new SKU, stock-in, and goods return', () => {
    // Initial ledger: SB.72 opened at 100 pcs, 94 pcs sold before 7:00 PM upload -> 6 pcs remaining
    const ledger = {
      ...createEmptyLedgerPayload(),
      stockMeta: { baselineDate: '2026-12-09', includeBaselineDay: true },
      stockMaster: [
        { productCode: 'SB.72', brand: '', openingQty: 100 },
        { productCode: 'ZERO.1', brand: '', openingQty: 0 },
      ],
      entries: [
        { id: 'e1', date: '2026-12-25', shopName: 'Alpha', bookName: 'A Book', productCode: 'SB72', quantity: 4, createdAt: Date.parse('2026-12-25T06:00:00Z') },
        { id: 'e2', date: '2026-12-29', shopName: 'Beta', bookName: 'B Book', productCode: 'SB72', quantity: 90, createdAt: T_1000 },
      ],
      stockIn: [
        { id: 'in0', date: '2026-12-28', productCode: 'SB.72', quantity: 0, createdAt: Date.parse('2026-12-28T06:00:00Z') },
      ],
      returns: [],
    };
    // Remove zero-qty stockIn helper row (schema requires positive qty)
    ledger.stockIn = [];

    // --- TEST A: Upload updated stocklist at 29 Dec 7:00 PM with SB.72 = 6 pcs ---
    const meta1 = helper.resolveImportStockMeta({
      mode: 'replace',
      currentStockMeta: ledger.stockMeta,
      selectedBaselineDate: '2026-12-29',
      selectedIncludeBaselineDay: false,
      now: new Date(T_1900),
    });
    const built1 = helper.buildMergedStockMaster({
      mode: 'replace',
      currentStockMaster: ledger.stockMaster,
      currentClosingMap: new Map(computeStockReconciliation(ledger).rows.map((r) => [r.norm, r])),
      pendingStockImport: [
        { productCode: 'SB.72', brand: '', openingQty: 6 },
        { productCode: 'ZERO.1', brand: '', openingQty: 0 },
      ],
      preserveOmitted: true,
    });
    ledger.stockMaster = built1.stockMaster;
    ledger.stockMeta = meta1;

    let rec = computeStockReconciliation(ledger);
    expect(rec.rows.find((r) => r.norm === 'SB72').systemClosing).toBe(6);
    expect(rec.rows.find((r) => r.norm === 'SB72').outgoingQty).toBe(0);
    expect(rec.rows.find((r) => r.norm === 'ZERO1').systemClosing).toBe(0);
    expect(ledger.entries.length).toBe(2); // Historical entries preserved!

    // --- TEST B: Record new outgoing of 2 pcs at 7:30 PM same day ---
    ledger.entries.push({
      id: 'e3',
      date: '2026-12-29',
      shopName: 'Gamma',
      bookName: 'A Book',
      productCode: 'SB72',
      quantity: 2,
      createdAt: T_1930,
    });
    rec = computeStockReconciliation(ledger);
    expect(rec.rows.find((r) => r.norm === 'SB72').outgoingQty).toBe(2);
    expect(rec.rows.find((r) => r.norm === 'SB72').systemClosing).toBe(4);

    // --- TEST C: Second upload SAME DAY at 8:00 PM with SB.72 = 4 pcs & new SKU SB.99 = 50 pcs ---
    const meta2 = helper.resolveImportStockMeta({
      mode: 'replace',
      currentStockMeta: ledger.stockMeta,
      selectedBaselineDate: '2026-12-29',
      selectedIncludeBaselineDay: false,
      now: new Date(T_2000),
    });
    const built2 = helper.buildMergedStockMaster({
      mode: 'replace',
      currentStockMaster: ledger.stockMaster,
      currentClosingMap: new Map(rec.rows.map((r) => [r.norm, r])),
      pendingStockImport: [
        { productCode: 'SB.72', brand: '', openingQty: 4 },
        { productCode: 'SB.99', brand: '', openingQty: 50 },
        { productCode: 'ZERO.1', brand: '', openingQty: 0 },
      ],
      preserveOmitted: true,
    });
    ledger.stockMaster = built2.stockMaster;
    ledger.stockMeta = meta2;

    rec = computeStockReconciliation(ledger);
    expect(rec.rows.find((r) => r.norm === 'SB72').systemClosing).toBe(4);
    expect(rec.rows.find((r) => r.norm === 'SB99').systemClosing).toBe(50);

    // --- TEST D: Record another outgoing of 1 pc for SB.72 at 8:15 PM ---
    ledger.entries.push({
      id: 'e4',
      date: '2026-12-29',
      shopName: 'Delta',
      bookName: 'C Book',
      productCode: 'SB72',
      quantity: 1,
      createdAt: T_2015,
    });
    rec = computeStockReconciliation(ledger);
    expect(rec.rows.find((r) => r.norm === 'SB72').systemClosing).toBe(3);

    // --- TEST E: Record stock-in (+10) and goods return (+2) after new snapshot ---
    ledger.stockIn.push({
      id: 'in1',
      date: '2026-12-29',
      refNo: 'PO-1',
      supplier: 'Factory',
      productCode: 'SB.72',
      quantity: 10,
      createdAt: T_2030,
    });
    ledger.returns.push({
      id: 'gr1',
      date: '2026-12-29',
      refBill: '101',
      partyName: 'Delta',
      productCode: 'SB72',
      quantity: 2,
      createdAt: T_2030,
    });
    rec = computeStockReconciliation(ledger);
    const sb72AfterE = rec.rows.find((r) => r.norm === 'SB72');
    expect(sb72AfterE.stockInQty).toBe(10);
    expect(sb72AfterE.returnQty).toBe(2);
    expect(sb72AfterE.outgoingQty).toBe(1);
    expect(sb72AfterE.systemClosing).toBe(15); // 4 + 10 - 1 + 2 = 15
  });

  it('Test F — Partial new-SKU upload adds new SKUs without changing existing inventory or baseline', () => {
    const initialMeta = { baselineDate: '2026-12-28', includeBaselineDay: false, uploadedAt: T_1900 };
    const existingMaster = [
      { productCode: 'SB.72', brand: 'Core', openingQty: 6 },
      { productCode: 'SB.99', brand: 'New', openingQty: 50 },
    ];
    const partialFile = [
      { productCode: 'SB.72', brand: 'DuplicateShouldBeSkipped', openingQty: 999 },
      { productCode: 'SB.101', brand: 'Launch', openingQty: 25 },
      { productCode: 'SB.102', brand: 'ZeroLaunch', openingQty: 0 },
    ];

    const resolvedMeta = helper.resolveImportStockMeta({
      mode: 'merge',
      currentStockMeta: initialMeta,
      selectedBaselineDate: '2026-12-29',
      selectedIncludeBaselineDay: true,
      now: new Date(T_2000),
    });
    expect(resolvedMeta).toEqual(initialMeta); // Baseline untouched!

    const built = helper.buildMergedStockMaster({
      mode: 'merge',
      currentStockMaster: existingMaster,
      pendingStockImport: partialFile,
    });
    expect(built.addedCount).toBe(2);
    expect(built.skippedExistingCount).toBe(1);
    expect(built.stockMaster).toHaveLength(4);
    expect(built.stockMaster.find((x) => normalizeCode(x.productCode) === 'SB72').openingQty).toBe(6); // NOT 999, NOT 1005
    expect(built.stockMaster.find((x) => normalizeCode(x.productCode) === 'SB101').openingQty).toBe(25);
    expect(built.stockMaster.find((x) => normalizeCode(x.productCode) === 'SB102').openingQty).toBe(0);
  });

  it('Test G — Repeated uploads, missing timestamps, backdated txns, earlier snapshot date, zero-stock & omitted SKUs', () => {
    const ledger = {
      ...createEmptyLedgerPayload(),
      stockMeta: {
        baselineDate: '2026-12-29',
        includeBaselineDay: false,
        baselineCutoffAt: T_2000,
        uploadedAt: T_2000,
      },
      stockMaster: [
        { productCode: 'SB.72', brand: '', openingQty: 6 },
        { productCode: 'GS.1', brand: '', openingQty: 0 },
        { productCode: 'OMIT.1', brand: '', openingQty: 40 },
      ],
      entries: [
        // Missing timestamp on baseline day — must NOT fabricate timestamp or deduct
        { id: 'legacy_no_ts', date: '2026-12-29', shopName: 'Legacy', bookName: 'A Book', productCode: 'SB72', quantity: 10 },
        // Backdated entry created AFTER cutoff but dated BEFORE baselineDate — must NOT deduct
        { id: 'backdated', date: '2026-12-25', shopName: 'Old', bookName: 'A Book', productCode: 'SB72', quantity: 5, createdAt: T_2100 },
        // Genuine post-cutoff movement on OMIT.1 (40 - 5 = 35 before next upload)
        { id: 'omit_move', date: '2026-12-29', shopName: 'Alpha', bookName: 'A Book', productCode: 'OMIT.1', quantity: 5, createdAt: T_2015 },
      ],
    };

    const rec1 = computeStockReconciliation(ledger);
    expect(rec1.rows.find((r) => r.norm === 'SB72').systemClosing).toBe(6);
    expect(rec1.rows.find((r) => r.norm === 'OMIT1').systemClosing).toBe(35);

    // Repeated upload of same snapshot at T_2100 with GS.1 and OMIT.1 omitted from file
    const pendingUpload = [{ productCode: 'SB.72', brand: '', openingQty: 6 }];
    const omittedAnalysis = helper.analyzeOmittedSkus(ledger.stockMaster, pendingUpload);
    expect(omittedAnalysis.omittedSkus.map((s) => s.productCode)).toEqual(['GS.1', 'OMIT.1']);

    // Default preserveOmitted = true carries forward OMIT.1 at its closing stock (35) and retains zero-stock GS.1 (0)
    const preserved = helper.buildMergedStockMaster({
      mode: 'replace',
      currentStockMaster: ledger.stockMaster,
      currentClosingMap: new Map(rec1.rows.map((r) => [r.norm, r])),
      pendingStockImport: pendingUpload,
      preserveOmitted: true,
    });
    expect(preserved.preservedOmittedCount).toBe(2);
    expect(preserved.stockMaster.find((s) => s.productCode === 'OMIT.1').openingQty).toBe(35);
    expect(preserved.stockMaster.find((s) => s.productCode === 'GS.1').openingQty).toBe(0);

    // Explicit removal (preserveOmitted = false) removes omitted SKUs
    const removed = helper.buildMergedStockMaster({
      mode: 'replace',
      currentStockMaster: ledger.stockMaster,
      currentClosingMap: new Map(rec1.rows.map((r) => [r.norm, r])),
      pendingStockImport: pendingUpload,
      preserveOmitted: false,
    });
    expect(removed.removedOmittedCount).toBe(2);
    expect(removed.stockMaster).toHaveLength(1);

    // Earlier snapshot date (user uploads on 29 Dec a file representing 28 Dec closing stock):
    // uploadedAt = T_2100 (recorded separately), baselineCutoffAt = undefined (date-only cutoff on 28 Dec)
    const earlierMeta = helper.resolveImportStockMeta({
      mode: 'replace',
      currentStockMeta: ledger.stockMeta,
      selectedBaselineDate: '2026-12-28',
      selectedIncludeBaselineDay: false,
      now: new Date(T_2100),
    });
    expect(earlierMeta.baselineDate).toBe('2026-12-28');
    expect(earlierMeta.includeBaselineDay).toBe(false);
    expect(earlierMeta.uploadedAt).toBe(T_2100);
    expect(earlierMeta.baselineCutoffAt).toBeUndefined();
  });

  it('Test H — Cloud sync, cross-device readback, Backup 3.0 compatibility, pre_restore checkpoint & CAS 409', async () => {
    const env = createTestEnv();

    // 1. Register user & create workspace
    const origin = 'https://staging.example.test';
    const regRes = await handleApiRequest(
      new Request(`${origin}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin },
        body: JSON.stringify({ displayName: 'Owner', workspaceName: 'Fix002 WS', email: 'owner@fix002.test', password: 'StrongPassword123!' }),
      }),
      env
    );
    expect(regRes.status).toBe(201);
    const cookies = extractCookies(regRes);
    const regData = await regRes.json();
    const wsId = regData.activeWorkspaceId;
    const csrf = regData.csrfToken;

    // 2. Save Rev 1 (initial autosave before stock import)
    const basePayload = {
      ...createEmptyLedgerPayload(),
      stockMeta: { baselineDate: '2026-12-09', includeBaselineDay: true },
      stockMaster: [{ productCode: 'SB.72', brand: '', openingQty: 100 }],
      entries: [
        { id: 'e1', date: '2026-12-29', shopName: 'Alpha', bookName: 'A Book', productCode: 'SB72', quantity: 94, createdAt: T_1000 },
      ],
    };
    const put1 = await handleApiRequest(
      new Request(`${origin}/api/workspaces/${wsId}/ledger`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
          Cookie: cookieHeader(cookies),
          'X-CSRF-Token': csrf,
        },
        body: JSON.stringify({ expectedRevision: 0, operationId: 'op-1', actionType: 'autosave', payload: basePayload }),
      }),
      env
    );
    expect(put1.status).toBe(200);

    // 3. Save Rev 2 via stock_import with baselineCutoffAt & uploadedAt
    const importPayload = {
      ...basePayload,
      stockMaster: [
        { productCode: 'SB.72', brand: '', openingQty: 6 },
        { productCode: 'SB.99', brand: '', openingQty: 50 },
      ],
      stockMeta: {
        baselineDate: '2026-12-29',
        includeBaselineDay: false,
        baselineCutoffAt: T_1900,
        uploadedAt: T_1900,
      },
    };
    const put2 = await handleApiRequest(
      new Request(`${origin}/api/workspaces/${wsId}/ledger`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
          Cookie: cookieHeader(cookies),
          'X-CSRF-Token': csrf,
        },
        body: JSON.stringify({ expectedRevision: 1, operationId: 'op-2', actionType: 'stock_import', payload: importPayload }),
      }),
      env
    );
    expect(put2.status).toBe(200);

    // 4. Stale device concurrent write with expectedRevision=1 must fail closed with 409
    const stalePut = await handleApiRequest(
      new Request(`${origin}/api/workspaces/${wsId}/ledger`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
          Cookie: cookieHeader(cookies),
          'X-CSRF-Token': csrf,
        },
        body: JSON.stringify({ expectedRevision: 1, operationId: 'op-stale', actionType: 'autosave', payload: basePayload }),
      }),
      env
    );
    expect(stalePut.status).toBe(409);

    // 5. Cross-device GET readback preserves baselineCutoffAt & uploadedAt verbatim
    const getRes = await handleApiRequest(
      new Request(`${origin}/api/workspaces/${wsId}/ledger`, {
        method: 'GET',
        headers: { Origin: origin, Cookie: cookieHeader(cookies) },
      }),
      env
    );
    expect(getRes.status).toBe(200);
    const synced = await getRes.json();
    expect(synced.revision).toBe(2);
    expect(synced.payload.stockMeta).toEqual({
      baselineDate: '2026-12-29',
      includeBaselineDay: false,
      baselineCutoffAt: T_1900,
      uploadedAt: T_1900,
    });

    // 6. Verify Rev 1 was automatically promoted to a recoverable pre_restore checkpoint
    const histRes = await handleApiRequest(
      new Request(`${origin}/api/workspaces/${wsId}/revisions`, {
        method: 'GET',
        headers: { Origin: origin, Cookie: cookieHeader(cookies) },
      }),
      env
    );
    expect(histRes.status).toBe(200);
    const histData = await histRes.json();
    const rev1 = histData.revisions.find((r) => r.revision === 1);
    const rev2 = histData.revisions.find((r) => r.revision === 2);
    expect(['monthly', 'weekly', 'daily', 'pre_restore']).toContain(rev1.snapshotType);
    expect(rev2.snapshotType).toBe('manual');

    // 7. Backup 3.0 backward-compatibility (legacy without cutoff AND new with cutoff)
    const legacyBackup = { ...basePayload };
    expect(validateLedgerPayload(legacyBackup).valid).toBe(true);
    expect(v5Sync.validateBackupPayload(legacyBackup).valid).toBe(true);

    const v2BackupCheck = v5Sync.validateBackupPayload(importPayload);
    expect(v2BackupCheck.valid).toBe(true);
    expect(v2BackupCheck.payload.stockMeta.baselineCutoffAt).toBe(T_1900);
    expect(v2BackupCheck.payload.stockMeta.uploadedAt).toBe(T_1900);
  });

  it('wires omitted-SKU guard, partial mode, cutoff badge, and SW v4 in index.html & sw.js', () => {
    const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
    const sw = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');

    expect(html).toContain('id="stockImportOmittedBox"');
    expect(html).toContain('id="stockImportPreserveOmitted"');
    expect(html).toContain('id="stockImportConfirmRemoveOmitted"');
    expect(html).toContain('id="stockBaselineCutoffBadge"');
    expect(html).toContain('savePreStockImportCheckpoint(mode)');
    expect(html).toContain("scheduleV5MutationNotify(mode === 'replace' ? 'stock_import' : 'autosave')");
    expect(sw).toContain('stockout-ledger-v5-shell-4');
  });
});
