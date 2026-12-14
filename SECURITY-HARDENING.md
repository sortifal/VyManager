# Security hardening (home edition)

A review of the sign-in path, transport, headers, secrets, installer and
dependencies of this fork, for one VyOS router at home managed through
Pocket ID with a YubiKey. Reviewed against upstream commit `60bf929`
(December 2026).

## Changed in this fork

| # | Area | Before (upstream default) | Now |
| --- | --- | --- | --- |
| 1 | Password sign-in | Always on; first account created by an onboarding form | `AUTH_PASSWORD_LOGIN=false` removes the email/password sign-in **and** sign-up endpoints server-side, skips onboarding, and hides the form |
| 2 | Who can sign in via OAuth | Any account at a configured IdP gets a VyManager user (role mapping off by default) | The env provider always has role mapping on: only `OIDC_ADMIN_GROUP` members are let in; others are refused before an account is created |
| 3 | IdP client secret | Stored in plain text in `oauth_providers` | The env provider's secret lives only in process memory, and the installer redacts it from the command list it prints |
| 4 | Provider tampering | UI or API can edit any provider | The env-managed provider cannot be created, edited, disabled or re-mapped through the API (409); a database row with the same id is ignored |
| 5 | Half-configured sign-in | n/a | Missing or invalid OIDC settings, or "no way to sign in", stop sign-in entirely (fail closed) with a log line naming the variable |
| 6 | Transport | UI served over http by the on-box installer; Secure cookies only if `BETTER_AUTH_SECURE_COOKIES=true` | Production refuses a non-https `BETTER_AUTH_URL` unless `AUTH_ALLOW_INSECURE_HTTP=true`; cookies are Secure whenever the URL is https; the installer checks this before committing anything |
| 7 | Session lifetime | 7 days, refreshed daily | 12 hours (`AUTH_SESSION_HOURS`), refreshed at most hourly |
| 8 | Auth secret | Any non-empty value | At least 32 characters in production |
| 9 | ID-token verification | If the IdP's keys could not be fetched, unverified claims were trusted (fail open) | Fails closed: no verified signature, no grants (`VYMANAGER_SSO_REQUIRE_JWT_VERIFY=0` to opt out) |
| 10 | Security headers | `X-Frame-Options`, `frame-ancestors`, `nosniff`, `Referrer-Policy` | Adds a Content-Security-Policy (no third-party origins, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`), `Cross-Origin-Opener-Policy: same-origin`, a restrictive `Permissions-Policy`, and HSTS over TLS |
| 11 | VyManager TOTP gate with OAuth only | Could force TOTP enrollment, which needs a password: a lockout | Off when password sign-in is off; the YubiKey passkey at the IdP is the strong factor |

Tests: `frontend/src/lib/auth-env.test.ts` (15 cases, part of `npm run lint`
and `npm run build`), the updated `backend/tests/test_sso_jwt_verify.py`, and
`backend/tests/test_sso_reconcile.py`, which now checks both modes: with
verification opted out, forged body claims are still ignored; under the
default, an unsigned planted id_token mints no grants at all.
Full runs against Postgres 16, as in CI: backend 34,288 passed; all 61
security tests ran with none skipped; frontend lint chain passes.

## Checked and already sound upstream

- Password sign-in is rate-limited per client address and fails closed when
  the client address is unknown.
- Sign-up is closed after the first user and fails closed if the backend
  cannot confirm that.
- Restore onto an empty system (no users) is disabled unless
  `VYMANAGER_ALLOW_EMPTY_RESTORE` is set. Never set it.
- Internal frontend → backend calls use a constant-time compared shared
  secret and fail closed when it is unset.
- Both container images run as uid 1000, not root.
- The backend's CORS allows only the configured frontend origin.
- Dependencies: `npm audit --omit=dev` reports 0 vulnerabilities; `pip-audit`
  on `backend/requirements.txt` reports none (December 14, 2026).

## Remaining risks and what to do about them

1. **The installer opens ports but writes no firewall rules.** It forwards
   the UI port and port 8000 (API WebSocket) on the interface you choose.
   Allow both only from your LAN and WireGuard interfaces, never the WAN. Put
   the router's own HTTPS API and SSH behind the same rule.
2. **Port 8000 serves the backend directly.** Every endpoint there still
   checks the session, but it is a second door. Reach it only through the
   TLS reverse proxy (`VYMANAGER_PUBLIC_WS_URL=wss://…`) and firewall the
   plain port to the proxy host.
3. **Removing someone from the admin group does not end their open
   session.** Their next sign-in is refused, but a live session lasts up to
   `AUTH_SESSION_HOURS`. To cut access now, delete that user's rows from the
   `sessions` table, or rotate `BETTER_AUTH_SECRET` to sign everyone out.
4. **The CSP allows inline scripts and styles.** Next.js needs them without
   per-request nonces. The policy still blocks every third-party origin,
   plugins and base-tag tricks.
5. **Secrets live in the VyOS config.** The installer stores the database
   password, auth secret, router API key and now the OIDC client secret as
   container environment in the router config. Treat config backups as
   secret.
6. **The web console is an SSH shell on the router.** It logs in as the
   configured SSH user (default `vyos`, which can change the whole router).
   It is admin-only, and only admins can sign in here, but a stolen session
   is full control. Short
   sessions and HTTPS are the mitigations; keep the console away from shared
   machines.
7. **No break-glass inside VyManager.** If Pocket ID is down, use WireGuard,
   SSH and the VyOS CLI. Test that path before you need it, and register two
   YubiKeys.
