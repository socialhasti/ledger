/**
 * StockOut Ledger V5 — Same-Origin Cloudflare Workers / Pages Functions API Router.
 * Security invariants:
 * - No wildcard CORS
 * - Cache-Control: no-store, private on all API responses
 * - Fail closed on auth, CSRF, membership, RBAC, validation, and CAS conflicts
 * - Optional Cloudflare Access check ONLY for /api/admin/* internal endpoints
 */

import {
  getAuthenticatedSession,
  handleForgotPassword,
  handleLogin,
  handleLogout,
  handleLogoutAll,
  handleMe,
  handleRegister,
  handleResetPassword,
  handleVerifyEmail,
  verifyCsrf,
  verifySameOrigin,
} from './auth.js';
import {
  handleGetLedger,
  handleGetRevision,
  handleListRevisions,
  handlePutLedger,
  handleRestoreLedger,
} from './ledger.js';
import {
  handleAcceptInvitation,
  handleCreateInvitation,
  handleCreateWorkspace,
  handleListMembers,
  handleListWorkspaces,
  handleRemoveMember,
  handleRevokeInvitation,
  handleUpdateMemberRole,
} from './workspaces.js';

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, private, max-age=0',
      Pragma: 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      ...extraHeaders,
    },
  });
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export async function handleApiRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  // Reject cross-origin preflight/state-changing requests (no wildcard CORS)
  if (method === 'OPTIONS') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }
  if (MUTATING_METHODS.has(method) && !verifySameOrigin(request)) {
    return jsonResponse({ error: 'Cross-origin request rejected.' }, 403);
  }

  // Public health check
  if (path === '/api/health' && method === 'GET') {
    return jsonResponse({
      ok: true,
      app: 'StockOut Ledger V5',
      env: env.APP_ENV || 'local',
      timestamp: Date.now(),
    });
  }

  // Optional Cloudflare Access protected internal admin endpoint
  if (path === '/api/admin/status' && method === 'GET') {
    const cfJwt = request.headers.get('CF-Access-Jwt-Assertion');
    const cfEmail = request.headers.get('CF-Access-Authenticated-User-Email');
    if (!cfJwt || !cfEmail) {
      return jsonResponse({ error: 'Cloudflare Access authentication required.' }, 403);
    }
    return jsonResponse({ ok: true, adminEmail: cfEmail, env: env.APP_ENV || 'local' });
  }

  // Public Auth Endpoints (no session required)
  if (path === '/api/auth/register' && method === 'POST') {
    return handleRegister(request, env, jsonResponse);
  }
  if (path === '/api/auth/login' && method === 'POST') {
    return handleLogin(request, env, jsonResponse);
  }
  if (path === '/api/auth/verify-email' && method === 'POST') {
    return handleVerifyEmail(request, env, jsonResponse);
  }
  if (path === '/api/auth/forgot-password' && method === 'POST') {
    return handleForgotPassword(request, env, jsonResponse);
  }
  if (path === '/api/auth/reset-password' && method === 'POST') {
    return handleResetPassword(request, env, jsonResponse);
  }

  // Session check endpoint (returns authenticated: false cleanly for Guest Mode)
  const auth = await getAuthenticatedSession(request, env);
  if (path === '/api/auth/me' && method === 'GET') {
    if (!auth) {
      return jsonResponse({ authenticated: false, mode: 'guest' }, 200);
    }
    return handleMe(env, auth, jsonResponse);
  }

  if (path === '/api/auth/logout' && method === 'POST') {
    if (auth && !verifyCsrf(request, auth.session)) {
      return jsonResponse({ error: 'Invalid CSRF token.' }, 403);
    }
    return handleLogout(request, env, auth, jsonResponse);
  }

  // All remaining /api/* routes REQUIRE a verified session
  if (!auth) {
    return jsonResponse({ error: 'Authentication required.', code: 'UNAUTHENTICATED' }, 401);
  }

  // Enforce CSRF token on all authenticated state-changing requests
  if (MUTATING_METHODS.has(method) && !verifyCsrf(request, auth.session)) {
    return jsonResponse({ error: 'Invalid or missing CSRF token.', code: 'CSRF_INVALID' }, 403);
  }

  if (path === '/api/auth/logout-all' && method === 'POST') {
    return handleLogoutAll(request, env, auth, jsonResponse);
  }

  // Workspaces collection
  if (path === '/api/workspaces' && method === 'GET') {
    return handleListWorkspaces(env, auth, jsonResponse);
  }
  if (path === '/api/workspaces' && method === 'POST') {
    return handleCreateWorkspace(request, env, auth, jsonResponse);
  }
  if (path === '/api/invitations/accept' && method === 'POST') {
    return handleAcceptInvitation(request, env, auth, jsonResponse);
  }

  // Workspace-scoped routes: /api/workspaces/:workspaceId/...
  const wsMatch = path.match(/^\/api\/workspaces\/([^/]+)(\/.*)?$/);
  if (wsMatch) {
    const workspaceId = decodeURIComponent(wsMatch[1]);
    const sub = wsMatch[2] || '';

    if (sub === '/ledger' && method === 'GET') {
      return handleGetLedger(env, auth, workspaceId, jsonResponse);
    }
    if (sub === '/ledger' && method === 'PUT') {
      return handlePutLedger(request, env, auth, workspaceId, jsonResponse);
    }
    if (sub === '/revisions' && method === 'GET') {
      return handleListRevisions(env, auth, workspaceId, jsonResponse);
    }
    const revMatch = sub.match(/^\/revisions\/(\d+)$/);
    if (revMatch && method === 'GET') {
      return handleGetRevision(env, auth, workspaceId, Number(revMatch[1]), jsonResponse);
    }
    if (sub === '/restore' && method === 'POST') {
      return handleRestoreLedger(request, env, auth, workspaceId, jsonResponse);
    }
    if (sub === '/members' && method === 'GET') {
      return handleListMembers(env, auth, workspaceId, jsonResponse);
    }
    if (sub === '/invitations' && method === 'POST') {
      return handleCreateInvitation(request, env, auth, workspaceId, jsonResponse);
    }
    const invDelMatch = sub.match(/^\/invitations\/([^/]+)$/);
    if (invDelMatch && method === 'DELETE') {
      return handleRevokeInvitation(env, auth, workspaceId, decodeURIComponent(invDelMatch[1]), jsonResponse);
    }
    const memMatch = sub.match(/^\/members\/([^/]+)$/);
    if (memMatch && method === 'PATCH') {
      return handleUpdateMemberRole(request, env, auth, workspaceId, decodeURIComponent(memMatch[1]), jsonResponse);
    }
    if (memMatch && method === 'DELETE') {
      return handleRemoveMember(env, auth, workspaceId, decodeURIComponent(memMatch[1]), jsonResponse);
    }
  }

  return jsonResponse({ error: 'API route not found.' }, 404);
}
