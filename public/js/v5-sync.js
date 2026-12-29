/**
 * StockOut Ledger V5 — Cloud Sync Engine, Auth Client, Conflict Protection & Safe Restore
 * - Works seamlessly in Guest Local-Only mode without requiring login.
 * - Persists every committed mutation locally BEFORE debounced cloud sync (1.5s debounce, 5s max wait).
 * - Atomic revision CAS, idempotent operationId retries, exponential backoff, online/focus/periodic triggers.
 * - Never silently merges or overwrites on 409 conflict; preserves both local and server versions.
 */
(function (global) {
  'use strict';

  const DEBOUNCE_MS = 1500;
  const MAX_WAIT_MS = 5000;
  const PERIODIC_CHECK_MS = 60000;

  const syncState = {
    mode: 'guest', // 'guest' | 'cloud'
    user: null,
    csrfToken: null,
    expiresAt: null,
    workspaces: [],
    activeWorkspaceId: null,
    activeRole: 'guest',
    serverRevision: 0,
    status: 'local', // 'local' | 'synced' | 'syncing' | 'pending' | 'offline' | 'auth_required' | 'conflict' | 'error'
    statusDetail: 'Guest Mode (Local Only)',
    conflictData: null, // { localPayload, serverPayload, serverRevision, expectedRevision }
    debounceTimer: null,
    firstPendingAt: null,
    retryTimer: null,
    retryAttempt: 0,
    periodicTimer: null,
    syncInFlight: false,
    listeners: new Set(),
  };

  let appBridge = null; // { getPayload, applyPayload, showToast, exportJsonPayload }

  function emit() {
    syncState.listeners.forEach((fn) => {
      try {
        fn({ ...syncState });
      } catch {}
    });
  }

  function subscribe(fn) {
    syncState.listeners.add(fn);
    fn({ ...syncState });
    return () => syncState.listeners.delete(fn);
  }

  function setStatus(status, detail) {
    syncState.status = status;
    syncState.statusDetail = detail;
    emit();
  }

  function genOperationId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return `op_${crypto.randomUUID()}`;
    }
    return `op_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  async function apiFetch(path, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = {
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    };
    if (syncState.csrfToken && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      headers['X-CSRF-Token'] = syncState.csrfToken;
    }

    const resp = await fetch(path, {
      method,
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    let data = {};
    try {
      data = await resp.json();
    } catch {}

    return { ok: resp.ok, status: resp.status, data };
  }

  /**
   * Client-side full schema validation matching Worker validation.js
   * Rejects malformed/partial JSON backups BEFORE any mutation.
   */
  function validateBackupPayload(raw) {
    const errors = [];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { valid: false, errors: ['Backup file must be a valid JSON object.'] };
    }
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
    for (const k of requiredArrays) {
      if (!Array.isArray(raw[k])) errors.push(`Missing or invalid "${k}" array.`);
    }
    if (!raw.physicalCounts || typeof raw.physicalCounts !== 'object' || Array.isArray(raw.physicalCounts)) {
      errors.push('Missing or invalid "physicalCounts" object.');
    }
    if (!raw.stockMeta || typeof raw.stockMeta !== 'object' || Array.isArray(raw.stockMeta)) {
      errors.push('Missing or invalid "stockMeta" object.');
    }
    if (errors.length > 0) return { valid: false, errors };

    const isoRe = /^\d{4}-\d{2}-\d{2}$/;
    for (let i = 0; i < raw.entries.length; i++) {
      const e = raw.entries[i];
      if (!e || typeof e !== 'object' || !isoRe.test(String(e.date || '')) || !String(e.shopName || '').trim() || !String(e.productCode || '').trim()) {
        errors.push(`Invalid outgoing entry at index ${i}.`);
        break;
      }
      const q = Number(e.quantity);
      if (!Number.isInteger(q) || q <= 0) {
        errors.push(`Invalid outgoing quantity at index ${i}.`);
        break;
      }
    }
    for (let i = 0; i < raw.stockMaster.length; i++) {
      const s = raw.stockMaster[i];
      if (!s || typeof s !== 'object' || !String(s.productCode || '').trim() || !Number.isFinite(Number(s.openingQty))) {
        errors.push(`Invalid stockMaster item at index ${i}.`);
        break;
      }
    }
    if (errors.length > 0) return { valid: false, errors };

    const normalized = {
      entries: raw.entries,
      stockIn: raw.stockIn,
      returns: raw.returns,
      mistakes: raw.mistakes,
      mistakeTypes: raw.mistakeTypes.length ? raw.mistakeTypes : ['Wrong Challan Made', 'Incoming Not Updated on Time', 'No Stock', 'Complimentary Not Marked'],
      partyMaster: raw.partyMaster,
      books: raw.books.length ? raw.books : ['A Book', 'B Book', 'C Book', 'D Book', 'E Book'],
      stockMaster: raw.stockMaster,
      physicalCounts: raw.physicalCounts,
      stockMeta: {
        baselineDate: raw.stockMeta.baselineDate || '2026-12-09',
        includeBaselineDay: raw.stockMeta.includeBaselineDay !== undefined ? Boolean(raw.stockMeta.includeBaselineDay) : true,
        ...(typeof raw.stockMeta.baselineCutoffAt === 'number' && Number.isFinite(raw.stockMeta.baselineCutoffAt) && raw.stockMeta.baselineCutoffAt > 0
          ? { baselineCutoffAt: Math.trunc(raw.stockMeta.baselineCutoffAt) }
          : {}),
        ...(typeof raw.stockMeta.uploadedAt === 'number' && Number.isFinite(raw.stockMeta.uploadedAt) && raw.stockMeta.uploadedAt > 0
          ? { uploadedAt: Math.trunc(raw.stockMeta.uploadedAt) }
          : {}),
      },
    };
    const totalOutgoingQty = normalized.entries.reduce((s, e) => s + (Number(e.quantity) || 0), 0);
    return {
      valid: true,
      errors: [],
      payload: normalized,
      summary: {
        exportedReadable: raw.exportedReadable || raw.exportedAt || 'Unknown date',
        entries: normalized.entries.length,
        totalOutgoingQty,
        stockIn: normalized.stockIn.length,
        returns: normalized.returns.length,
        stockMaster: normalized.stockMaster.length,
        parties: normalized.partyMaster.length,
        books: normalized.books.length,
        mistakes: normalized.mistakes.length,
      },
    };
  }

  function hasNonEmptyData(payload) {
    if (!payload) return false;
    return (
      (payload.entries && payload.entries.length > 0) ||
      (payload.stockMaster && payload.stockMaster.length > 0) ||
      (payload.stockIn && payload.stockIn.length > 0) ||
      (payload.returns && payload.returns.length > 0) ||
      (payload.mistakes && payload.mistakes.length > 0) ||
      (payload.partyMaster && payload.partyMaster.length > 0)
    );
  }

  function getCurrentScopeKey() {
    return global.StockOutV5Storage.makeScopeKey(
      syncState.mode,
      syncState.user?.id,
      syncState.activeWorkspaceId
    );
  }

  async function init(bridge) {
    appBridge = bridge;

    // Persist guest snapshot into IndexedDB on startup if present
    const guestPayload = appBridge.getPayload();
    const existingGuestSnap = await global.StockOutV5Storage.loadSnapshot('guest');
    if (hasNonEmptyData(guestPayload)) {
      await global.StockOutV5Storage.saveSnapshot('guest', guestPayload, 0, false);
    } else if (existingGuestSnap && hasNonEmptyData(existingGuestSnap.payload)) {
      appBridge.applyPayload(existingGuestSnap.payload, { persistLocalStorage: true, silent: true });
    }

    // Online / focus triggers
    window.addEventListener('online', () => {
      if (syncState.mode === 'cloud') {
        flushOutbox();
      }
    });
    window.addEventListener('offline', () => {
      if (syncState.mode === 'cloud') {
        setStatus('offline', 'Offline — edits saved locally');
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && syncState.mode === 'cloud' && navigator.onLine) {
        flushOutbox();
      }
    });

    // Check existing session (if online)
    if (navigator.onLine) {
      await refreshSessionOnBoot();
    } else {
      setStatus('local', 'Guest Mode (Offline Local)');
    }

    // Periodic check only while active & visible
    if (syncState.periodicTimer) clearInterval(syncState.periodicTimer);
    syncState.periodicTimer = setInterval(() => {
      if (document.visibilityState === 'visible' && syncState.mode === 'cloud' && navigator.onLine && !syncState.conflictData) {
        flushOutbox();
      }
    }, PERIODIC_CHECK_MS);
  }

  async function refreshSessionOnBoot() {
    try {
      const res = await apiFetch('/api/auth/me');
      if (res.ok && res.data.authenticated) {
        await enterCloudMode(res.data, { isBoot: true });
      } else {
        syncState.mode = 'guest';
        setStatus('local', 'Guest Mode (Local Only)');
      }
    } catch {
      syncState.mode = 'guest';
      setStatus('local', 'Guest Mode (Offline Local)');
    }
  }

  async function enterCloudMode(authData, opts = {}) {
    // Save current guest state cleanly before switching to cloud workspace
    if (syncState.mode === 'guest' && appBridge) {
      const guestSnap = appBridge.getPayload();
      await global.StockOutV5Storage.saveSnapshot('guest', guestSnap, 0, false);
    }

    syncState.mode = 'cloud';
    syncState.user = authData.user;
    syncState.csrfToken = authData.csrfToken;
    syncState.expiresAt = authData.expiresAt;
    syncState.workspaces = authData.workspaces || [];

    const savedWsId = await global.StockOutV5Storage.getMeta(`lastWorkspace:${authData.user.id}`);
    const targetWs =
      syncState.workspaces.find((w) => w.id === (opts.workspaceId || authData.activeWorkspaceId || savedWsId)) ||
      syncState.workspaces[0];

    if (!targetWs) {
      setStatus('error', 'No workspace found');
      return { unlockedOps: 0 };
    }

    syncState.activeWorkspaceId = targetWs.id;
    syncState.activeRole = targetWs.role;
    await global.StockOutV5Storage.setMeta(`lastWorkspace:${authData.user.id}`, targetWs.id);

    // Restore any locked pending ops from a prior logout for this user
    const unlockedOps = await global.StockOutV5Storage.unlockUserPendingOnLogin(authData.user.id);

    await loadActiveWorkspaceFromCloud({ skipGuestPrompt: opts.isBoot });
    if (unlockedOps.length > 0) {
      appBridge?.showToast(`Restored ${unlockedOps.length} unsynced local edit(s) from before logout.`, 'info');
      await flushOutbox();
    }
    return { unlockedOps: unlockedOps.length };
  }

  async function loadActiveWorkspaceFromCloud() {
    const wsId = syncState.activeWorkspaceId;
    if (!wsId) return;
    const scopeKey = getCurrentScopeKey();
    setStatus('syncing', 'Loading workspace...');

    try {
      const res = await apiFetch(`/api/workspaces/${encodeURIComponent(wsId)}/ledger`);
      if (res.status === 401) {
        setStatus('auth_required', 'Session expired — sign in to sync');
        return;
      }
      if (!res.ok) {
        setStatus('error', res.data.error || 'Failed to load workspace');
        return;
      }

      syncState.serverRevision = res.data.revision;
      syncState.activeRole = res.data.role;
      syncState.conflictData = null;

      // Check if there are pending local outbox edits for this scope
      const pendingOps = await global.StockOutV5Storage.getOutboxForScope(scopeKey);
      if (pendingOps.length > 0) {
        const latestLocal = pendingOps[pendingOps.length - 1].payload;
        appBridge.applyPayload(latestLocal, { persistLocalStorage: false, silent: true });
        setStatus('pending', `Syncing ${pendingOps.length} local change(s)...`);
        await flushOutbox();
      } else {
        await global.StockOutV5Storage.saveSnapshot(scopeKey, res.data.payload, res.data.revision, false);
        appBridge.applyPayload(res.data.payload, { persistLocalStorage: false, silent: true });
        setStatus('synced', `Synced • Rev ${res.data.revision}`);
      }
    } catch {
      const cached = await global.StockOutV5Storage.loadSnapshot(scopeKey);
      if (cached && cached.payload) {
        syncState.serverRevision = cached.revision || 0;
        appBridge.applyPayload(cached.payload, { persistLocalStorage: false, silent: true });
        setStatus('offline', 'Offline — showing cached workspace');
      } else {
        setStatus('offline', 'Offline — unable to reach cloud');
      }
    }
  }

  async function onLocalMutation(payload, actionType = 'autosave') {
    const scopeKey = getCurrentScopeKey();

    if (syncState.mode === 'guest') {
      await global.StockOutV5Storage.saveSnapshot('guest', payload, 0, false);
      setStatus('local', 'Guest Mode (Saved Locally)');
      return;
    }

    // Viewer cannot mutate cloud workspace
    if (syncState.activeRole === 'viewer') {
      appBridge?.showToast('Read-only Viewer role: changes cannot be saved to cloud.', 'warning');
      return;
    }

    // Persist locally FIRST before scheduling network sync
    await global.StockOutV5Storage.saveSnapshot(scopeKey, payload, syncState.serverRevision, true);

    const op = {
      operationId: genOperationId(),
      scopeKey,
      userId: syncState.user.id,
      workspaceId: syncState.activeWorkspaceId,
      expectedRevision: syncState.serverRevision,
      payload,
      actionType,
      createdAt: Date.now(),
      attempts: 0,
    };
    // Replace any older un-sent autosave op in outbox for same scope so we send latest full snapshot cleanly
    if (actionType === 'autosave') {
      await global.StockOutV5Storage.clearOutboxForScope(scopeKey);
    }
    await global.StockOutV5Storage.enqueueOutbox(op);

    if (syncState.conflictData) {
      setStatus('conflict', 'Sync conflict — resolve before syncing');
      return;
    }

    if (!navigator.onLine) {
      setStatus('offline', 'Offline — changes queued locally');
      return;
    }

    setStatus('pending', 'Saving to cloud...');
    scheduleDebouncedSync();
  }

  function scheduleDebouncedSync() {
    if (!syncState.firstPendingAt) {
      syncState.firstPendingAt = Date.now();
    }
    const elapsed = Date.now() - syncState.firstPendingAt;
    const delay = elapsed >= MAX_WAIT_MS ? 0 : Math.min(DEBOUNCE_MS, MAX_WAIT_MS - elapsed);

    if (syncState.debounceTimer) clearTimeout(syncState.debounceTimer);
    syncState.debounceTimer = setTimeout(() => {
      syncState.debounceTimer = null;
      syncState.firstPendingAt = null;
      flushOutbox();
    }, delay);
  }

  async function flushOutbox() {
    if (syncState.mode !== 'cloud' || !syncState.activeWorkspaceId) return;
    if (syncState.syncInFlight || syncState.conflictData) return;

    const scopeKey = getCurrentScopeKey();
    const ops = await global.StockOutV5Storage.getOutboxForScope(scopeKey);
    if (ops.length === 0) return;

    if (!navigator.onLine) {
      setStatus('offline', `Offline — ${ops.length} change(s) queued`);
      return;
    }

    syncState.syncInFlight = true;
    setStatus('syncing', 'Syncing to cloud...');

    try {
      const op = ops[ops.length - 1];
      const res = await apiFetch(`/api/workspaces/${encodeURIComponent(op.workspaceId)}/ledger`, {
        method: 'PUT',
        body: {
          expectedRevision: syncState.serverRevision,
          operationId: op.operationId,
          actionType: op.actionType || 'autosave',
          payload: op.payload,
        },
      });

      if (res.ok) {
        syncState.serverRevision = res.data.revision;
        syncState.retryAttempt = 0;
        await global.StockOutV5Storage.clearOutboxForScope(scopeKey);
        await global.StockOutV5Storage.saveSnapshot(scopeKey, op.payload, res.data.revision, false);
        setStatus('synced', `Synced • Rev ${res.data.revision}`);
      } else if (res.status === 409) {
        // Conflict! Preserve BOTH local and server versions — NEVER overwrite silently
        syncState.conflictData = {
          localPayload: op.payload,
          serverPayload: res.data.serverPayload,
          serverRevision: res.data.serverRevision,
          expectedRevision: op.expectedRevision,
          serverUpdatedAt: res.data.serverUpdatedAt,
        };
        setStatus('conflict', `Conflict (Local vs Cloud Rev ${res.data.serverRevision})`);
        appBridge?.showToast('Sync conflict detected! Both versions preserved. Click Cloud status to resolve.', 'warning');
      } else if (res.status === 401) {
        setStatus('auth_required', 'Session expired — sign in to sync pending edits');
        appBridge?.showToast('Session expired. Your edits are safe locally — sign in to sync.', 'warning');
      } else if (res.status === 403) {
        setStatus('error', res.data.error || 'Permission denied');
        appBridge?.showToast(res.data.error || 'Permission denied by server.', 'error');
      } else if (res.status === 429 || res.status >= 500) {
        scheduleRetry(res.data.error || `Server busy (${res.status}) — retrying...`);
      } else {
        setStatus('error', res.data.error || 'Sync rejected');
        appBridge?.showToast(res.data.error || 'Sync validation failed.', 'error');
      }
    } catch {
      scheduleRetry('Network error — edits kept locally, retrying...');
    } finally {
      syncState.syncInFlight = false;
    }
  }

  function scheduleRetry(detail) {
    syncState.retryAttempt = Math.min(syncState.retryAttempt + 1, 5);
    const delayMs = Math.min(30000, 2000 * Math.pow(2, syncState.retryAttempt - 1));
    setStatus('offline', detail);
    if (syncState.retryTimer) clearTimeout(syncState.retryTimer);
    syncState.retryTimer = setTimeout(() => {
      syncState.retryTimer = null;
      flushOutbox();
    }, delayMs);
  }

  async function resolveConflictKeepCloud() {
    if (!syncState.conflictData) return;
    const scopeKey = getCurrentScopeKey();
    const { serverPayload, serverRevision } = syncState.conflictData;
    syncState.serverRevision = serverRevision;
    syncState.conflictData = null;
    await global.StockOutV5Storage.clearOutboxForScope(scopeKey);
    await global.StockOutV5Storage.saveSnapshot(scopeKey, serverPayload, serverRevision, false);
    appBridge.applyPayload(serverPayload, { persistLocalStorage: false, silent: true });
    setStatus('synced', `Synced • Rev ${serverRevision}`);
    appBridge?.showToast('Loaded Cloud version.', 'info');
  }

  async function resolveConflictKeepLocal() {
    if (!syncState.conflictData) return;
    const { localPayload, serverRevision } = syncState.conflictData;
    syncState.serverRevision = serverRevision;
    syncState.conflictData = null;
    await onLocalMutation(localPayload, 'manual');
    await flushOutbox();
  }

  async function logout(allDevices = false) {
    const userId = syncState.user?.id;
    let lockedCount = 0;
    if (userId) {
      lockedCount = await global.StockOutV5Storage.lockUserPendingOnLogout(userId);
    }

    try {
      await apiFetch(allDevices ? '/api/auth/logout-all' : '/api/auth/logout', { method: 'POST' });
    } catch {}

    syncState.mode = 'guest';
    syncState.user = null;
    syncState.csrfToken = null;
    syncState.expiresAt = null;
    syncState.workspaces = [];
    syncState.activeWorkspaceId = null;
    syncState.activeRole = 'guest';
    syncState.serverRevision = 0;
    syncState.conflictData = null;

    // Restore Guest isolated local snapshot (never show previous account's data)
    const guestSnap = await global.StockOutV5Storage.loadSnapshot('guest');
    if (guestSnap && guestSnap.payload) {
      appBridge.applyPayload(guestSnap.payload, { persistLocalStorage: true, silent: true });
    } else {
      appBridge.applyPayload(null, { resetToEmpty: true, persistLocalStorage: true, silent: true });
    }

    setStatus('local', 'Guest Mode (Local Only)');
    if (lockedCount > 0) {
      appBridge?.showToast(`Signed out. ${lockedCount} unsynced edit(s) locked safely for your next sign-in.`, 'info');
    } else {
      appBridge?.showToast('Signed out safely.', 'info');
    }
  }

  async function switchWorkspace(workspaceId) {
    const target = syncState.workspaces.find((w) => w.id === workspaceId);
    if (!target) return;
    const scopeKey = getCurrentScopeKey();
    const pending = await global.StockOutV5Storage.getOutboxForScope(scopeKey);
    if (pending.length > 0) {
      await flushOutbox();
    }
    syncState.activeWorkspaceId = target.id;
    syncState.activeRole = target.role;
    await global.StockOutV5Storage.setMeta(`lastWorkspace:${syncState.user.id}`, target.id);
    await loadActiveWorkspaceFromCloud();
  }

  async function restoreBackupAtomically(validatedPayload, sourceRevision = null) {
    if (syncState.mode === 'guest') {
      // Save pre-restore guest snapshot in IndexedDB meta
      const current = appBridge.getPayload();
      await global.StockOutV5Storage.setMeta('guestPreRestore', { payload: current, savedAt: Date.now() });
      appBridge.applyPayload(validatedPayload, { persistLocalStorage: true, silent: true });
      await global.StockOutV5Storage.saveSnapshot('guest', validatedPayload, 0, false);
      return { ok: true, mode: 'guest' };
    }

    const wsId = syncState.activeWorkspaceId;
    const body = {
      expectedRevision: syncState.serverRevision,
      operationId: genOperationId(),
    };
    if (sourceRevision !== null) {
      body.sourceRevision = sourceRevision;
    } else {
      body.payload = validatedPayload;
    }

    const res = await apiFetch(`/api/workspaces/${encodeURIComponent(wsId)}/restore`, {
      method: 'POST',
      body,
    });

    if (!res.ok) {
      return { ok: false, status: res.status, error: res.data.error || 'Restore failed.', data: res.data };
    }

    const scopeKey = getCurrentScopeKey();
    syncState.serverRevision = res.data.revision;
    syncState.conflictData = null;
    await global.StockOutV5Storage.clearOutboxForScope(scopeKey);
    await global.StockOutV5Storage.saveSnapshot(scopeKey, res.data.payload, res.data.revision, false);
    appBridge.applyPayload(res.data.payload, { persistLocalStorage: false, silent: true });
    setStatus('synced', `Restored • Rev ${res.data.revision}`);
    return { ok: true, mode: 'cloud', revision: res.data.revision, preRestoreRevision: res.data.preRestoreRevision };
  }

  global.StockOutV5Sync = {
    getState: () => ({ ...syncState }),
    subscribe,
    init,
    apiFetch,
    enterCloudMode,
    loadActiveWorkspaceFromCloud,
    onLocalMutation,
    flushOutbox,
    resolveConflictKeepCloud,
    resolveConflictKeepLocal,
    logout,
    switchWorkspace,
    restoreBackupAtomically,
    validateBackupPayload,
    hasNonEmptyData,
  };
})(window);
