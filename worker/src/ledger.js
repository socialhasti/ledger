/**
 * Workspace-scoped ledger sync, atomic CAS revisioning, idempotency,
 * versioned backups, safe restore, retention pruning, and server-side RBAC.
 */

import { generateId, sha256Hex } from './crypto.js';
import {
  computeLedgerSummary,
  DEFAULT_MAX_PAYLOAD_BYTES,
  validateLedgerPayload,
} from './validation.js';

export const ROLE_RANK = {
  viewer: 1,
  editor: 2,
  admin: 3,
  owner: 4,
};

export async function getWorkspaceMembership(db, userId, workspaceId) {
  if (!userId || !workspaceId) return null;
  return db
    .prepare(
      `SELECT m.id, m.user_id, m.workspace_id, m.role, w.name AS workspace_name, w.owner_user_id
       FROM memberships m
       INNER JOIN workspaces w ON w.id = m.workspace_id
       WHERE m.user_id = ? AND m.workspace_id = ?`
    )
    .bind(userId, workspaceId)
    .first();
}

export function hasRole(membership, minRole) {
  if (!membership) return false;
  return (ROLE_RANK[membership.role] || 0) >= (ROLE_RANK[minRole] || 99);
}

/**
 * Determine snapshot checkpoint tier (daily / weekly / monthly / autosave)
 * so versioned history automatically preserves periodic recovery points.
 */
async function resolveSnapshotType(db, workspaceId, requestedType) {
  if (requestedType === 'stock_import') {
    return 'manual';
  }
  if (['manual', 'pre_restore', 'restore', 'guest_import'].includes(requestedType)) {
    return requestedType;
  }

  const now = new Date();
  const dayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const weekDay = now.getUTCDay(); // 0=Sun
  const weekStart = dayStart - weekDay * 86400_000;

  const hasMonthly = await db
    .prepare(
      `SELECT 1 FROM ledger_revisions
       WHERE workspace_id = ? AND snapshot_type = 'monthly' AND created_at >= ? LIMIT 1`
    )
    .bind(workspaceId, monthStart)
    .first();
  if (!hasMonthly) return 'monthly';

  const hasWeekly = await db
    .prepare(
      `SELECT 1 FROM ledger_revisions
       WHERE workspace_id = ? AND snapshot_type = 'weekly' AND created_at >= ? LIMIT 1`
    )
    .bind(workspaceId, weekStart)
    .first();
  if (!hasWeekly) return 'weekly';

  const hasDaily = await db
    .prepare(
      `SELECT 1 FROM ledger_revisions
       WHERE workspace_id = ? AND snapshot_type = 'daily' AND created_at >= ? LIMIT 1`
    )
    .bind(workspaceId, dayStart)
    .first();
  if (!hasDaily) return 'daily';

  return 'autosave';
}

/**
 * Prune old revisions per DATABASE.md retention policy while ALWAYS preserving:
 * - Current head revision
 * - Pre-restore & restore checkpoints (last 20)
 * - Daily (30), Weekly (12), Monthly (12)
 * - Latest 40 autosave revisions
 */
export async function pruneRetentionHistory(db, env, workspaceId, currentHeadRev) {
  const dailyKeep = Number(env.RETENTION_DAILY_DAYS || 30);
  const weeklyKeep = Number(env.RETENTION_WEEKLY_WEEKS || 12);
  const monthlyKeep = Number(env.RETENTION_MONTHLY_MONTHS || 12);

  const pruneType = async (snapshotType, keepCount) => {
    await db
      .prepare(
        `DELETE FROM ledger_revisions
         WHERE workspace_id = ?
           AND snapshot_type = ?
           AND revision != ?
           AND id NOT IN (
             SELECT id FROM ledger_revisions
             WHERE workspace_id = ? AND snapshot_type = ?
             ORDER BY revision DESC
             LIMIT ?
           )`
      )
      .bind(workspaceId, snapshotType, currentHeadRev, workspaceId, snapshotType, keepCount)
      .run();
  };

  await pruneType('autosave', 40);
  await pruneType('daily', dailyKeep);
  await pruneType('weekly', weeklyKeep);
  await pruneType('monthly', monthlyKeep);
  await pruneType('pre_restore', 20);
}

export async function handleGetLedger(env, auth, workspaceId, jsonRes) {
  const membership = await getWorkspaceMembership(env.DB, auth.user.id, workspaceId);
  if (!membership) {
    return jsonRes({ error: 'Workspace not found or access denied.' }, 403);
  }

  const head = await env.DB.prepare(
    `SELECT workspace_id, revision, payload_json, payload_hash, payload_bytes, updated_by, updated_at
     FROM ledger_heads WHERE workspace_id = ?`
  )
    .bind(workspaceId)
    .first();

  if (!head) {
    return jsonRes({ error: 'Ledger head not initialized.' }, 404);
  }

  return jsonRes({
    workspaceId: head.workspace_id,
    workspaceName: membership.workspace_name,
    role: membership.role,
    revision: head.revision,
    payloadHash: head.payload_hash,
    payloadBytes: head.payload_bytes,
    updatedAt: head.updated_at,
    payload: JSON.parse(head.payload_json),
  });
}

export async function handlePutLedger(request, env, auth, workspaceId, jsonRes) {
  const membership = await getWorkspaceMembership(env.DB, auth.user.id, workspaceId);
  if (!membership) {
    return jsonRes({ error: 'Workspace not found or access denied.' }, 403);
  }
  if (!hasRole(membership, 'editor')) {
    return jsonRes({ error: 'Viewer role has read-only access to this workspace.' }, 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonRes({ error: 'Invalid JSON request body.' }, 400);
  }

  const expectedRevision = body.expectedRevision;
  const operationId = String(body.operationId || '').trim();
  const actionType = String(body.actionType || 'autosave').trim();

  if (typeof expectedRevision !== 'number' || !Number.isInteger(expectedRevision) || expectedRevision < 0) {
    return jsonRes({ error: 'Valid integer expectedRevision is required.' }, 400);
  }
  if (!operationId || operationId.length > 128) {
    return jsonRes({ error: 'Valid operationId is required for idempotency.' }, 400);
  }

  // Enforce role restriction for destructive/bulk operations (USER-ROLES.md)
  if (['restore', 'reset', 'guest_import'].includes(actionType) && !hasRole(membership, 'admin')) {
    return jsonRes(
      { error: 'Only Workspace Owner or Admin can perform restore, reset, or bulk import replacement.' },
      403
    );
  }

  // Idempotency check BEFORE mutation
  const existingOp = await env.DB.prepare(
    'SELECT response_json FROM idempotency_keys WHERE workspace_id = ? AND operation_id = ?'
  )
    .bind(workspaceId, operationId)
    .first();

  if (existingOp) {
    return jsonRes({ ...JSON.parse(existingOp.response_json), idempotentReplay: true }, 200);
  }

  // Validate full ledger payload against W4/V5 schema and D1 size cap
  const maxBytes = Number(env.MAX_LEDGER_PAYLOAD_BYTES || DEFAULT_MAX_PAYLOAD_BYTES);
  const validation = validateLedgerPayload(body.payload, maxBytes);
  if (!validation.valid) {
    return jsonRes({ error: 'Ledger payload validation failed.', details: validation.errors }, 400);
  }

  // Additional safety guard for Editor role: reject suspicious total-wipe snapshot if head had substantial data
  if (membership.role === 'editor') {
    const currentHead = await env.DB.prepare(
      'SELECT payload_json FROM ledger_heads WHERE workspace_id = ?'
    )
      .bind(workspaceId)
      .first();
    if (currentHead) {
      const prev = JSON.parse(currentHead.payload_json);
      const prevEntries = (prev.entries || []).length;
      const nextEntries = validation.payload.entries.length;
      if (prevEntries >= 5 && nextEntries === 0) {
        return jsonRes(
          { error: 'Editor role cannot bulk-clear all ledger entries. Ask an Owner or Admin.' },
          403
        );
      }
    }
  }

  const now = Date.now();
  const payloadHash = await sha256Hex(validation.json);
  const summary = computeLedgerSummary(validation.payload);
  const snapshotType = await resolveSnapshotType(env.DB, workspaceId, actionType);

  // Atomic Compare-And-Swap on ledger_heads
  const casResult = await env.DB.prepare(
    `UPDATE ledger_heads
     SET revision = revision + 1,
         payload_json = ?,
         payload_hash = ?,
         payload_bytes = ?,
         updated_by = ?,
         updated_at = ?
     WHERE workspace_id = ? AND revision = ?`
  )
    .bind(
      validation.json,
      payloadHash,
      validation.bytes,
      auth.user.id,
      now,
      workspaceId,
      expectedRevision
    )
    .run();

  const changes = casResult?.meta?.changes ?? casResult?.changes ?? 0;
  if (changes === 0) {
    // Conflict! Fetch current server state so client preserves BOTH versions
    const latest = await env.DB.prepare(
      'SELECT revision, payload_json, payload_hash, updated_at FROM ledger_heads WHERE workspace_id = ?'
    )
      .bind(workspaceId)
      .first();

    return jsonRes(
      {
        error: 'Revision conflict: workspace was updated on another device or session.',
        code: 'REVISION_CONFLICT',
        expectedRevision,
        serverRevision: latest ? latest.revision : null,
        serverUpdatedAt: latest ? latest.updated_at : null,
        serverPayload: latest ? JSON.parse(latest.payload_json) : null,
      },
      409
    );
  }

  const newRevision = expectedRevision + 1;
  const responsePayload = {
    ok: true,
    workspaceId,
    revision: newRevision,
    payloadHash,
    payloadBytes: validation.bytes,
    snapshotType,
    updatedAt: now,
    summary,
  };

  const batchStatements = [
    env.DB.prepare(
      `INSERT INTO ledger_revisions (id, workspace_id, revision, payload_json, payload_hash, payload_bytes, snapshot_type, summary_json, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      generateId('rev'),
      workspaceId,
      newRevision,
      validation.json,
      payloadHash,
      validation.bytes,
      snapshotType,
      JSON.stringify(summary),
      auth.user.id,
      now
    ),
    env.DB.prepare(
      `INSERT INTO idempotency_keys (workspace_id, operation_id, revision, response_json, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).bind(workspaceId, operationId, newRevision, JSON.stringify(responsePayload), now),
    env.DB.prepare(
      `INSERT INTO audit_events (id, workspace_id, actor_user_id, action, details_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(
      generateId('aud'),
      workspaceId,
      auth.user.id,
      actionType === 'stock_import' ? 'ledger.stock_import' : `ledger.${snapshotType}`,
      JSON.stringify({ revision: newRevision, bytes: validation.bytes, summary }),
      now
    ),
  ];

  // Protect the pre-import revision as a recoverable checkpoint in Cloud Version History
  if (actionType === 'stock_import' && expectedRevision > 0) {
    batchStatements.unshift(
      env.DB.prepare(
        `UPDATE ledger_revisions
         SET snapshot_type = 'pre_restore'
         WHERE workspace_id = ? AND revision = ? AND snapshot_type = 'autosave'`
      ).bind(workspaceId, expectedRevision)
    );
  }

  await env.DB.batch(batchStatements);

  await pruneRetentionHistory(env.DB, env, workspaceId, newRevision);

  return jsonRes(responsePayload, 200);
}

export async function handleListRevisions(env, auth, workspaceId, jsonRes) {
  const membership = await getWorkspaceMembership(env.DB, auth.user.id, workspaceId);
  if (!membership) {
    return jsonRes({ error: 'Workspace not found or access denied.' }, 403);
  }

  const rows = await env.DB.prepare(
    `SELECT r.id, r.revision, r.snapshot_type, r.payload_bytes, r.payload_hash, r.summary_json, r.created_at,
            u.email AS created_by_email, u.display_name AS created_by_name
     FROM ledger_revisions r
     LEFT JOIN users u ON u.id = r.created_by
     WHERE r.workspace_id = ?
     ORDER BY r.revision DESC
     LIMIT 100`
  )
    .bind(workspaceId)
    .all();

  const revisions = (rows.results || []).map((r) => ({
    id: r.id,
    revision: r.revision,
    snapshotType: r.snapshot_type,
    payloadBytes: r.payload_bytes,
    payloadHash: r.payload_hash,
    summary: JSON.parse(r.summary_json || '{}'),
    createdAt: r.created_at,
    createdBy: r.created_by_name || r.created_by_email || 'System',
  }));

  return jsonRes({ workspaceId, revisions });
}

export async function handleGetRevision(env, auth, workspaceId, revisionNumber, jsonRes) {
  const membership = await getWorkspaceMembership(env.DB, auth.user.id, workspaceId);
  if (!membership) {
    return jsonRes({ error: 'Workspace not found or access denied.' }, 403);
  }

  const row = await env.DB.prepare(
    `SELECT revision, payload_json, payload_hash, payload_bytes, snapshot_type, summary_json, created_at
     FROM ledger_revisions
     WHERE workspace_id = ? AND revision = ?`
  )
    .bind(workspaceId, revisionNumber)
    .first();

  if (!row) {
    return jsonRes({ error: 'Revision not found.' }, 404);
  }

  return jsonRes({
    workspaceId,
    revision: row.revision,
    snapshotType: row.snapshot_type,
    payloadBytes: row.payload_bytes,
    payloadHash: row.payload_hash,
    summary: JSON.parse(row.summary_json || '{}'),
    createdAt: row.created_at,
    payload: JSON.parse(row.payload_json),
  });
}

/**
 * Safe atomic restore (either from a previous cloud revision OR from a validated JSON backup 3.0).
 * Always requires Owner/Admin, validates expectedRevision (CAS), snapshots current head as pre_restore,
 * and commits replacement atomically.
 */
export async function handleRestoreLedger(request, env, auth, workspaceId, jsonRes) {
  const membership = await getWorkspaceMembership(env.DB, auth.user.id, workspaceId);
  if (!membership) {
    return jsonRes({ error: 'Workspace not found or access denied.' }, 403);
  }
  if (!hasRole(membership, 'admin')) {
    return jsonRes({ error: 'Only Workspace Owner or Admin can restore backups.' }, 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonRes({ error: 'Invalid JSON request body.' }, 400);
  }

  const expectedRevision = body.expectedRevision;
  const operationId = String(body.operationId || '').trim();
  if (typeof expectedRevision !== 'number' || !Number.isInteger(expectedRevision) || expectedRevision < 0) {
    return jsonRes({ error: 'Valid integer expectedRevision is required.' }, 400);
  }
  if (!operationId || operationId.length > 128) {
    return jsonRes({ error: 'Valid operationId is required.' }, 400);
  }

  const existingOp = await env.DB.prepare(
    'SELECT response_json FROM idempotency_keys WHERE workspace_id = ? AND operation_id = ?'
  )
    .bind(workspaceId, operationId)
    .first();
  if (existingOp) {
    return jsonRes({ ...JSON.parse(existingOp.response_json), idempotentReplay: true }, 200);
  }

  let targetRawPayload = body.payload;
  let sourceDescription = 'json_backup';

  if (body.sourceRevision !== undefined && body.sourceRevision !== null) {
    const revRow = await env.DB.prepare(
      'SELECT payload_json FROM ledger_revisions WHERE workspace_id = ? AND revision = ?'
    )
      .bind(workspaceId, Number(body.sourceRevision))
      .first();
    if (!revRow) {
      return jsonRes({ error: 'Source cloud revision not found.' }, 404);
    }
    targetRawPayload = JSON.parse(revRow.payload_json);
    sourceDescription = `cloud_revision_${body.sourceRevision}`;
  }

  const maxBytes = Number(env.MAX_LEDGER_PAYLOAD_BYTES || DEFAULT_MAX_PAYLOAD_BYTES);
  const validation = validateLedgerPayload(targetRawPayload, maxBytes);
  if (!validation.valid) {
    return jsonRes({ error: 'Backup validation failed. No data was modified.', details: validation.errors }, 400);
  }

  // Fetch current head for pre-restore checkpoint
  const currentHead = await env.DB.prepare(
    'SELECT revision, payload_json, payload_hash, payload_bytes FROM ledger_heads WHERE workspace_id = ?'
  )
    .bind(workspaceId)
    .first();

  if (!currentHead) {
    return jsonRes({ error: 'Ledger head not found.' }, 404);
  }
  if (currentHead.revision !== expectedRevision) {
    return jsonRes(
      {
        error: 'Stale revision: workspace changed before restore could run.',
        code: 'REVISION_CONFLICT',
        expectedRevision,
        serverRevision: currentHead.revision,
        serverPayload: JSON.parse(currentHead.payload_json),
      },
      409
    );
  }

  const now = Date.now();
  const nextPayloadHash = await sha256Hex(validation.json);
  const preSummary = computeLedgerSummary(JSON.parse(currentHead.payload_json));
  const nextSummary = computeLedgerSummary(validation.payload);

  // Advance head by +2: (+1 = pre_restore checkpoint of previous state, +2 = restored state)
  const casResult = await env.DB.prepare(
    `UPDATE ledger_heads
     SET revision = revision + 2,
         payload_json = ?,
         payload_hash = ?,
         payload_bytes = ?,
         updated_by = ?,
         updated_at = ?
     WHERE workspace_id = ? AND revision = ?`
  )
    .bind(
      validation.json,
      nextPayloadHash,
      validation.bytes,
      auth.user.id,
      now,
      workspaceId,
      expectedRevision
    )
    .run();

  const changes = casResult?.meta?.changes ?? casResult?.changes ?? 0;
  if (changes === 0) {
    const latest = await env.DB.prepare(
      'SELECT revision, payload_json FROM ledger_heads WHERE workspace_id = ?'
    )
      .bind(workspaceId)
      .first();
    return jsonRes(
      {
        error: 'Stale revision: workspace changed concurrently.',
        code: 'REVISION_CONFLICT',
        expectedRevision,
        serverRevision: latest?.revision ?? null,
        serverPayload: latest ? JSON.parse(latest.payload_json) : null,
      },
      409
    );
  }

  const preRestoreRev = expectedRevision + 1;
  const restoredRev = expectedRevision + 2;

  const responsePayload = {
    ok: true,
    workspaceId,
    preRestoreRevision: preRestoreRev,
    revision: restoredRev,
    payloadHash: nextPayloadHash,
    payloadBytes: validation.bytes,
    updatedAt: now,
    summary: nextSummary,
    payload: validation.payload,
  };

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO ledger_revisions (id, workspace_id, revision, payload_json, payload_hash, payload_bytes, snapshot_type, summary_json, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pre_restore', ?, ?, ?)`
    ).bind(
      generateId('rev'),
      workspaceId,
      preRestoreRev,
      currentHead.payload_json,
      currentHead.payload_hash,
      currentHead.payload_bytes,
      JSON.stringify(preSummary),
      auth.user.id,
      now
    ),
    env.DB.prepare(
      `INSERT INTO ledger_revisions (id, workspace_id, revision, payload_json, payload_hash, payload_bytes, snapshot_type, summary_json, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'restore', ?, ?, ?)`
    ).bind(
      generateId('rev'),
      workspaceId,
      restoredRev,
      validation.json,
      nextPayloadHash,
      validation.bytes,
      JSON.stringify(nextSummary),
      auth.user.id,
      now + 1
    ),
    env.DB.prepare(
      `INSERT INTO idempotency_keys (workspace_id, operation_id, revision, response_json, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).bind(workspaceId, operationId, restoredRev, JSON.stringify(responsePayload), now),
    env.DB.prepare(
      `INSERT INTO audit_events (id, workspace_id, actor_user_id, action, details_json, created_at)
       VALUES (?, ?, ?, 'ledger.restore', ?, ?)`
    ).bind(
      generateId('aud'),
      workspaceId,
      auth.user.id,
      JSON.stringify({ source: sourceDescription, preRestoreRev, restoredRev, summary: nextSummary }),
      now
    ),
  ]);

  await pruneRetentionHistory(env.DB, env, workspaceId, restoredRev);

  return jsonRes(responsePayload, 200);
}
