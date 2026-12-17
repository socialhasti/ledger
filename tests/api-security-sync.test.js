import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { handleApiRequest } from '../worker/src/app.js';
import { createTestD1 } from './helpers/d1-mock.js';

const ORIGIN = 'https://ledger.example.test';
const syntheticFixture = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'tests/fixtures/synthetic_backup_v3.json'), 'utf8')
);

function makeEnv(db, overrides = {}) {
  return {
    DB: db,
    APP_ENV: 'test',
    APP_SECRET: 'test-pepper-secret-0123456789',
    EMAIL_PROVIDER: 'console',
    SESSION_REMEMBER_DAYS: '15',
    SESSION_SHORT_HOURS: '24',
    MAX_LEDGER_PAYLOAD_BYTES: '900000',
    RETENTION_DAILY_DAYS: '30',
    RETENTION_WEEKLY_WEEKS: '12',
    RETENTION_MONTHLY_MONTHS: '12',
    REQUIRE_EMAIL_VERIFICATION: 'false',
    ...overrides,
  };
}

function extractCookie(resp) {
  const raw = resp.headers.get('Set-Cookie') || '';
  return raw.split(';')[0] || '';
}

async function api(env, method, route, { body, cookie, csrf, origin = ORIGIN, extraHeaders = {} } = {}) {
  const headers = {
    Origin: origin,
    ...extraHeaders,
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers['Cookie'] = cookie;
  if (csrf) headers['X-CSRF-Token'] = csrf;

  const req = new Request(`${ORIGIN}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const resp = await handleApiRequest(req, env);
  const data = await resp.json();
  return { resp, status: resp.status, data, cookie: extractCookie(resp) };
}

async function registerUser(env, email, password, displayName, workspaceName, rememberMe = true) {
  const res = await api(env, 'POST', '/api/auth/register', {
    body: { email, password, displayName, workspaceName, rememberMe },
  });
  return {
    ...res,
    csrf: res.data.csrfToken,
    workspaceId: res.data.activeWorkspaceId,
    userId: res.data.user?.id,
  };
}

describe('StockOut Ledger V5 — Auth, Tenant Isolation, RBAC, CAS Sync & Safe Restore', () => {
  let db;
  let env;

  beforeEach(() => {
    db = createTestD1();
    env = makeEnv(db);
  });

  it('supports public registration, 15-day remembered vs 24h short session, secure cookies, and no plaintext passwords', async () => {
    const reg = await registerUser(env, 'owner1@company-a.test', 'StrongPass#123', 'Owner A', 'Company A Ledger', true);
    expect(reg.status).toBe(201);
    expect(reg.data.user.email).toBe('owner1@company-a.test');
    expect(reg.workspaceId).toBeTruthy();

    // Verify HttpOnly, SameSite=Lax, Secure, ~15-day Max-Age
    const setCookie = reg.resp.headers.get('Set-Cookie');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('Max-Age=1296000'); // 15 days

    // Verify no wildcard CORS & no-store caching
    expect(reg.resp.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(reg.resp.headers.get('Cache-Control')).toContain('no-store');

    // Verify password is NOT stored in plaintext in D1
    const dbUser = await db.prepare('SELECT password_hash, password_salt FROM users WHERE email = ?').bind('owner1@company-a.test').first();
    expect(dbUser.password_hash).not.toBe('StrongPass#123');
    expect(dbUser.password_hash.length).toBe(64);
    expect(dbUser.password_salt.length).toBe(32);

    // Non-remembered login produces 24-hour session (86400s)
    const shortLogin = await api(env, 'POST', '/api/auth/login', {
      body: { email: 'owner1@company-a.test', password: 'StrongPass#123', rememberMe: false },
    });
    expect(shortLogin.status).toBe(200);
    expect(shortLogin.resp.headers.get('Set-Cookie')).toContain('Max-Age=86400');

    // Generic error message on bad password or unknown email
    const badPw = await api(env, 'POST', '/api/auth/login', {
      body: { email: 'owner1@company-a.test', password: 'WrongPassword!' },
    });
    const unknownUser = await api(env, 'POST', '/api/auth/login', {
      body: { email: 'nobody@example.test', password: 'WrongPassword!' },
    });
    expect(badPw.status).toBe(401);
    expect(unknownUser.status).toBe(401);
    expect(badPw.data.error).toBe(unknownUser.data.error);
  });

  it('enforces email verification, password reset token lifecycle, CSRF protection, and server-side logout revocation', async () => {
    const reg = await registerUser(env, 'verify@example.test', 'InitialPass#1', 'Verifier', 'Verify WS', true);
    expect(reg.data.devVerificationToken).toBeTruthy();

    // Verify email with single-use token
    const ver1 = await api(env, 'POST', '/api/auth/verify-email', {
      body: { token: reg.data.devVerificationToken },
    });
    expect(ver1.status).toBe(200);
    // Reusing token must fail
    const ver2 = await api(env, 'POST', '/api/auth/verify-email', {
      body: { token: reg.data.devVerificationToken },
    });
    expect(ver2.status).toBe(400);

    // Missing CSRF token on mutating authenticated route must fail 403
    const noCsrf = await api(env, 'POST', '/api/workspaces', {
      cookie: reg.cookie,
      body: { name: 'Blocked WS' },
    });
    expect(noCsrf.status).toBe(403);

    // Cross-origin request must fail 403
    const crossOrigin = await api(env, 'POST', '/api/workspaces', {
      cookie: reg.cookie,
      csrf: reg.csrf,
      origin: 'https://evil.attacker.test',
      body: { name: 'Evil WS' },
    });
    expect(crossOrigin.status).toBe(403);

    // Logout revokes session server-side immediately
    const out = await api(env, 'POST', '/api/auth/logout', { cookie: reg.cookie, csrf: reg.csrf });
    expect(out.status).toBe(200);
    const afterLogout = await api(env, 'GET', `/api/workspaces/${reg.workspaceId}/ledger`, { cookie: reg.cookie });
    expect(afterLogout.status).toBe(401);

    // Password reset revokes all sessions and updates password
    const login2 = await api(env, 'POST', '/api/auth/login', {
      body: { email: 'verify@example.test', password: 'InitialPass#1' },
    });
    const forgot = await api(env, 'POST', '/api/auth/forgot-password', {
      body: { email: 'verify@example.test' },
    });
    expect(forgot.status).toBe(200);
    const reset = await api(env, 'POST', '/api/auth/reset-password', {
      body: { token: forgot.data.devResetToken, newPassword: 'NewStrongPass#2' },
    });
    expect(reset.status).toBe(200);

    // Old session revoked after password reset
    const oldSessionCheck = await api(env, 'GET', `/api/workspaces/${reg.workspaceId}/ledger`, {
      cookie: login2.cookie,
    });
    expect(oldSessionCheck.status).toBe(401);

    // New password works
    const loginNew = await api(env, 'POST', '/api/auth/login', {
      body: { email: 'verify@example.test', password: 'NewStrongPass#2' },
    });
    expect(loginNew.status).toBe(200);
  });

  it('strictly isolates two independent tenants and rejects forged workspace IDs', async () => {
    const tenantA = await registerUser(env, 'divya@tenant-a.test', 'TenantAPass#1', 'Divya', 'Divya Ledger');
    const tenantB = await registerUser(env, 'hasti@tenant-b.test', 'TenantBPass#1', 'Hasti', 'Hasti Ledger');

    // Tenant A saves synthetic data
    const saveA = await api(env, 'PUT', `/api/workspaces/${tenantA.workspaceId}/ledger`, {
      cookie: tenantA.cookie,
      csrf: tenantA.csrf,
      body: {
        expectedRevision: 0,
        operationId: 'op_tenant_a_1',
        payload: syntheticFixture,
      },
    });
    expect(saveA.status).toBe(200);
    expect(saveA.data.revision).toBe(1);

    // Tenant B attempts to read, write, list revisions, restore, or invite on Tenant A's workspace -> ALL 403
    const forgedRead = await api(env, 'GET', `/api/workspaces/${tenantA.workspaceId}/ledger`, {
      cookie: tenantB.cookie,
    });
    const forgedWrite = await api(env, 'PUT', `/api/workspaces/${tenantA.workspaceId}/ledger`, {
      cookie: tenantB.cookie,
      csrf: tenantB.csrf,
      body: { expectedRevision: 1, operationId: 'op_forged', payload: syntheticFixture },
    });
    const forgedRevs = await api(env, 'GET', `/api/workspaces/${tenantA.workspaceId}/revisions`, {
      cookie: tenantB.cookie,
    });
    const forgedRestore = await api(env, 'POST', `/api/workspaces/${tenantA.workspaceId}/restore`, {
      cookie: tenantB.cookie,
      csrf: tenantB.csrf,
      body: { expectedRevision: 1, operationId: 'op_forged_restore', payload: syntheticFixture },
    });
    expect(forgedRead.status).toBe(403);
    expect(forgedWrite.status).toBe(403);
    expect(forgedRevs.status).toBe(403);
    expect(forgedRestore.status).toBe(403);

    // Tenant B's own workspace remains completely empty (0 entries)
    const ownB = await api(env, 'GET', `/api/workspaces/${tenantB.workspaceId}/ledger`, {
      cookie: tenantB.cookie,
    });
    expect(ownB.status).toBe(200);
    expect(ownB.data.payload.entries.length).toBe(0);
  });

  it('enforces atomic CAS revision conflicts (409 preserves both versions) and idempotent retries', async () => {
    const owner = await registerUser(env, 'sync@example.test', 'SyncPass#123', 'Sync Owner', 'Sync WS');

    // First write succeeds (rev 0 -> 1)
    const w1 = await api(env, 'PUT', `/api/workspaces/${owner.workspaceId}/ledger`, {
      cookie: owner.cookie,
      csrf: owner.csrf,
      body: {
        expectedRevision: 0,
        operationId: 'op_dedup_1',
        payload: syntheticFixture,
      },
    });
    expect(w1.status).toBe(200);
    expect(w1.data.revision).toBe(1);

    // Duplicate retry with same operationId returns 200 idempotentReplay without incrementing revision
    const replay = await api(env, 'PUT', `/api/workspaces/${owner.workspaceId}/ledger`, {
      cookie: owner.cookie,
      csrf: owner.csrf,
      body: {
        expectedRevision: 0,
        operationId: 'op_dedup_1',
        payload: syntheticFixture,
      },
    });
    expect(replay.status).toBe(200);
    expect(replay.data.idempotentReplay).toBe(true);
    expect(replay.data.revision).toBe(1);

    // Concurrent same-revision writes against rev 1: first accepted (rev 2), second rejected (409)
    const modifiedA = structuredClone(syntheticFixture);
    modifiedA.entries[0].quantity = 99;
    const modifiedB = structuredClone(syntheticFixture);
    modifiedB.entries[0].quantity = 77;

    const [resA, resB] = await Promise.all([
      api(env, 'PUT', `/api/workspaces/${owner.workspaceId}/ledger`, {
        cookie: owner.cookie,
        csrf: owner.csrf,
        body: { expectedRevision: 1, operationId: 'op_race_a', payload: modifiedA },
      }),
      api(env, 'PUT', `/api/workspaces/${owner.workspaceId}/ledger`, {
        cookie: owner.cookie,
        csrf: owner.csrf,
        body: { expectedRevision: 1, operationId: 'op_race_b', payload: modifiedB },
      }),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([200, 409]);

    const conflict = resA.status === 409 ? resA : resB;
    expect(conflict.data.code).toBe('REVISION_CONFLICT');
    expect(conflict.data.serverRevision).toBe(2);
    expect(conflict.data.serverPayload.entries[0].quantity).toBe(99);
  });

  it('enforces Owner, Admin, Editor, Viewer roles and email-scoped invitations', async () => {
    const owner = await registerUser(env, 'owner@team.test', 'TeamPass#1', 'Owner', 'Team WS');
    const viewer = await registerUser(env, 'viewer@team.test', 'TeamPass#1', 'Viewer', 'Viewer WS');
    const editor = await registerUser(env, 'editor@team.test', 'TeamPass#1', 'Editor', 'Editor WS');
    const admin = await registerUser(env, 'admin@team.test', 'TeamPass#1', 'Admin', 'Admin WS');

    // Seed workspace with synthetic data
    await api(env, 'PUT', `/api/workspaces/${owner.workspaceId}/ledger`, {
      cookie: owner.cookie,
      csrf: owner.csrf,
      body: { expectedRevision: 0, operationId: 'op_seed', payload: syntheticFixture },
    });

    // Owner invites viewer, editor, admin
    const invViewer = await api(env, 'POST', `/api/workspaces/${owner.workspaceId}/invitations`, {
      cookie: owner.cookie,
      csrf: owner.csrf,
      body: { email: 'viewer@team.test', role: 'viewer' },
    });
    expect(invViewer.status).toBe(201);

    // Wrong user trying to accept viewer's invite gets 403
    const hijack = await api(env, 'POST', '/api/invitations/accept', {
      cookie: editor.cookie,
      csrf: editor.csrf,
      body: { token: invViewer.data.inviteToken },
    });
    expect(hijack.status).toBe(403);

    // Viewer accepts
    expect(
      (await api(env, 'POST', '/api/invitations/accept', {
        cookie: viewer.cookie,
        csrf: viewer.csrf,
        body: { token: invViewer.data.inviteToken },
      })).status
    ).toBe(200);

    // Invite & accept editor + admin
    const invEditor = await api(env, 'POST', `/api/workspaces/${owner.workspaceId}/invitations`, {
      cookie: owner.cookie,
      csrf: owner.csrf,
      body: { email: 'editor@team.test', role: 'editor' },
    });
    await api(env, 'POST', '/api/invitations/accept', {
      cookie: editor.cookie,
      csrf: editor.csrf,
      body: { token: invEditor.data.inviteToken },
    });

    const invAdmin = await api(env, 'POST', `/api/workspaces/${owner.workspaceId}/invitations`, {
      cookie: owner.cookie,
      csrf: owner.csrf,
      body: { email: 'admin@team.test', role: 'admin' },
    });
    await api(env, 'POST', '/api/invitations/accept', {
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: { token: invAdmin.data.inviteToken },
    });

    // VIEWER: can read, cannot write, cannot restore
    expect((await api(env, 'GET', `/api/workspaces/${owner.workspaceId}/ledger`, { cookie: viewer.cookie })).status).toBe(200);
    expect(
      (await api(env, 'PUT', `/api/workspaces/${owner.workspaceId}/ledger`, {
        cookie: viewer.cookie,
        csrf: viewer.csrf,
        body: { expectedRevision: 1, operationId: 'op_viewer_write', payload: syntheticFixture },
      })).status
    ).toBe(403);

    // EDITOR: can write normal update, CANNOT restore or invite
    expect(
      (await api(env, 'PUT', `/api/workspaces/${owner.workspaceId}/ledger`, {
        cookie: editor.cookie,
        csrf: editor.csrf,
        body: { expectedRevision: 1, operationId: 'op_editor_write', payload: syntheticFixture },
      })).status
    ).toBe(200);
    expect(
      (await api(env, 'POST', `/api/workspaces/${owner.workspaceId}/restore`, {
        cookie: editor.cookie,
        csrf: editor.csrf,
        body: { expectedRevision: 2, operationId: 'op_editor_restore', payload: syntheticFixture },
      })).status
    ).toBe(403);
    expect(
      (await api(env, 'POST', `/api/workspaces/${owner.workspaceId}/invitations`, {
        cookie: editor.cookie,
        csrf: editor.csrf,
        body: { email: 'extra@team.test', role: 'viewer' },
      })).status
    ).toBe(403);

    // ADMIN: can restore, CANNOT invite/manage members
    expect(
      (await api(env, 'POST', `/api/workspaces/${owner.workspaceId}/restore`, {
        cookie: admin.cookie,
        csrf: admin.csrf,
        body: { expectedRevision: 2, operationId: 'op_admin_restore', payload: syntheticFixture },
      })).status
    ).toBe(200);
    expect(
      (await api(env, 'POST', `/api/workspaces/${owner.workspaceId}/invitations`, {
        cookie: admin.cookie,
        csrf: admin.csrf,
        body: { email: 'extra@team.test', role: 'viewer' },
      })).status
    ).toBe(403);
  });

  it('rejects malformed backups without mutation, rejects stale restores, and creates pre_restore checkpoints', async () => {
    const owner = await registerUser(env, 'backup@example.test', 'BackupPass#1', 'Backup Owner', 'Backup WS');

    // Commit rev 1
    await api(env, 'PUT', `/api/workspaces/${owner.workspaceId}/ledger`, {
      cookie: owner.cookie,
      csrf: owner.csrf,
      body: { expectedRevision: 0, operationId: 'op_init_data', payload: syntheticFixture },
    });

    // Malformed / partial backup rejected 400 with ZERO mutation
    const badRestore = await api(env, 'POST', `/api/workspaces/${owner.workspaceId}/restore`, {
      cookie: owner.cookie,
      csrf: owner.csrf,
      body: { expectedRevision: 1, operationId: 'op_bad_restore', payload: { entries: [] } },
    });
    expect(badRestore.status).toBe(400);

    // Verify head still intact at rev 1
    const afterBad = await api(env, 'GET', `/api/workspaces/${owner.workspaceId}/ledger`, { cookie: owner.cookie });
    expect(afterBad.data.revision).toBe(1);
    expect(afterBad.data.payload.entries.length).toBe(4);

    // Stale expectedRevision (0 instead of 1) rejected 409
    const staleRestore = await api(env, 'POST', `/api/workspaces/${owner.workspaceId}/restore`, {
      cookie: owner.cookie,
      csrf: owner.csrf,
      body: { expectedRevision: 0, operationId: 'op_stale_restore', payload: syntheticFixture },
    });
    expect(staleRestore.status).toBe(409);

    // Valid restore creates pre_restore (rev 2) + restore (rev 3)
    const modified = structuredClone(syntheticFixture);
    modified.entries = [modified.entries[0]];
    const goodRestore = await api(env, 'POST', `/api/workspaces/${owner.workspaceId}/restore`, {
      cookie: owner.cookie,
      csrf: owner.csrf,
      body: { expectedRevision: 1, operationId: 'op_good_restore', payload: modified },
    });
    expect(goodRestore.status).toBe(200);
    expect(goodRestore.data.preRestoreRevision).toBe(2);
    expect(goodRestore.data.revision).toBe(3);

    // Cloud recovery: restore back from pre_restore rev 2 -> rev 5 has all 4 entries back!
    const rollback = await api(env, 'POST', `/api/workspaces/${owner.workspaceId}/restore`, {
      cookie: owner.cookie,
      csrf: owner.csrf,
      body: { expectedRevision: 3, operationId: 'op_rollback', sourceRevision: 2 },
    });
    expect(rollback.status).toBe(200);
    expect(rollback.data.payload.entries.length).toBe(4);
  });

  it('protects optional /api/admin/status behind Cloudflare Access headers', async () => {
    const blocked = await api(env, 'GET', '/api/admin/status');
    expect(blocked.status).toBe(403);

    const allowed = await api(env, 'GET', '/api/admin/status', {
      extraHeaders: {
        'CF-Access-Jwt-Assertion': 'dummy.jwt.assertion',
        'CF-Access-Authenticated-User-Email': 'admin@company.test',
      },
    });
    expect(allowed.status).toBe(200);
    expect(allowed.data.adminEmail).toBe('admin@company.test');
  });

  it('fails closed in production/staging when APP_SECRET is missing, and rejects expired sessions server-side', async () => {
    const prodNoSecret = makeEnv(db, { APP_ENV: 'production', APP_SECRET: '' });
    const regFail = await api(prodNoSecret, 'POST', '/api/auth/register', {
      body: { email: 'prod@example.test', password: 'StrongPassword#1', displayName: 'Prod', workspaceName: 'Prod WS' },
    });
    expect(regFail.status).toBe(500);

    // Register in staging with APP_SECRET and REQUIRE_EMAIL_VERIFICATION=true: hides devVerificationToken and blocks login until verified
    const stagingEnv = makeEnv(db, { APP_ENV: 'staging', REQUIRE_EMAIL_VERIFICATION: 'true' });
    const regStg = await registerUser(stagingEnv, 'stg@example.test', 'StrongPassword#1', 'Stg', 'Stg WS', true);
    expect(regStg.status).toBe(201);
    expect(regStg.data.devVerificationToken).toBeUndefined();

    const unverifiedLogin = await api(stagingEnv, 'POST', '/api/auth/login', {
      body: { email: 'stg@example.test', password: 'StrongPassword#1' },
    });
    expect(unverifiedLogin.status).toBe(403);
    expect(unverifiedLogin.data.code).toBe('EMAIL_NOT_VERIFIED');

    // Expire the registration session in D1 and confirm server rejects it with 401
    await db.prepare('UPDATE sessions SET expires_at = ? WHERE user_id = ?').bind(Date.now() - 1000, regStg.userId).run();
    const expiredCheck = await api(stagingEnv, 'GET', `/api/workspaces/${regStg.workspaceId}/ledger`, {
      cookie: regStg.cookie,
    });
    expect(expiredCheck.status).toBe(401);
  });
});
