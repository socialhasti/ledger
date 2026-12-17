// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const storageCode = fs.readFileSync(path.join(root, 'public/js/v5-storage.js'), 'utf8');
const syncCode = fs.readFileSync(path.join(root, 'public/js/v5-sync.js'), 'utf8');
const syntheticFixture = JSON.parse(
  fs.readFileSync(path.join(root, 'tests/fixtures/synthetic_backup_v3.json'), 'utf8')
);

// Minimal in-memory IndexedDB shim for happy-dom unit testing
function installMockIndexedDb() {
  const stores = {
    snapshots: new Map(),
    outbox: new Map(),
    lockedPending: new Map(),
    meta: new Map(),
  };
  const keyPathOf = {
    snapshots: 'scopeKey',
    outbox: 'operationId',
    lockedPending: 'userId',
    meta: 'key',
  };

  window.indexedDB = {
    open() {
      const req = { result: null, onupgradeneeded: null, onsuccess: null, onerror: null };
      const db = {
        objectStoreNames: { contains: (n) => n in stores },
        createObjectStore: () => ({}),
        transaction(storeName) {
          const tx = { oncomplete: null, onerror: null, onabort: null };
          tx.objectStore = () => ({
            put(val) {
              const r = { onsuccess: null, onerror: null, result: val };
              stores[storeName].set(val[keyPathOf[storeName]], structuredClone(val));
              queueMicrotask(() => {
                r.onsuccess?.();
                tx.oncomplete?.();
              });
              return r;
            },
            get(key) {
              const r = { onsuccess: null, onerror: null, result: stores[storeName].get(key) };
              queueMicrotask(() => {
                r.onsuccess?.();
                tx.oncomplete?.();
              });
              return r;
            },
            getAll() {
              const r = { onsuccess: null, onerror: null, result: Array.from(stores[storeName].values()) };
              queueMicrotask(() => {
                r.onsuccess?.();
                tx.oncomplete?.();
              });
              return r;
            },
            delete(key) {
              const r = { onsuccess: null, onerror: null, result: undefined };
              stores[storeName].delete(key);
              queueMicrotask(() => {
                r.onsuccess?.();
                tx.oncomplete?.();
              });
              return r;
            },
          });
          return tx;
        },
      };
      req.result = db;
      queueMicrotask(() => req.onsuccess?.({ target: req }));
      return req;
    },
  };
  return stores;
}

describe('V5 Frontend — Guest Mode, Quota Errors, Logout Isolation & Offline Outbox', () => {
  let stores;

  beforeEach(() => {
    delete window.StockOutV5Storage;
    delete window.StockOutV5Sync;
    stores = installMockIndexedDb();
    window.eval(storageCode);
    window.eval(syncCode);
  });

  it('validates format 3.0 backups and rejects partial/malformed files without mutation', () => {
    const valid = window.StockOutV5Sync.validateBackupPayload(syntheticFixture);
    expect(valid.valid).toBe(true);
    expect(valid.summary.entries).toBe(4);
    expect(valid.summary.totalOutgoingQty).toBe(52);

    const malformed = window.StockOutV5Sync.validateBackupPayload({ entries: [{ date: 'bad-date' }] });
    expect(malformed.valid).toBe(false);
    expect(malformed.errors.length).toBeGreaterThan(0);
  });

  it('surfaces visible storage error callback when quota failure occurs', () => {
    const onError = vi.fn();
    window.StockOutV5Storage.setStorageErrorHandler(onError);
    window.StockOutV5Storage.notifyStorageError('QuotaExceededError test', new Error('QuotaExceededError'));
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toContain('QuotaExceededError');
  });

  it('isolates pending edits on logout into lockedPending and unlocks them only for the same user on re-login', async () => {
    const userA = 'usr_alpha';
    const scopeA = window.StockOutV5Storage.makeScopeKey('cloud', userA, 'ws_alpha');

    await window.StockOutV5Storage.saveSnapshot(scopeA, syntheticFixture, 1, true);
    await window.StockOutV5Storage.enqueueOutbox({
      operationId: 'op_unsynced_1',
      scopeKey: scopeA,
      userId: userA,
      workspaceId: 'ws_alpha',
      expectedRevision: 1,
      payload: syntheticFixture,
      actionType: 'autosave',
      createdAt: Date.now(),
    });

    // Logout locks pending ops and wipes active snapshot cache for userA
    const lockedCount = await window.StockOutV5Storage.lockUserPendingOnLogout(userA);
    expect(lockedCount).toBe(1);
    expect(await window.StockOutV5Storage.loadSnapshot(scopeA)).toBeNull();
    expect((await window.StockOutV5Storage.getOutboxForScope(scopeA)).length).toBe(0);

    // Another user (userB) signing in gets 0 unlocked ops from userA
    const userBOps = await window.StockOutV5Storage.unlockUserPendingOnLogin('usr_beta');
    expect(userBOps.length).toBe(0);

    // Original userA signing back in unlocks their pending edit safely
    const userAOps = await window.StockOutV5Storage.unlockUserPendingOnLogin(userA);
    expect(userAOps.length).toBe(1);
    expect(userAOps[0].operationId).toBe('op_unsynced_1');
  });

  it('keeps Guest mode 100% local without network calls on mutations', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ authenticated: false, mode: 'guest' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    let currentPayload = structuredClone(syntheticFixture);
    await window.StockOutV5Sync.init({
      getPayload: () => currentPayload,
      applyPayload: (p) => {
        if (p) currentPayload = p;
      },
      showToast: () => {},
    });

    fetchSpy.mockClear();
    await window.StockOutV5Sync.onLocalMutation(currentPayload, 'autosave');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(window.StockOutV5Sync.getState().mode).toBe('guest');
    expect(stores.snapshots.get('guest')?.payload.entries.length).toBe(4);
    fetchSpy.mockRestore();
  });
});
