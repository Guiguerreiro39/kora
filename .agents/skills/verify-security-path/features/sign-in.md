# Feature: Sign In (`sign-in`)

## Sub-features

- Credential sign-in via `POST http://localhost:3001/api/auth/sign-in/email` proxied by Vite (`web/vite.config.ts`) to Hono + Better Auth on `:9999`.
- `HttpOnly`, `SameSite=Lax` session cookie issuance (`better-auth.session_token`) under `CORS_ORIGINS=http://localhost:3001`.
- Authenticated SSR rendering of `GET http://localhost:3001/` (`web/src/routes/_app/index.tsx`) forwarding the incoming `Cookie` header via `fetchAuthSession` (`createIsomorphicFn`).
- Direct API profile verification against `GET http://localhost:9999/api/v1/me` using the same session cookie.

## How to get to it (user POV)

1. Navigate to `http://localhost:3001/login`.
2. Enter a seeded account from `api/src/infra/db/seed.ts`:
   - Standard user: `user@example.com` / `UserPassword123!` (`Seed User`, role `user`)
   - Admin user: `admin@example.com` / `AdminPassword123!` (`Seed Admin`, role `admin`)
3. Submit **Sign In** and verify navigation to `/` showing the signed-in user's name (`Seed User`), email (`user@example.com`), and role (`user`).

## Driving it with verify.sh

```bash
.agents/skills/verify-security-path/scripts/verify.sh drive sign-in
```

Artifacts written to `$EVIDENCE_DIR/<UTC>-sign-in/`:
- `sign-in.json`: Response body from `POST http://localhost:3001/api/auth/sign-in/email` (asserted HTTP 200, with `"token"` redacted to `"<redacted>"`).
- `dashboard.html`: SSR HTML from `GET http://localhost:3001/` with the cookie jar (asserted HTTP 200 and contains `user@example.com` or `Seed User`).
- `me.json`: JSON response from `GET http://localhost:9999/api/v1/me` with the cookie jar (asserted HTTP 200 and contains `user@example.com`).

The curl cookie jar is stored in `$STATE_DIR/cookies.txt` (never in `$EVIDENCE_DIR`, never printed, and deleted by `verify.sh cleanup`).

## Gotchas

- Better Auth validates the `Origin` header against `trustedOrigins` (`CORS_ORIGINS` + `BETTER_AUTH_URL`). Always include `-H "Origin: http://localhost:3001"` on `POST /api/auth/sign-in/email` or Better Auth will reject the request with `403`.
- Cookies are domain-scoped to `localhost` (not port-scoped) and non-`Secure` in `NODE_ENV=development` (`http://localhost:9999`), allowing `curl -b "$STATE_DIR/cookies.txt"` to authenticate against both `:3001` and `:9999`.
- Never write live session credentials into `$EVIDENCE_DIR` or print `$STATE_DIR/cookies.txt` / `Set-Cookie` headers in command output, logs, or PR comments.
