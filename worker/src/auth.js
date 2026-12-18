/**
 * Authentication, 15-day/24h server-side sessions, CSRF protection, rate limiting, and email delivery.
 * Fail closed on all auth/CSRF checks. No hardcoded email allowlists.
 */

import {
  generateId,
  hashPassword,
  randomToken,
  sha256Hex,
  verifyPassword,
} from './crypto.js';
import {
  createEmptyLedgerPayload,
  isValidEmail,
  normalizeEmail,
  validatePasswordStrength,
  cleanText,
} from './validation.js';

export const SESSION_COOKIE_NAME = 'stockout_session';

export function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function isSecureRequest(request) {
  try {
    const url = new URL(request.url);
    return url.protocol === 'https:';
  } catch {
    return true;
  }
}

export function buildSessionCookie(token, maxAgeSeconds, secure = true) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearSessionCookie(secure = true) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function getClientIp(request) {
  return (
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'local'
  );
}

export async function checkRateLimit(db, key, maxRequests, windowMs) {
  const now = Date.now();
  const row = await db
    .prepare('SELECT count, window_start FROM rate_limits WHERE key = ?')
    .bind(key)
    .first();

  if (!row || now - row.window_start >= windowMs) {
    await db
      .prepare(
        'INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = 1, window_start = excluded.window_start'
      )
      .bind(key, now)
      .run();
    return { allowed: true, remaining: maxRequests - 1 };
  }

  if (row.count >= maxRequests) {
    const retryAfterSec = Math.ceil((row.window_start + windowMs - now) / 1000);
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  await db
    .prepare('UPDATE rate_limits SET count = count + 1 WHERE key = ?')
    .bind(key)
    .run();
  return { allowed: true, remaining: maxRequests - row.count - 1 };
}

export async function createSession(db, env, userId, rememberMe, userAgent = '') {
  const now = Date.now();
  const rememberDays = Number(env.SESSION_REMEMBER_DAYS || 15);
  const shortHours = Number(env.SESSION_SHORT_HOURS || 24);
  const ttlMs = rememberMe
    ? rememberDays * 24 * 60 * 60 * 1000
    : shortHours * 60 * 60 * 1000;

  const sessionToken = randomToken(32);
  const tokenHash = await sha256Hex(sessionToken);
  const csrfToken = randomToken(24);
  const sessionId = generateId('ses');
  const expiresAt = now + ttlMs;

  await db
    .prepare(
      `INSERT INTO sessions (id, user_id, token_hash, csrf_token, remember_me, expires_at, revoked_at, user_agent, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`
    )
    .bind(
      sessionId,
      userId,
      tokenHash,
      csrfToken,
      rememberMe ? 1 : 0,
      expiresAt,
      String(userAgent || '').slice(0, 200),
      now,
      now
    )
    .run();

  return {
    sessionId,
    sessionToken,
    csrfToken,
    expiresAt,
    maxAgeSeconds: Math.floor(ttlMs / 1000),
  };
}

export async function getAuthenticatedSession(request, env) {
  const cookies = parseCookies(request.headers.get('Cookie'));
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;

  const tokenHash = await sha256Hex(rawToken);
  const now = Date.now();

  const row = await env.DB.prepare(
    `SELECT s.id AS session_id, s.user_id, s.csrf_token, s.remember_me, s.expires_at, s.revoked_at,
            u.email, u.display_name, u.email_verified
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`
  )
    .bind(tokenHash)
    .first();

  if (!row) return null;
  if (row.revoked_at !== null) return null;
  if (row.expires_at <= now) return null;

  return {
    session: {
      id: row.session_id,
      userId: row.user_id,
      csrfToken: row.csrf_token,
      rememberMe: Boolean(row.remember_me),
      expiresAt: row.expires_at,
    },
    user: {
      id: row.user_id,
      email: row.email,
      displayName: row.display_name,
      emailVerified: Boolean(row.email_verified),
    },
  };
}

export function verifySameOrigin(request) {
  const origin = request.headers.get('Origin');
  const referer = request.headers.get('Referer');
  const reqOrigin = new URL(request.url).origin;

  if (origin) {
    return origin === reqOrigin;
  }
  if (referer) {
    try {
      return new URL(referer).origin === reqOrigin;
    } catch {
      return false;
    }
  }
  // Allow same-origin non-browser test clients only when neither Origin nor Referer is present
  return true;
}

export function verifyCsrf(request, session) {
  if (!verifySameOrigin(request)) return false;
  const headerToken = request.headers.get('X-CSRF-Token');
  if (!headerToken || !session?.csrfToken) return false;
  return headerToken === session.csrfToken;
}

export async function sendAuthEmail(env, { to, subject, text }) {
  const provider = (env.EMAIL_PROVIDER || 'console').toLowerCase();
  if (provider === 'resend') {
    if (!env.RESEND_API_KEY) {
      console.error('EMAIL_PROVIDER is resend but RESEND_API_KEY is not configured.');
      return { sent: false, provider: 'resend' };
    }
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM || 'StockOut Ledger <noreply@example.com>',
        to: [to],
        subject,
        text,
      }),
    });
    if (!resp.ok) {
      console.error('Email provider error:', resp.status);
    }
    return { sent: resp.ok, provider: 'resend' };
  }
  // Console fallback for local/staging (zero paid dependency)
  console.log(`[AUTH EMAIL][${provider}] to=${to} subject="${subject}"`);
  return { sent: true, provider: 'console' };
}

export async function issueAuthToken(db, userId, purpose, ttlMs) {
  const rawToken = randomToken(24);
  const tokenHash = await sha256Hex(rawToken);
  const now = Date.now();
  await db
    .prepare(
      `INSERT INTO auth_tokens (id, user_id, token_hash, purpose, expires_at, used_at, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?)`
    )
    .bind(generateId('tok'), userId, tokenHash, purpose, now + ttlMs, now)
    .run();
  return rawToken;
}

function checkRequiredSecret(env, jsonRes) {
  const appEnv = String(env.APP_ENV || 'local').toLowerCase();
  if ((appEnv === 'production' || appEnv === 'staging') && !env.APP_SECRET) {
    return jsonRes({ error: 'Server authentication secret is not configured.' }, 500);
  }
  return null;
}

export async function handleRegister(request, env, jsonRes) {
  const secretErr = checkRequiredSecret(env, jsonRes);
  if (secretErr) return secretErr;
  const ip = getClientIp(request);
  const rl = await checkRateLimit(env.DB, `reg:${ip}`, 10, 15 * 60 * 1000);
  if (!rl.allowed) {
    return jsonRes({ error: 'Too many requests. Please try again later.' }, 429);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonRes({ error: 'Invalid JSON request body.' }, 400);
  }

  const email = normalizeEmail(body.email);
  const password = body.password;
  const displayName = cleanText(body.displayName || email.split('@')[0] || 'User').slice(0, 80);
  const workspaceName = cleanText(body.workspaceName || `${displayName}'s Ledger`).slice(0, 80);
  const rememberMe = Boolean(body.rememberMe);

  if (!isValidEmail(email)) {
    return jsonRes({ error: 'Please enter a valid email address.' }, 400);
  }
  const pwErr = validatePasswordStrength(password);
  if (pwErr) {
    return jsonRes({ error: pwErr }, 400);
  }

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (existing) {
    return jsonRes({ error: 'Unable to complete registration with this email.' }, 409);
  }

  const now = Date.now();
  const userId = generateId('usr');
  const workspaceId = generateId('ws');
  const membershipId = generateId('mem');
  const revId = generateId('rev');
  const auditId = generateId('aud');
  const { hash, salt } = await hashPassword(password, null, env.APP_SECRET || '');

  const emptyPayload = createEmptyLedgerPayload();
  const payloadJson = JSON.stringify(emptyPayload);
  const payloadHash = await sha256Hex(payloadJson);
  const payloadBytes = new TextEncoder().encode(payloadJson).byteLength;

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO users (id, email, display_name, password_hash, password_salt, email_verified, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
    ).bind(userId, email, displayName, hash, salt, now, now),
    env.DB.prepare(
      `INSERT INTO workspaces (id, name, owner_user_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`
    ).bind(workspaceId, workspaceName, userId, now, now),
    env.DB.prepare(
      `INSERT INTO memberships (id, user_id, workspace_id, role, created_at, updated_at)
       VALUES (?, ?, ?, 'owner', ?, ?)`
    ).bind(membershipId, userId, workspaceId, now, now),
    env.DB.prepare(
      `INSERT INTO ledger_heads (workspace_id, revision, payload_json, payload_hash, payload_bytes, updated_by, updated_at)
       VALUES (?, 0, ?, ?, ?, ?, ?)`
    ).bind(workspaceId, payloadJson, payloadHash, payloadBytes, userId, now),
    env.DB.prepare(
      `INSERT INTO ledger_revisions (id, workspace_id, revision, payload_json, payload_hash, payload_bytes, snapshot_type, summary_json, created_by, created_at)
       VALUES (?, ?, 0, ?, ?, ?, 'init', '{}', ?, ?)`
    ).bind(revId, workspaceId, payloadJson, payloadHash, payloadBytes, userId, now),
    env.DB.prepare(
      `INSERT INTO audit_events (id, workspace_id, actor_user_id, action, details_json, created_at)
       VALUES (?, ?, ?, 'workspace.created', ?, ?)`
    ).bind(auditId, workspaceId, userId, JSON.stringify({ workspaceName }), now),
  ]);

  const verifyToken = await issueAuthToken(env.DB, userId, 'verify_email', 24 * 60 * 60 * 1000);
  const origin = new URL(request.url).origin;
  await sendAuthEmail(env, {
    to: email,
    subject: 'Verify your StockOut Ledger email',
    text: `Verify your account using token: ${verifyToken}\nLink: ${origin}/?verifyToken=${verifyToken}`,
  });

  const session = await createSession(env.DB, env, userId, rememberMe, request.headers.get('User-Agent'));
  const responseBody = {
    user: { id: userId, email, displayName, emailVerified: false },
    csrfToken: session.csrfToken,
    expiresAt: session.expiresAt,
    workspaces: [{ id: workspaceId, name: workspaceName, role: 'owner' }],
    activeWorkspaceId: workspaceId,
  };
  // Only include dev verification token when APP_ENV is local/test and EMAIL_PROVIDER is console
  if ((env.APP_ENV === 'local' || env.APP_ENV === 'test') && (env.EMAIL_PROVIDER || 'console') === 'console') {
    responseBody.devVerificationToken = verifyToken;
  }

  return jsonRes(responseBody, 201, {
    'Set-Cookie': buildSessionCookie(session.sessionToken, session.maxAgeSeconds, isSecureRequest(request)),
  });
}

export async function handleLogin(request, env, jsonRes) {
  const secretErr = checkRequiredSecret(env, jsonRes);
  if (secretErr) return secretErr;
  const ip = getClientIp(request);
  const ipRl = await checkRateLimit(env.DB, `login_ip:${ip}`, 20, 15 * 60 * 1000);
  if (!ipRl.allowed) {
    return jsonRes({ error: 'Too many login attempts. Please wait and try again.' }, 429);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonRes({ error: 'Invalid JSON request body.' }, 400);
  }

  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  const rememberMe = Boolean(body.rememberMe);

  if (!isValidEmail(email) || !password) {
    return jsonRes({ error: 'Invalid email or password.' }, 401);
  }

  const emailHash = await sha256Hex(email);
  const acctRl = await checkRateLimit(env.DB, `login_acct:${emailHash}`, 10, 15 * 60 * 1000);
  if (!acctRl.allowed) {
    return jsonRes({ error: 'Too many login attempts. Please wait and try again.' }, 429);
  }

  const user = await env.DB.prepare(
    'SELECT id, email, display_name, password_hash, password_salt, email_verified FROM users WHERE email = ?'
  )
    .bind(email)
    .first();

  if (!user) {
    return jsonRes({ error: 'Invalid email or password.' }, 401);
  }

  const valid = await verifyPassword(password, user.password_hash, user.password_salt, env.APP_SECRET || '');
  if (!valid) {
    return jsonRes({ error: 'Invalid email or password.' }, 401);
  }

  const requireVerified = String(env.REQUIRE_EMAIL_VERIFICATION || 'false') === 'true';
  if (requireVerified && !user.email_verified) {
    return jsonRes({ error: 'Please verify your email address before signing in.', code: 'EMAIL_NOT_VERIFIED' }, 403);
  }

  // Rotate any previous cookie session if present
  const prevAuth = await getAuthenticatedSession(request, env);
  if (prevAuth) {
    await env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?')
      .bind(Date.now(), prevAuth.session.id)
      .run();
  }

  const session = await createSession(env.DB, env, user.id, rememberMe, request.headers.get('User-Agent'));
  const wsRows = await env.DB.prepare(
    `SELECT w.id, w.name, m.role
     FROM memberships m
     INNER JOIN workspaces w ON w.id = m.workspace_id
     WHERE m.user_id = ?
     ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'editor' THEN 2 ELSE 3 END, w.created_at ASC`
  )
    .bind(user.id)
    .all();

  const workspaces = wsRows.results || [];
  return jsonRes(
    {
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        emailVerified: Boolean(user.email_verified),
      },
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      workspaces,
      activeWorkspaceId: workspaces[0]?.id || null,
    },
    200,
    {
      'Set-Cookie': buildSessionCookie(session.sessionToken, session.maxAgeSeconds, isSecureRequest(request)),
    }
  );
}

export async function handleLogout(request, env, auth, jsonRes) {
  if (auth) {
    await env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?')
      .bind(Date.now(), auth.session.id)
      .run();
  }
  return jsonRes({ ok: true }, 200, {
    'Set-Cookie': buildClearSessionCookie(isSecureRequest(request)),
  });
}

export async function handleLogoutAll(request, env, auth, jsonRes) {
  await env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
    .bind(Date.now(), auth.user.id)
    .run();
  return jsonRes({ ok: true }, 200, {
    'Set-Cookie': buildClearSessionCookie(isSecureRequest(request)),
  });
}

export async function handleMe(env, auth, jsonRes) {
  const wsRows = await env.DB.prepare(
    `SELECT w.id, w.name, m.role
     FROM memberships m
     INNER JOIN workspaces w ON w.id = m.workspace_id
     WHERE m.user_id = ?
     ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'editor' THEN 2 ELSE 3 END, w.created_at ASC`
  )
    .bind(auth.user.id)
    .all();

  return jsonRes({
    authenticated: true,
    user: auth.user,
    csrfToken: auth.session.csrfToken,
    expiresAt: auth.session.expiresAt,
    rememberMe: auth.session.rememberMe,
    workspaces: wsRows.results || [],
  });
}

export async function handleVerifyEmail(request, env, jsonRes) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonRes({ error: 'Invalid JSON request body.' }, 400);
  }
  const token = String(body.token || '').trim();
  if (!token) return jsonRes({ error: 'Verification token is required.' }, 400);

  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  const row = await env.DB.prepare(
    `SELECT id, user_id, expires_at, used_at FROM auth_tokens
     WHERE token_hash = ? AND purpose = 'verify_email'`
  )
    .bind(tokenHash)
    .first();

  if (!row || row.used_at !== null || row.expires_at <= now) {
    return jsonRes({ error: 'Verification link is invalid or expired.' }, 400);
  }

  await env.DB.batch([
    env.DB.prepare('UPDATE auth_tokens SET used_at = ? WHERE id = ?').bind(now, row.id),
    env.DB.prepare('UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?').bind(now, row.user_id),
  ]);

  return jsonRes({ ok: true, emailVerified: true });
}

export async function handleForgotPassword(request, env, jsonRes) {
  const ip = getClientIp(request);
  const rl = await checkRateLimit(env.DB, `reset_req:${ip}`, 10, 15 * 60 * 1000);
  if (!rl.allowed) {
    return jsonRes({ error: 'Too many requests. Please try again later.' }, 429);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonRes({ error: 'Invalid JSON request body.' }, 400);
  }

  const email = normalizeEmail(body.email);
  const genericResponse = {
    ok: true,
    message: 'If an account exists for that email, a password reset link has been sent.',
  };
  if (!isValidEmail(email)) {
    return jsonRes(genericResponse);
  }

  const user = await env.DB.prepare('SELECT id, email FROM users WHERE email = ?').bind(email).first();
  if (!user) {
    return jsonRes(genericResponse);
  }

  const resetToken = await issueAuthToken(env.DB, user.id, 'password_reset', 60 * 60 * 1000);
  const origin = new URL(request.url).origin;
  await sendAuthEmail(env, {
    to: user.email,
    subject: 'Reset your StockOut Ledger password',
    text: `Reset your password using token: ${resetToken}\nLink: ${origin}/?resetToken=${resetToken}`,
  });

  if ((env.APP_ENV === 'local' || env.APP_ENV === 'test') && (env.EMAIL_PROVIDER || 'console') === 'console') {
    genericResponse.devResetToken = resetToken;
  }
  return jsonRes(genericResponse);
}

export async function handleResetPassword(request, env, jsonRes) {
  const secretErr = checkRequiredSecret(env, jsonRes);
  if (secretErr) return secretErr;
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonRes({ error: 'Invalid JSON request body.' }, 400);
  }

  const token = String(body.token || '').trim();
  const newPassword = body.newPassword;
  const pwErr = validatePasswordStrength(newPassword);
  if (!token || pwErr) {
    return jsonRes({ error: pwErr || 'Reset token is required.' }, 400);
  }

  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  const row = await env.DB.prepare(
    `SELECT id, user_id, expires_at, used_at FROM auth_tokens
     WHERE token_hash = ? AND purpose = 'password_reset'`
  )
    .bind(tokenHash)
    .first();

  if (!row || row.used_at !== null || row.expires_at <= now) {
    return jsonRes({ error: 'Password reset token is invalid or expired.' }, 400);
  }

  const { hash, salt } = await hashPassword(newPassword, null, env.APP_SECRET || '');
  await env.DB.batch([
    env.DB.prepare('UPDATE auth_tokens SET used_at = ? WHERE id = ?').bind(now, row.id),
    env.DB.prepare(
      'UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?'
    ).bind(hash, salt, now, row.user_id),
    // Revoke all existing sessions on password reset
    env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
      .bind(now, row.user_id),
  ]);

  return jsonRes({ ok: true, message: 'Password updated. Please sign in again.' });
}
