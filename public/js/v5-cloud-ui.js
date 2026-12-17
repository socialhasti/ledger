/**
 * StockOut Ledger V5 — Minimal Cloud & Account UI (Consistent with W4 Tailwind Styling)
 * Injects:
 * - Compact Cloud/Guest Status Pill button in header
 * - Storage Quota Error Banner (visible on QuotaExceededError)
 * - Cloud Account / Workspaces / Team Roles / Versioned Backups Modal
 * - Sync Conflict Resolution Modal (preserves both Local and Cloud versions)
 * - Explicit Guest-to-Cloud Import Confirmation Modal
 * - Safe JSON Backup Restore Preview & Confirmation Modal
 */
(function (global) {
  'use strict';

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatTs(ts) {
    if (!ts) return '—';
    try {
      return new Date(ts).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return String(ts);
    }
  }

  function downloadJsonObj(filename, obj) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function mountUi(appBridge) {
    const sync = global.StockOutV5Sync;
    const storage = global.StockOutV5Storage;

    // 1. Insert compact Cloud/Guest status button in header right controls
    const themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn && themeBtn.parentElement && !document.getElementById('v5CloudStatusBtn')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'v5CloudStatusBtn';
      btn.className =
        'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 text-xs font-bold transition-colors';
      btn.innerHTML = `<span id="v5StatusDot" class="w-2 h-2 rounded-full bg-slate-400"></span><span id="v5StatusLabel">Guest • Local</span>`;
      themeBtn.parentElement.insertBefore(btn, themeBtn);
      btn.addEventListener('click', () => {
        const st = sync.getState();
        if (st.conflictData) {
          openConflictModal();
        } else {
          openCloudModal();
        }
      });
    }

    // 2. Insert Storage Quota Warning Banner at top of <main>
    const mainEl = document.querySelector('main');
    if (mainEl && !document.getElementById('v5StorageWarningBanner')) {
      const banner = document.createElement('div');
      banner.id = 'v5StorageWarningBanner';
      banner.className =
        'hidden rounded-2xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3';
      banner.innerHTML = `
        <div class="text-xs sm:text-sm font-bold text-rose-800 dark:text-rose-200" id="v5StorageWarningText">
          Browser storage warning: unable to persist data locally. Download a JSON backup immediately.
        </div>
        <button type="button" id="v5StorageEmergencyExportBtn" class="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shrink-0">
          Download JSON Backup Now
        </button>
      `;
      mainEl.insertBefore(banner, mainEl.firstChild);
      banner.querySelector('#v5StorageEmergencyExportBtn').addEventListener('click', () => {
        appBridge.triggerJsonBackup();
      });
    }

    storage.setStorageErrorHandler((msg) => {
      const b = document.getElementById('v5StorageWarningBanner');
      const t = document.getElementById('v5StorageWarningText');
      if (t) t.textContent = msg;
      if (b) b.classList.remove('hidden');
    });

    // 3. Inject V5 Modals container
    const modalsWrap = document.createElement('div');
    modalsWrap.id = 'v5ModalsRoot';
    modalsWrap.innerHTML = `
      <!-- V5 CLOUD / ACCOUNT / WORKSPACES / TEAM / BACKUPS MODAL -->
      <div id="v5CloudModal" class="hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <div>
              <h3 class="text-base font-extrabold text-slate-900 dark:text-white">Cloud Sync &amp; Account (V5)</h3>
              <p id="v5ModalSubtitle" class="text-xs text-slate-500 dark:text-slate-400">Guest local-only mode — sign in optionally for cloud sync &amp; backups.</p>
            </div>
            <button type="button" id="v5CloseCloudModalBtn" class="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800">✕</button>
          </div>
          <div id="v5CloudModalBody" class="p-5 overflow-y-auto space-y-4 text-xs sm:text-sm"></div>
        </div>
      </div>

      <!-- V5 CONFLICT RESOLUTION MODAL -->
      <div id="v5ConflictModal" class="hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-amber-300 dark:border-amber-800 shadow-2xl w-full max-w-lg overflow-hidden">
          <div class="px-5 py-4 border-b border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 flex items-center justify-between">
            <h3 class="text-base font-extrabold text-amber-900 dark:text-amber-200">Sync Conflict Detected</h3>
            <button type="button" id="v5CloseConflictBtn" class="p-1.5 rounded-lg text-amber-700 dark:text-amber-300">✕</button>
          </div>
          <div id="v5ConflictBody" class="p-5 space-y-4 text-xs sm:text-sm"></div>
        </div>
      </div>

      <!-- V5 GUEST IMPORT EXPLICIT CONFIRMATION MODAL -->
      <div id="v5GuestImportModal" class="hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-md p-5 space-y-4">
          <h3 class="text-base font-extrabold text-slate-900 dark:text-white">Import Local Guest Data?</h3>
          <p id="v5GuestImportSummary" class="text-xs sm:text-sm text-slate-600 dark:text-slate-300"></p>
          <p class="text-[11px] text-slate-500 dark:text-slate-400">Guest data is never uploaded silently. Choose how to proceed:</p>
          <div class="flex flex-col gap-2">
            <button type="button" id="v5GuestImportConfirmBtn" class="w-full py-2.5 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold">Import Guest Data into This Cloud Workspace</button>
            <button type="button" id="v5GuestDownloadFirstBtn" class="w-full py-2 px-4 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-bold">Download Guest JSON Backup First</button>
            <button type="button" id="v5GuestKeepCloudOnlyBtn" class="w-full py-2 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold">Keep Cloud Workspace Only (Leave Guest Local)</button>
          </div>
        </div>
      </div>

      <!-- V5 SAFE BACKUP RESTORE CONFIRMATION MODAL -->
      <div id="v5RestoreConfirmModal" class="hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-md p-5 space-y-4">
          <h3 class="text-base font-extrabold text-slate-900 dark:text-white">Confirm Backup Restore</h3>
          <div id="v5RestorePreviewBox" class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs space-y-1"></div>
          <p class="text-xs text-amber-700 dark:text-amber-300 font-semibold">
            This will intentionally replace the current ledger state. A pre-restore snapshot will be saved automatically first.
          </p>
          <div class="flex justify-end gap-2">
            <button type="button" id="v5RestoreCancelBtn" class="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200">Cancel</button>
            <button type="button" id="v5RestoreProceedBtn" class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold">Replace &amp; Restore</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modalsWrap);

    document.getElementById('v5CloseCloudModalBtn').addEventListener('click', () => {
      document.getElementById('v5CloudModal').classList.add('hidden');
    });
    document.getElementById('v5CloseConflictBtn').addEventListener('click', () => {
      document.getElementById('v5ConflictModal').classList.add('hidden');
    });

    // Update header status pill whenever sync state changes
    sync.subscribe((st) => {
      const dot = document.getElementById('v5StatusDot');
      const label = document.getElementById('v5StatusLabel');
      if (!dot || !label) return;

      const dotColors = {
        local: 'bg-slate-400',
        synced: 'bg-emerald-500',
        syncing: 'bg-sky-500 animate-pulse',
        pending: 'bg-amber-500 animate-pulse',
        offline: 'bg-amber-500',
        auth_required: 'bg-rose-500',
        conflict: 'bg-rose-600 animate-pulse',
        error: 'bg-rose-500',
      };
      dot.className = `w-2 h-2 rounded-full ${dotColors[st.status] || 'bg-slate-400'}`;

      if (st.mode === 'guest') {
        label.textContent = 'Guest • Local';
      } else if (st.status === 'conflict') {
        label.textContent = 'Sync Conflict!';
      } else if (st.status === 'auth_required') {
        label.textContent = 'Sign In Required';
      } else if (st.status === 'offline') {
        label.textContent = 'Offline • Queued';
      } else if (st.status === 'syncing' || st.status === 'pending') {
        label.textContent = 'Saving…';
      } else {
        label.textContent = `Cloud • Rev ${st.serverRevision}`;
      }
    });

    // Handle URL tokens (?verifyToken=..., ?resetToken=..., ?inviteToken=...)
    const params = new URLSearchParams(window.location.search);
    if (params.get('verifyToken')) {
      sync.apiFetch('/api/auth/verify-email', {
        method: 'POST',
        body: { token: params.get('verifyToken') },
      }).then((res) => {
        appBridge.showToast(res.ok ? 'Email verified successfully!' : (res.data.error || 'Verification failed'), res.ok ? 'success' : 'error');
        window.history.replaceState({}, '', window.location.pathname);
      });
    } else if (params.get('resetToken') || params.get('inviteToken')) {
      setTimeout(() => openCloudModal(), 300);
    }

    let pendingGuestSnapshot = null;

    function openGuestImportModal(guestPayload) {
      pendingGuestSnapshot = guestPayload;
      const eCount = (guestPayload.entries || []).length;
      const sCount = (guestPayload.stockMaster || []).length;
      document.getElementById('v5GuestImportSummary').textContent =
        `Your browser has local Guest data (${eCount} outgoing entries, ${sCount} stock SKUs). Would you like to import it into your cloud workspace?`;
      document.getElementById('v5GuestImportModal').classList.remove('hidden');
    }

    document.getElementById('v5GuestKeepCloudOnlyBtn').addEventListener('click', () => {
      document.getElementById('v5GuestImportModal').classList.add('hidden');
      pendingGuestSnapshot = null;
    });

    document.getElementById('v5GuestDownloadFirstBtn').addEventListener('click', () => {
      if (pendingGuestSnapshot) {
        downloadJsonObj(`stockout_guest_backup_${Date.now()}.json`, {
          app: 'StockOut Ledger',
          version: '3.0',
          exportedAt: new Date().toISOString(),
          ...pendingGuestSnapshot,
        });
      }
    });

    document.getElementById('v5GuestImportConfirmBtn').addEventListener('click', async () => {
      if (!pendingGuestSnapshot) return;
      const res = await sync.restoreBackupAtomically(pendingGuestSnapshot);
      document.getElementById('v5GuestImportModal').classList.add('hidden');
      pendingGuestSnapshot = null;
      if (res.ok) {
        appBridge.showToast(`Guest data imported safely (Cloud Rev ${res.revision}).`, 'success');
      } else {
        appBridge.showToast(res.error || 'Could not import guest data.', 'error');
      }
    });

    function openConflictModal() {
      const st = sync.getState();
      if (!st.conflictData) return;
      const { localPayload, serverPayload, serverRevision } = st.conflictData;
      const localEntries = (localPayload?.entries || []).length;
      const serverEntries = (serverPayload?.entries || []).length;

      const body = document.getElementById('v5ConflictBody');
      body.innerHTML = `
        <p class="text-slate-600 dark:text-slate-300">
          Another device or session updated this workspace to <strong>Revision ${serverRevision}</strong> while you had unsynced local changes. Both versions are safely preserved.
        </p>
        <div class="grid grid-cols-2 gap-3">
          <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <div class="font-extrabold text-slate-900 dark:text-white">Your Local Version</div>
            <div class="text-xs text-slate-500 mt-1">${localEntries} outgoing entries • ${(localPayload?.stockMaster || []).length} SKUs</div>
            <button type="button" id="v5DlLocalConflictBtn" class="mt-2 px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-[11px] font-bold">Download JSON</button>
          </div>
          <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <div class="font-extrabold text-slate-900 dark:text-white">Cloud Rev ${serverRevision}</div>
            <div class="text-xs text-slate-500 mt-1">${serverEntries} outgoing entries • ${(serverPayload?.stockMaster || []).length} SKUs</div>
            <button type="button" id="v5DlCloudConflictBtn" class="mt-2 px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-[11px] font-bold">Download JSON</button>
          </div>
        </div>
        <div class="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button type="button" id="v5KeepCloudBtn" class="px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold">Load Cloud Rev ${serverRevision}</button>
          <button type="button" id="v5KeepLocalBtn" class="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold">Save My Local Version as Rev ${serverRevision + 1}</button>
        </div>
      `;

      body.querySelector('#v5DlLocalConflictBtn').addEventListener('click', () => {
        downloadJsonObj(`stockout_local_conflict_${Date.now()}.json`, { app: 'StockOut Ledger', version: '3.0', ...localPayload });
      });
      body.querySelector('#v5DlCloudConflictBtn').addEventListener('click', () => {
        downloadJsonObj(`stockout_cloud_rev${serverRevision}_${Date.now()}.json`, { app: 'StockOut Ledger', version: '3.0', ...serverPayload });
      });
      body.querySelector('#v5KeepCloudBtn').addEventListener('click', async () => {
        await sync.resolveConflictKeepCloud();
        document.getElementById('v5ConflictModal').classList.add('hidden');
      });
      body.querySelector('#v5KeepLocalBtn').addEventListener('click', async () => {
        await sync.resolveConflictKeepLocal();
        document.getElementById('v5ConflictModal').classList.add('hidden');
      });

      document.getElementById('v5ConflictModal').classList.remove('hidden');
    }

    function openSafeRestoreConfirm(validated, onDone) {
      const box = document.getElementById('v5RestorePreviewBox');
      const s = validated.summary;
      box.innerHTML = `
        <div><strong>Backup Date:</strong> ${esc(s.exportedReadable)}</div>
        <div><strong>Outgoing Entries:</strong> ${s.entries} (${s.totalOutgoingQty} pcs)</div>
        <div><strong>Stock Master SKUs:</strong> ${s.stockMaster} • <strong>Stock In:</strong> ${s.stockIn} • <strong>Returns:</strong> ${s.returns}</div>
        <div><strong>Parties:</strong> ${s.parties} • <strong>Books:</strong> ${s.books} • <strong>Mistakes:</strong> ${s.mistakes}</div>
      `;
      const modal = document.getElementById('v5RestoreConfirmModal');
      const cancelBtn = document.getElementById('v5RestoreCancelBtn');
      const proceedBtn = document.getElementById('v5RestoreProceedBtn');

      const cleanup = () => {
        modal.classList.add('hidden');
        cancelBtn.onclick = null;
        proceedBtn.onclick = null;
      };
      cancelBtn.onclick = cleanup;
      proceedBtn.onclick = async () => {
        proceedBtn.disabled = true;
        try {
          const res = await sync.restoreBackupAtomically(validated.payload);
          cleanup();
          if (res.ok) {
            appBridge.showToast(
              res.mode === 'cloud'
                ? `Backup restored to Cloud Rev ${res.revision} (pre-restore snapshot saved at Rev ${res.preRestoreRevision}).`
                : 'Backup restored locally (pre-restore snapshot saved).',
              'success'
            );
            if (onDone) onDone(res);
          } else {
            appBridge.showToast(res.error || 'Restore failed.', 'error');
          }
        } finally {
          proceedBtn.disabled = false;
        }
      };
      modal.classList.remove('hidden');
    }

    async function openCloudModal(activeSection = 'account') {
      const modal = document.getElementById('v5CloudModal');
      const body = document.getElementById('v5CloudModalBody');
      const sub = document.getElementById('v5ModalSubtitle');
      const st = sync.getState();
      modal.classList.remove('hidden');

      if (st.mode === 'guest') {
        sub.textContent = 'Currently in Guest Mode (100% local & offline). Sign in or register for isolated cloud workspaces.';
        const resetToken = new URLSearchParams(window.location.search).get('resetToken') || '';
        body.innerHTML = `
          <div class="flex gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <button type="button" data-auth-tab="login" class="v5-auth-tab px-3 py-1.5 rounded-xl font-bold bg-brand-600 text-white">Sign In</button>
            <button type="button" data-auth-tab="register" class="v5-auth-tab px-3 py-1.5 rounded-xl font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">Create Account</button>
            <button type="button" data-auth-tab="reset" class="v5-auth-tab px-3 py-1.5 rounded-xl font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">Recover Password</button>
          </div>

          <form id="v5LoginForm" class="space-y-3">
            <div>
              <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Email</label>
              <input type="email" id="v5LoginEmail" required class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-semibold" />
            </div>
            <div>
              <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Password</label>
              <input type="password" id="v5LoginPassword" required class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-semibold" />
            </div>
            <label class="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <input type="checkbox" id="v5LoginRemember" checked class="rounded text-brand-600" />
              Keep me signed in for 15 days on this trusted device
            </label>
            <div id="v5AuthError" class="hidden text-xs font-bold text-rose-600"></div>
            <button type="submit" class="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold">Sign In</button>
          </form>

          <form id="v5RegisterForm" class="hidden space-y-3">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Your Name *</label>
                <input type="text" id="v5RegName" required placeholder="e.g. Divya" class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-semibold" />
              </div>
              <div>
                <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Workspace / Company Name *</label>
                <input type="text" id="v5RegWorkspace" required placeholder="e.g. Main Inventory Ledger" class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-semibold" />
              </div>
            </div>
            <div>
              <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Email *</label>
              <input type="email" id="v5RegEmail" required class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-semibold" />
            </div>
            <div>
              <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Password (min 8 chars) *</label>
              <input type="password" id="v5RegPassword" minlength="8" required class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-semibold" />
            </div>
            <label class="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <input type="checkbox" id="v5RegRemember" checked class="rounded text-brand-600" />
              Keep me signed in for 15 days
            </label>
            <div id="v5RegError" class="hidden text-xs font-bold text-rose-600"></div>
            <button type="submit" class="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold">Create Private Workspace &amp; Account</button>
          </form>

          <div id="v5ResetPane" class="hidden space-y-3">
            <form id="v5ForgotForm" class="space-y-2.5">
              <label class="block text-[11px] font-bold uppercase text-slate-500">Request Password Reset Link</label>
              <div class="flex gap-2">
                <input type="email" id="v5ForgotEmail" required placeholder="Your registered email" class="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-semibold" />
                <button type="submit" class="px-4 py-2 rounded-xl bg-brand-600 text-white font-bold shrink-0">Send</button>
              </div>
            </form>
            <form id="v5DoResetForm" class="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
              <label class="block text-[11px] font-bold uppercase text-slate-500">Complete Reset With Token</label>
              <input type="text" id="v5ResetTokenInput" value="${esc(resetToken)}" placeholder="Paste reset token" required class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-mono text-xs" />
              <input type="password" id="v5ResetNewPw" minlength="8" placeholder="New password (min 8 chars)" required class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-semibold" />
              <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold">Update Password</button>
            </form>
          </div>

          <p class="text-[11px] text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
            Note: Browser local storage is convenient for offline use on a trusted device, but is not a security boundary against someone with OS access to this computer.
          </p>
        `;

        const switchAuthTab = (t) => {
          body.querySelectorAll('.v5-auth-tab').forEach((b) => {
            const active = b.dataset.authTab === t;
            b.className = active
              ? 'v5-auth-tab px-3 py-1.5 rounded-xl font-bold bg-brand-600 text-white'
              : 'v5-auth-tab px-3 py-1.5 rounded-xl font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300';
          });
          body.querySelector('#v5LoginForm').classList.toggle('hidden', t !== 'login');
          body.querySelector('#v5RegisterForm').classList.toggle('hidden', t !== 'register');
          body.querySelector('#v5ResetPane').classList.toggle('hidden', t !== 'reset');
        };
        body.querySelectorAll('.v5-auth-tab').forEach((b) => b.addEventListener('click', () => switchAuthTab(b.dataset.authTab)));
        if (resetToken) switchAuthTab('reset');

        const afterAuthSuccess = async (authData) => {
          const guestBefore = appBridge.getPayload();
          const hasGuestData = sync.hasNonEmptyData(guestBefore);
          await sync.enterCloudMode(authData);
          modal.classList.add('hidden');
          appBridge.showToast(`Signed in as ${authData.user.email}`, 'success');
          if (hasGuestData) {
            openGuestImportModal(guestBefore);
          }
        };

        body.querySelector('#v5LoginForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const errEl = body.querySelector('#v5AuthError');
          errEl.classList.add('hidden');
          const res = await sync.apiFetch('/api/auth/login', {
            method: 'POST',
            body: {
              email: body.querySelector('#v5LoginEmail').value,
              password: body.querySelector('#v5LoginPassword').value,
              rememberMe: body.querySelector('#v5LoginRemember').checked,
            },
          });
          if (!res.ok) {
            errEl.textContent = res.data.error || 'Login failed.';
            errEl.classList.remove('hidden');
            return;
          }
          await afterAuthSuccess(res.data);
        });

        body.querySelector('#v5RegisterForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const errEl = body.querySelector('#v5RegError');
          errEl.classList.add('hidden');
          const res = await sync.apiFetch('/api/auth/register', {
            method: 'POST',
            body: {
              displayName: body.querySelector('#v5RegName').value,
              workspaceName: body.querySelector('#v5RegWorkspace').value,
              email: body.querySelector('#v5RegEmail').value,
              password: body.querySelector('#v5RegPassword').value,
              rememberMe: body.querySelector('#v5RegRemember').checked,
            },
          });
          if (!res.ok) {
            errEl.textContent = res.data.error || 'Registration failed.';
            errEl.classList.remove('hidden');
            return;
          }
          await afterAuthSuccess(res.data);
        });

        body.querySelector('#v5ForgotForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const res = await sync.apiFetch('/api/auth/forgot-password', {
            method: 'POST',
            body: { email: body.querySelector('#v5ForgotEmail').value },
          });
          appBridge.showToast(res.data.message || 'Check your email for reset instructions.', 'info');
        });

        body.querySelector('#v5DoResetForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const res = await sync.apiFetch('/api/auth/reset-password', {
            method: 'POST',
            body: {
              token: body.querySelector('#v5ResetTokenInput').value,
              newPassword: body.querySelector('#v5ResetNewPw').value,
            },
          });
          appBridge.showToast(res.ok ? 'Password updated! You can now sign in.' : (res.data.error || 'Reset failed'), res.ok ? 'success' : 'error');
          if (res.ok) switchAuthTab('login');
        });
        return;
      }

      // Authenticated Cloud Dashboard
      const activeWs = st.workspaces.find((w) => w.id === st.activeWorkspaceId);
      sub.textContent = `${st.user.email} • Workspace: ${activeWs?.name || '—'} (${st.activeRole.toUpperCase()}) • Rev ${st.serverRevision}`;

      body.innerHTML = `
        <div class="flex flex-wrap gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <button type="button" data-c-tab="account" class="v5-c-tab px-3 py-1.5 rounded-xl font-bold ${activeSection === 'account' ? 'bg-brand-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}">Workspaces &amp; Account</button>
          <button type="button" data-c-tab="backups" class="v5-c-tab px-3 py-1.5 rounded-xl font-bold ${activeSection === 'backups' ? 'bg-brand-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}">Cloud Version History</button>
          <button type="button" data-c-tab="team" class="v5-c-tab px-3 py-1.5 rounded-xl font-bold ${activeSection === 'team' ? 'bg-brand-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}">Team &amp; Roles</button>
        </div>
        <div id="v5CloudTabContent" class="space-y-4"></div>
      `;

      body.querySelectorAll('.v5-c-tab').forEach((b) => {
        b.addEventListener('click', () => openCloudModal(b.dataset.cTab));
      });

      const content = body.querySelector('#v5CloudTabContent');

      if (activeSection === 'account') {
        const inviteTokenPrefill = new URLSearchParams(window.location.search).get('inviteToken') || '';
        content.innerHTML = `
          <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div class="font-extrabold text-slate-900 dark:text-white">${esc(st.user.displayName)} (${esc(st.user.email)})</div>
              <div class="text-[11px] text-slate-500">Status: ${esc(st.statusDetail)} • Session expires: ${esc(formatTs(st.expiresAt))}</div>
            </div>
            <div class="flex gap-2">
              <button type="button" id="v5ForceSyncBtn" class="px-3 py-1.5 rounded-xl bg-brand-600 text-white text-xs font-bold">Sync Now</button>
              <button type="button" id="v5LogoutBtn" class="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-bold">Sign Out</button>
              <button type="button" id="v5LogoutAllBtn" class="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-xs font-bold">Sign Out All</button>
            </div>
          </div>

          <div class="space-y-2">
            <div class="font-extrabold text-slate-900 dark:text-white">Your Workspaces</div>
            <div class="space-y-1.5">
              ${st.workspaces
                .map(
                  (w) => `
                <div class="p-3 rounded-xl border ${w.id === st.activeWorkspaceId ? 'border-brand-500 bg-brand-50/40 dark:bg-brand-950/30' : 'border-slate-200 dark:border-slate-700'} flex items-center justify-between gap-2">
                  <div>
                    <div class="font-bold">${esc(w.name)}</div>
                    <div class="text-[11px] text-slate-500">Role: ${esc(w.role.toUpperCase())}</div>
                  </div>
                  ${
                    w.id === st.activeWorkspaceId
                      ? '<span class="px-2.5 py-1 rounded-lg bg-brand-600 text-white text-[11px] font-bold">Active</span>'
                      : `<button type="button" data-switch-ws="${esc(w.id)}" class="v5-switch-ws px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold">Switch</button>`
                  }
                </div>
              `
                )
                .join('')}
            </div>
          </div>

          <form id="v5AcceptInviteForm" class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
            <div class="font-bold text-xs">Join a Shared Workspace (Invitation Token)</div>
            <div class="flex gap-2">
              <input type="text" id="v5InviteTokenInput" value="${esc(inviteTokenPrefill)}" placeholder="Paste invitation token..." class="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 font-mono text-xs" />
              <button type="submit" class="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold">Accept</button>
            </div>
          </form>
        `;

        content.querySelector('#v5ForceSyncBtn').addEventListener('click', () => sync.flushOutbox());
        content.querySelector('#v5LogoutBtn').addEventListener('click', async () => {
          await sync.logout(false);
          modal.classList.add('hidden');
        });
        content.querySelector('#v5LogoutAllBtn').addEventListener('click', async () => {
          await sync.logout(true);
          modal.classList.add('hidden');
        });
        content.querySelectorAll('.v5-switch-ws').forEach((b) => {
          b.addEventListener('click', async () => {
            await sync.switchWorkspace(b.dataset.switchWs);
            openCloudModal('account');
          });
        });
        content.querySelector('#v5AcceptInviteForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const token = content.querySelector('#v5InviteTokenInput').value.trim();
          if (!token) return;
          const res = await sync.apiFetch('/api/invitations/accept', { method: 'POST', body: { token } });
          if (res.ok) {
            appBridge.showToast(`Joined "${res.data.workspaceName}" as ${res.data.role}`, 'success');
            const me = await sync.apiFetch('/api/auth/me');
            if (me.ok && me.data.authenticated) await sync.enterCloudMode(me.data, { workspaceId: res.data.workspaceId });
            openCloudModal('account');
          } else {
            appBridge.showToast(res.data.error || 'Could not accept invitation', 'error');
          }
        });
      } else if (activeSection === 'backups') {
        content.innerHTML = `<div class="text-slate-400">Loading cloud revision history...</div>`;
        const res = await sync.apiFetch(`/api/workspaces/${encodeURIComponent(st.activeWorkspaceId)}/revisions`);
        if (!res.ok) {
          content.innerHTML = `<div class="text-rose-600 font-bold">${esc(res.data.error || 'Failed to load revisions')}</div>`;
          return;
        }
        const canRestore = st.activeRole === 'owner' || st.activeRole === 'admin';
        const revs = res.data.revisions || [];
        content.innerHTML = `
          <div class="text-xs text-slate-500">
            Versioned cloud history automatically retains head, pre-restore checkpoints, daily (30), weekly (12), and monthly (12) snapshots.
          </div>
          <div class="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
            ${revs
              .map(
                (r) => `
              <div class="p-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div class="font-extrabold">Rev #${r.revision} <span class="ml-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] uppercase">${esc(r.snapshotType)}</span></div>
                  <div class="text-[11px] text-slate-500">${esc(formatTs(r.createdAt))} • by ${esc(r.createdBy)} • ${r.summary?.totalOutgoingEntries ?? 0} entries, ${r.summary?.totalMasterSkus ?? 0} SKUs</div>
                </div>
                <div class="flex gap-1.5">
                  <button type="button" data-dl-rev="${r.revision}" class="v5-dl-rev px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold">JSON</button>
                  ${canRestore ? `<button type="button" data-restore-rev="${r.revision}" class="v5-restore-rev px-2.5 py-1 rounded-lg bg-amber-600 text-white text-xs font-bold">Restore</button>` : ''}
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        `;
        content.querySelectorAll('.v5-dl-rev').forEach((b) => {
          b.addEventListener('click', async () => {
            const revRes = await sync.apiFetch(`/api/workspaces/${encodeURIComponent(st.activeWorkspaceId)}/revisions/${b.dataset.dlRev}`);
            if (revRes.ok) {
              downloadJsonObj(`stockout_cloud_rev_${b.dataset.dlRev}.json`, {
                app: 'StockOut Ledger',
                version: '3.0',
                exportedAt: new Date(revRes.data.createdAt).toISOString(),
                ...revRes.data.payload,
              });
            }
          });
        });
        content.querySelectorAll('.v5-restore-rev').forEach((b) => {
          b.addEventListener('click', async () => {
            const r = await sync.restoreBackupAtomically(null, Number(b.dataset.restoreRev));
            if (r.ok) {
              appBridge.showToast(`Restored Rev #${b.dataset.restoreRev} safely (new Rev #${r.revision}).`, 'success');
              openCloudModal('backups');
            } else {
              appBridge.showToast(r.error || 'Restore failed.', 'error');
            }
          });
        });
      } else if (activeSection === 'team') {
        content.innerHTML = `<div class="text-slate-400">Loading workspace members...</div>`;
        const res = await sync.apiFetch(`/api/workspaces/${encodeURIComponent(st.activeWorkspaceId)}/members`);
        if (!res.ok) {
          content.innerHTML = `<div class="text-rose-600 font-bold">${esc(res.data.error || 'Failed to load members')}</div>`;
          return;
        }
        const isOwner = res.data.myRole === 'owner';
        content.innerHTML = `
          ${
            isOwner
              ? `
            <form id="v5InviteMemberForm" class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
              <div class="font-extrabold text-xs">Invite Team Member</div>
              <div class="flex flex-wrap gap-2">
                <input type="email" id="v5InviteEmail" required placeholder="teammate@example.com" class="flex-1 min-w-[180px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold" />
                <select id="v5InviteRole" class="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold">
                  <option value="viewer">Viewer (Read Only)</option>
                  <option value="editor">Editor (Add/Edit Records)</option>
                  <option value="admin">Admin (Ledger &amp; Backups)</option>
                </select>
                <button type="submit" class="px-3.5 py-1.5 rounded-xl bg-brand-600 text-white text-xs font-bold">Create Invite</button>
              </div>
              <div id="v5CreatedInviteBox" class="hidden p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-[11px] font-mono break-all"></div>
            </form>
          `
              : ''
          }
          <div class="space-y-2">
            <div class="font-extrabold text-xs">Members (${(res.data.members || []).length})</div>
            ${(res.data.members || [])
              .map(
                (m) => `
              <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div class="font-bold">${esc(m.displayName)} <span class="text-slate-400">(${esc(m.email)})</span></div>
                  <div class="text-[11px] text-slate-500 uppercase font-bold">${esc(m.role)}</div>
                </div>
                ${
                  isOwner && m.role !== 'owner'
                    ? `
                  <div class="flex items-center gap-1.5">
                    <select data-role-user="${esc(m.userId)}" class="v5-change-role rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-xs font-bold">
                      <option value="viewer" ${m.role === 'viewer' ? 'selected' : ''}>Viewer</option>
                      <option value="editor" ${m.role === 'editor' ? 'selected' : ''}>Editor</option>
                      <option value="admin" ${m.role === 'admin' ? 'selected' : ''}>Admin</option>
                    </select>
                    <button type="button" data-rm-user="${esc(m.userId)}" class="v5-rm-member px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 text-xs font-bold">Remove</button>
                  </div>
                `
                    : ''
                }
              </div>
            `
              )
              .join('')}
          </div>
        `;

        if (isOwner) {
          content.querySelector('#v5InviteMemberForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const r = await sync.apiFetch(`/api/workspaces/${encodeURIComponent(st.activeWorkspaceId)}/invitations`, {
              method: 'POST',
              body: {
                email: content.querySelector('#v5InviteEmail').value,
                role: content.querySelector('#v5InviteRole').value,
              },
            });
            if (r.ok) {
              const box = content.querySelector('#v5CreatedInviteBox');
              box.textContent = `Invite created! Share token: ${r.data.inviteToken}  |  Link: ${r.data.inviteUrl}`;
              box.classList.remove('hidden');
              appBridge.showToast('Invitation created.', 'success');
            } else {
              appBridge.showToast(r.data.error || 'Could not create invitation.', 'error');
            }
          });
          content.querySelectorAll('.v5-change-role').forEach((sel) => {
            sel.addEventListener('change', async () => {
              const r = await sync.apiFetch(`/api/workspaces/${encodeURIComponent(st.activeWorkspaceId)}/members/${encodeURIComponent(sel.dataset.roleUser)}`, {
                method: 'PATCH',
                body: { role: sel.value },
              });
              appBridge.showToast(r.ok ? 'Member role updated.' : (r.data.error || 'Failed'), r.ok ? 'success' : 'error');
              if (r.ok) openCloudModal('team');
            });
          });
          content.querySelectorAll('.v5-rm-member').forEach((btn) => {
            btn.addEventListener('click', async () => {
              const r = await sync.apiFetch(`/api/workspaces/${encodeURIComponent(st.activeWorkspaceId)}/members/${encodeURIComponent(btn.dataset.rmUser)}`, {
                method: 'DELETE',
              });
              appBridge.showToast(r.ok ? 'Member removed.' : (r.data.error || 'Failed'), r.ok ? 'success' : 'error');
              if (r.ok) openCloudModal('team');
            });
          });
        }
      }
    }

    global.StockOutV5UI = {
      openCloudModal,
      openConflictModal,
      openSafeRestoreConfirm,
    };
  }

  global.StockOutV5MountUI = mountUi;
})(window);
