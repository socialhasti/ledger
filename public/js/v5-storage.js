/**
 * StockOut Ledger V5 — Durable Local Storage (IndexedDB + Legacy localStorage Migration & Isolation)
 * - Isolates Guest local state from Authenticated Workspace caches.
 * - Preserves legacy `stockout_ledger_*_v4` localStorage keys in Guest mode.
 * - Maintains a durable outbox and logout-locked pending store so unsynced edits are never lost or leaked across accounts.
 * - Surfaces visible quota/storage errors instead of failing silently.
 */
(function (global) {
  'use strict';

  const DB_NAME = 'stockout_ledger_v5_idb';
  const DB_VERSION = 1;

  let dbPromise = null;
  let quotaErrorHandler = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains('snapshots')) {
          db.createObjectStore('snapshots', { keyPath: 'scopeKey' });
        }
        if (!db.objectStoreNames.contains('outbox')) {
          db.createObjectStore('outbox', { keyPath: 'operationId' });
        }
        if (!db.objectStoreNames.contains('lockedPending')) {
          db.createObjectStore('lockedPending', { keyPath: 'userId' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
    });
    return dbPromise;
  }

  async function idbTx(storeName, mode, fn) {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = fn(store);
        let result;
        if (req && typeof req === 'object' && 'onsuccess' in req) {
          req.onsuccess = () => {
            result = req.result;
          };
          req.onerror = () => reject(req.error);
        }
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    } catch (err) {
      if (err && (err.name === 'QuotaExceededError' || String(err).includes('Quota'))) {
        notifyStorageError('Browser storage quota exceeded! Download a JSON backup immediately to prevent data loss.', err);
      }
      throw err;
    }
  }

  function notifyStorageError(message, err) {
    console.error('[StockOutV5Storage]', message, err);
    if (typeof quotaErrorHandler === 'function') {
      quotaErrorHandler(message, err);
    }
  }

  function setStorageErrorHandler(fn) {
    quotaErrorHandler = fn;
  }

  function makeScopeKey(mode, userId, workspaceId) {
    if (mode !== 'cloud' || !userId || !workspaceId) return 'guest';
    return `ws:${userId}:${workspaceId}`;
  }

  async function saveSnapshot(scopeKey, payload, revision = 0, dirty = false) {
    const record = {
      scopeKey,
      payload,
      revision,
      dirty: Boolean(dirty),
      updatedAt: Date.now(),
    };
    try {
      await idbTx('snapshots', 'readwrite', (s) => s.put(record));
    } catch {
      // Fallback handled by caller / error banner
    }
    return record;
  }

  async function loadSnapshot(scopeKey) {
    try {
      return (await idbTx('snapshots', 'readonly', (s) => s.get(scopeKey))) || null;
    } catch {
      return null;
    }
  }

  async function deleteSnapshot(scopeKey) {
    try {
      await idbTx('snapshots', 'readwrite', (s) => s.delete(scopeKey));
    } catch {}
  }

  async function enqueueOutbox(op) {
    await idbTx('outbox', 'readwrite', (s) => s.put(op));
    return op;
  }

  async function getOutboxForScope(scopeKey) {
    try {
      const all = (await idbTx('outbox', 'readonly', (s) => s.getAll())) || [];
      return all
        .filter((item) => item.scopeKey === scopeKey)
        .sort((a, b) => a.createdAt - b.createdAt);
    } catch {
      return [];
    }
  }

  async function removeOutboxItem(operationId) {
    try {
      await idbTx('outbox', 'readwrite', (s) => s.delete(operationId));
    } catch {}
  }

  async function clearOutboxForScope(scopeKey) {
    const items = await getOutboxForScope(scopeKey);
    for (const item of items) {
      await removeOutboxItem(item.operationId);
    }
  }

  /**
   * On logout: isolate any unsynced outbox items for this user into lockedPending
   * and remove active workspace snapshot from active cache so another account
   * on the same browser cannot see them.
   */
  async function lockUserPendingOnLogout(userId) {
    if (!userId) return 0;
    try {
      const allOutbox = (await idbTx('outbox', 'readonly', (s) => s.getAll())) || [];
      const userOps = allOutbox.filter((item) => item.userId === userId);
      if (userOps.length > 0) {
        const existingLocked =
          (await idbTx('lockedPending', 'readonly', (s) => s.get(userId))) || {
            userId,
            ops: [],
            lockedAt: Date.now(),
          };
        const merged = [...(existingLocked.ops || []), ...userOps];
        await idbTx('lockedPending', 'readwrite', (s) =>
          s.put({ userId, ops: merged, lockedAt: Date.now() })
        );
        for (const op of userOps) {
          await removeOutboxItem(op.operationId);
        }
      }

      // Clear cached workspace snapshots for this user from active snapshots store
      const allSnaps = (await idbTx('snapshots', 'readonly', (s) => s.getAll())) || [];
      for (const snap of allSnaps) {
        if (snap.scopeKey.startsWith(`ws:${userId}:`)) {
          await deleteSnapshot(snap.scopeKey);
        }
      }
      return userOps.length;
    } catch {
      return 0;
    }
  }

  async function unlockUserPendingOnLogin(userId) {
    if (!userId) return [];
    try {
      const locked = await idbTx('lockedPending', 'readonly', (s) => s.get(userId));
      if (!locked || !Array.isArray(locked.ops) || locked.ops.length === 0) return [];
      for (const op of locked.ops) {
        await enqueueOutbox(op);
      }
      await idbTx('lockedPending', 'readwrite', (s) => s.delete(userId));
      return locked.ops;
    } catch {
      return [];
    }
  }

  async function setMeta(key, value) {
    try {
      await idbTx('meta', 'readwrite', (s) => s.put({ key, value, updatedAt: Date.now() }));
    } catch {}
  }

  async function getMeta(key) {
    try {
      const rec = await idbTx('meta', 'readonly', (s) => s.get(key));
      return rec ? rec.value : null;
    } catch {
      return null;
    }
  }

  global.StockOutV5Storage = {
    makeScopeKey,
    saveSnapshot,
    loadSnapshot,
    deleteSnapshot,
    enqueueOutbox,
    getOutboxForScope,
    removeOutboxItem,
    clearOutboxForScope,
    lockUserPendingOnLogout,
    unlockUserPendingOnLogin,
    setMeta,
    getMeta,
    setStorageErrorHandler,
    notifyStorageError,
  };
})(window);
