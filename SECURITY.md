# Security

## Authentication & Password Storage
- **Public Registration**: Open signup without any hardcoded email allowlists (`worker/src/auth.js`).
- **Password Hashing (Workers + OWASP Analysis)**: Uses Web Crypto `PBKDF2-HMAC-SHA256` with a 16-byte random per-user salt (`crypto.getRandomValues`) and a mandatory server-side secret pepper (`env.APP_SECRET`, fail-closed HTTP `500` in `staging` and `production` if missing).
  - **Runtime Constraint**: Cloudflare Workers (`workerd`) enforces a hard ceiling of **100,000 PBKDF2 iterations** (`NotSupportedError` above 100k) and a 10ms CPU limit on the Free plan. While OWASP recommends 600,000 iterations for standalone PBKDF2-HMAC-SHA256, Worker CPU/runtime limits prevent >100k native PBKDF2.
  - **Compensating Controls**: Mandatory server-side `APP_SECRET` pepper, unique 16-byte per-user salts, minimum 8-character password policy, and D1 sliding-window rate limiting on login/register/reset endpoints.
- **Email Delivery (Verification & Recovery)**:
  - **Production**: **Resend** REST API (`EMAIL_PROVIDER=resend`, `RESEND_API_KEY` secret, `EMAIL_FROM` verified domain). Free tier provides **3,000 emails/month (100/day)** with zero fixed cost.
  - **Local / Staging**: `EMAIL_PROVIDER=console` logs verification/recovery tokens to server logs without requiring paid services or domain DNS setup.

## Sessions, Cookies & CSRF
- **Sessions**: Server-side sessions stored in D1 `sessions` table using SHA-256 hashed tokens (`token_hash`).
  - Remembered login: **15-day absolute expiry** (`Max-Age=1296000`).
  - Non-remembered login: **24-hour expiry** (`Max-Age=86400`).
- **Cookies**: `HttpOnly; SameSite=Lax; Path=/; Secure` (on HTTPS).
- **Logout & Password Reset**: `/api/auth/logout` and `/api/auth/logout-all` set `revoked_at` in D1 immediately; password reset revokes all active user sessions.
- **CSRF & Origin Protection**: All mutating `/api/*` requests (`POST`, `PUT`, `PATCH`, `DELETE`) verify same-origin `Origin`/`Referer` and require matching `X-CSRF-Token` header tied to the active session. No wildcard CORS (`Access-Control-Allow-Origin: *` is never emitted).
- **Caching**: All `/api/*` responses return `Cache-Control: no-store, private, max-age=0`. Service Worker (`public/sw.js`) strictly bypasses `/api/*`.

## Multi-Tenant Isolation & Browser Storage Boundaries
- Server derives `userId` exclusively from the verified session cookie and checks `memberships(user_id, workspace_id)` and `role` on every workspace read, write, revision fetch, restore, and team action.
- Client-supplied roles or unauthorized workspace IDs fail closed with HTTP `403`.
- **Same-Browser Account Isolation**: Guest state (`guest` key) is isolated from workspace caches (`ws:<userId>:<workspaceId>`). Signing out locks any unsynced user edits into `lockedPending` keyed by `userId` and purges active workspace snapshots from `snapshots`, preventing other accounts on the same browser from seeing them.
- **OS Trust Boundary**: Browser local storage (`localStorage` / `IndexedDB`) enables offline access on a trusted device and is **not** a security boundary against a user with OS/filesystem access to that machine.
- **Optional Cloudflare Access**: `/api/admin/status` checks `CF-Access-Jwt-Assertion` and `CF-Access-Authenticated-User-Email` headers for internal administration only; public registration and customer endpoints do not require Cloudflare Access.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
