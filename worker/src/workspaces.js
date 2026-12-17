/**
 * Workspace management, team roles, invitations, and ownership transfer.
 * Strictly enforces server-side membership & Owner/Admin authorization.
 */

import { generateId, randomToken, sha256Hex } from './crypto.js';
import { getWorkspaceMembership, hasRole } from './ledger.js';
import { cleanText, createEmptyLedgerPayload, isValidEmail, normalizeEmail } from './validation.js';
import { sendAuthEmail } from './auth.js';

export async function handleListWorkspaces(env, auth, jsonRes) {
  const rows = await env.DB.prepare(
    `SELECT w.id, w.name, w.owner_user_id, m.role, h.revision, h.updated_at
     FROM memberships m
     INNER JOIN workspaces w ON w.id = m.workspace_id
     LEFT JOIN ledger_heads h ON h.workspace_id = w.id
     WHERE m.user_id = ?
     ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'editor' THEN 2 ELSE 3 END, w.created_at ASC`
  )
    .bind(auth.user.id)
    .all();

  return jsonRes({
    workspaces: (rows.results || []).map((r) => ({
      id: r.id,
      name: r.name,
      role: r.role,
      revision: r.revision ?? 0,
      updatedAt: r.updated_at ?? null,
    })),
  });
}

export async function handleCreateWorkspace(request, env, auth, jsonRes) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonRes({ error: 'Invalid JSON request body.' }, 400);
  }

  const name = cleanText(body.name || '').slice(0, 80);
  if (!name) return jsonRes({ error: 'Workspace name is required.' }, 400);

  const now = Date.now();
  const workspaceId = generateId('ws');
  const emptyJson = JSON.stringify(createEmptyLedgerPayload());
  const hash = await sha256Hex(emptyJson);
  const bytes = new TextEncoder().encode(emptyJson).byteLength;

  await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO workspaces (id, name, owner_user_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
    ).bind(workspaceId, name, auth.user.id, now, now),
    env.DB.prepare(
      `INSERT INTO memberships (id, user_id, workspace_id, role, created_at, updated_at)
       VALUES (?, ?, ?, 'owner', ?, ?)`
    ).bind(generateId('mem'), auth.user.id, workspaceId, now, now),
    env.DB.prepare(
      `INSERT INTO ledger_heads (workspace_id, revision, payload_json, payload_hash, payload_bytes, updated_by, updated_at)
       VALUES (?, 0, ?, ?, ?, ?, ?)`
    ).bind(workspaceId, emptyJson, hash, bytes, auth.user.id, now),
    env.DB.prepare(
      `INSERT INTO ledger_revisions (id, workspace_id, revision, payload_json, payload_hash, payload_bytes, snapshot_type, summary_json, created_by, created_at)
       VALUES (?, ?, 0, ?, ?, ?, 'init', '{}', ?, ?)`
    ).bind(generateId('rev'), workspaceId, emptyJson, hash, bytes, auth.user.id, now),
  ]);

  return jsonRes({ id: workspaceId, name, role: 'owner', revision: 0 }, 201);
}

export async function handleListMembers(env, auth, workspaceId, jsonRes) {
  const membership = await getWorkspaceMembership(env.DB, auth.user.id, workspaceId);
  if (!membership) return jsonRes({ error: 'Workspace not found or access denied.' }, 403);

  const membersRes = await env.DB.prepare(
    `SELECT m.id, m.user_id, m.role, m.created_at, u.email, u.display_name
     FROM memberships m
     INNER JOIN users u ON u.id = m.user_id
     WHERE m.workspace_id = ?
     ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'editor' THEN 2 ELSE 3 END, u.email ASC`
  )
    .bind(workspaceId)
    .all();

  let invitations = [];
  if (hasRole(membership, 'owner')) {
    const invRes = await env.DB.prepare(
      `SELECT id, email, role, expires_at, accepted_at, revoked_at, created_at
       FROM invitations
       WHERE workspace_id = ? AND accepted_at IS NULL AND revoked_at IS NULL
       ORDER BY created_at DESC`
    )
      .bind(workspaceId)
      .all();
    invitations = invRes.results || [];
  }

  return jsonRes({
    workspaceId,
    myRole: membership.role,
    members: (membersRes.results || []).map((m) => ({
      id: m.id,
      userId: m.user_id,
      email: m.email,
      displayName: m.display_name,
      role: m.role,
      joinedAt: m.created_at,
    })),
    invitations,
  });
}

export async function handleCreateInvitation(request, env, auth, workspaceId, jsonRes) {
  const membership = await getWorkspaceMembership(env.DB, auth.user.id, workspaceId);
  if (!membership || !hasRole(membership, 'owner')) {
    return jsonRes({ error: 'Only Workspace Owner can invite team members.' }, 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonRes({ error: 'Invalid JSON request body.' }, 400);
  }

  const email = normalizeEmail(body.email);
  const role = String(body.role || 'viewer').trim().toLowerCase();
  if (!isValidEmail(email)) {
    return jsonRes({ error: 'Please provide a valid email address.' }, 400);
  }
  if (!['admin', 'editor', 'viewer'].includes(role)) {
    return jsonRes({ error: 'Invalid role. Allowed roles: admin, editor, viewer.' }, 400);
  }

  // Check if already a member
  const existingMember = await env.DB.prepare(
    `SELECT m.id FROM memberships m
     INNER JOIN users u ON u.id = m.user_id
     WHERE m.workspace_id = ? AND u.email = ?`
  )
    .bind(workspaceId, email)
    .first();
  if (existingMember) {
    return jsonRes({ error: 'This user is already a member of the workspace.' }, 409);
  }

  const rawToken = randomToken(24);
  const tokenHash = await sha256Hex(rawToken);
  const now = Date.now();
  const expiresAt = now + 7 * 24 * 60 * 60 * 1000; // 7-day expiring invite
  const inviteId = generateId('inv');

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO invitations (id, workspace_id, email, role, token_hash, invited_by, expires_at, accepted_at, revoked_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)`
    ).bind(inviteId, workspaceId, email, role, tokenHash, auth.user.id, expiresAt, now),
    env.DB.prepare(
      `INSERT INTO audit_events (id, workspace_id, actor_user_id, action, details_json, created_at)
       VALUES (?, ?, ?, 'member.invited', ?, ?)`
    ).bind(generateId('aud'), workspaceId, auth.user.id, JSON.stringify({ email, role }), now),
  ]);

  const origin = new URL(request.url).origin;
  const inviteUrl = `${origin}/?inviteToken=${rawToken}`;
  await sendAuthEmail(env, {
    to: email,
    subject: `Invitation to join "${membership.workspace_name}" on StockOut Ledger`,
    text: `You were invited as ${role}. Accept link: ${inviteUrl}\nInvite token: ${rawToken}`,
  });

  return jsonRes(
    {
      id: inviteId,
      email,
      role,
      expiresAt,
      inviteToken: rawToken,
      inviteUrl,
    },
    201
  );
}

export async function handleAcceptInvitation(request, env, auth, jsonRes) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonRes({ error: 'Invalid JSON request body.' }, 400);
  }

  const rawToken = String(body.token || '').trim();
  if (!rawToken) return jsonRes({ error: 'Invitation token is required.' }, 400);

  const tokenHash = await sha256Hex(rawToken);
  const now = Date.now();

  const inv = await env.DB.prepare(
    `SELECT i.id, i.workspace_id, i.email, i.role, i.expires_at, i.accepted_at, i.revoked_at, w.name AS workspace_name
     FROM invitations i
     INNER JOIN workspaces w ON w.id = i.workspace_id
     WHERE i.token_hash = ?`
  )
    .bind(tokenHash)
    .first();

  if (!inv || inv.revoked_at !== null || inv.accepted_at !== null || inv.expires_at <= now) {
    return jsonRes({ error: 'Invitation is invalid, revoked, or expired.' }, 400);
  }

  // Strictly scope invitation to the invited email address
  if (normalizeEmail(inv.email) !== normalizeEmail(auth.user.email)) {
    return jsonRes(
      { error: 'This invitation was issued for a different email address.' },
      403
    );
  }

  const existing = await getWorkspaceMembership(env.DB, auth.user.id, inv.workspace_id);
  if (existing) {
    await env.DB.prepare('UPDATE invitations SET accepted_at = ? WHERE id = ?')
      .bind(now, inv.id)
      .run();
    return jsonRes({ ok: true, workspaceId: inv.workspace_id, workspaceName: inv.workspace_name, role: existing.role });
  }

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO memberships (id, user_id, workspace_id, role, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(generateId('mem'), auth.user.id, inv.workspace_id, inv.role, now, now),
    env.DB.prepare('UPDATE invitations SET accepted_at = ? WHERE id = ?').bind(now, inv.id),
    env.DB.prepare(
      `INSERT INTO audit_events (id, workspace_id, actor_user_id, action, details_json, created_at)
       VALUES (?, ?, ?, 'member.joined', ?, ?)`
    ).bind(generateId('aud'), inv.workspace_id, auth.user.id, JSON.stringify({ role: inv.role }), now),
  ]);

  return jsonRes({
    ok: true,
    workspaceId: inv.workspace_id,
    workspaceName: inv.workspace_name,
    role: inv.role,
  });
}

export async function handleRevokeInvitation(env, auth, workspaceId, inviteId, jsonRes) {
  const membership = await getWorkspaceMembership(env.DB, auth.user.id, workspaceId);
  if (!membership || !hasRole(membership, 'owner')) {
    return jsonRes({ error: 'Only Workspace Owner can revoke invitations.' }, 403);
  }

  const res = await env.DB.prepare(
    'UPDATE invitations SET revoked_at = ? WHERE id = ? AND workspace_id = ? AND accepted_at IS NULL AND revoked_at IS NULL'
  )
    .bind(Date.now(), inviteId, workspaceId)
    .run();

  const changes = res?.meta?.changes ?? res?.changes ?? 0;
  if (changes === 0) return jsonRes({ error: 'Invitation not found or already closed.' }, 404);

  return jsonRes({ ok: true });
}

export async function handleUpdateMemberRole(request, env, auth, workspaceId, targetUserId, jsonRes) {
  const membership = await getWorkspaceMembership(env.DB, auth.user.id, workspaceId);
  if (!membership || !hasRole(membership, 'owner')) {
    return jsonRes({ error: 'Only Workspace Owner can change member roles.' }, 403);
  }
  if (targetUserId === auth.user.id) {
    return jsonRes({ error: 'Owner cannot change their own role directly.' }, 400);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonRes({ error: 'Invalid JSON request body.' }, 400);
  }

  const role = String(body.role || '').trim().toLowerCase();
  if (!['admin', 'editor', 'viewer'].includes(role)) {
    return jsonRes({ error: 'Role must be admin, editor, or viewer.' }, 400);
  }

  const now = Date.now();
  const res = await env.DB.prepare(
    'UPDATE memberships SET role = ?, updated_at = ? WHERE workspace_id = ? AND user_id = ? AND role != ?'
  )
    .bind(role, now, workspaceId, targetUserId, 'owner')
    .run();

  const changes = res?.meta?.changes ?? res?.changes ?? 0;
  if (changes === 0) return jsonRes({ error: 'Member not found.' }, 404);

  await env.DB.prepare(
    `INSERT INTO audit_events (id, workspace_id, actor_user_id, action, details_json, created_at)
     VALUES (?, ?, ?, 'member.role_updated', ?, ?)`
  )
    .bind(generateId('aud'), workspaceId, auth.user.id, JSON.stringify({ targetUserId, role }), now)
    .run();

  return jsonRes({ ok: true, userId: targetUserId, role });
}

export async function handleRemoveMember(env, auth, workspaceId, targetUserId, jsonRes) {
  const membership = await getWorkspaceMembership(env.DB, auth.user.id, workspaceId);
  if (!membership || !hasRole(membership, 'owner')) {
    return jsonRes({ error: 'Only Workspace Owner can remove members.' }, 403);
  }
  if (targetUserId === auth.user.id) {
    return jsonRes({ error: 'Owner cannot remove themselves from their workspace.' }, 400);
  }

  const res = await env.DB.prepare(
    'DELETE FROM memberships WHERE workspace_id = ? AND user_id = ? AND role != ?'
  )
    .bind(workspaceId, targetUserId, 'owner')
    .run();

  const changes = res?.meta?.changes ?? res?.changes ?? 0;
  if (changes === 0) return jsonRes({ error: 'Member not found.' }, 404);

  await env.DB.prepare(
    `INSERT INTO audit_events (id, workspace_id, actor_user_id, action, details_json, created_at)
     VALUES (?, ?, ?, 'member.removed', ?, ?)`
  )
    .bind(generateId('aud'), workspaceId, auth.user.id, JSON.stringify({ targetUserId }), Date.now())
    .run();

  return jsonRes({ ok: true });
}
