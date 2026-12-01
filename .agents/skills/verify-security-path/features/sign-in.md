# Feature: Sign in (`sign-in`)

## Sub-features

- Credential sign-in via `POST http://localhost:3001/api/auth/sign-in/email` proxied by Vite (`web/vite.config.ts`) to Hono + Better Auth on `:9999`.
- `HttpOnly`, `SameSite=Lax` session cookie issuance (`better-auth.session_token`) under `CORS_ORIGINS=http://localhost:3001`.
- Authenticated SSR rendering of `GET http://localhost:3001/` (`web/src/routes/_app/index.tsx`) forwarding the incoming `Cookie` header via `fetchAuthSession` (`createIsomorphicFn`).
- Direct API profile verification against `GET http://localhost:9999/api/v1/me` using the same session cookie.
- Negative auth checks: wrong-password sign-in returns HTTP 401 and public sign-up (`POST http://localhost:3001/api/auth/sign-up/email`) returns HTTP 4xx.

## How to get to it (user POV)

1. Navigate to `http://localhost:3001/login`.
2. Enter the seeded Learner from `api/src/infra/db/seed.ts` (defaults: `learner@example.com` / `verify-only-learner-password`, name `Learner`; override via `VERIFY_LEARNER_EMAIL` and `VERIFY_LEARNER_PASSWORD`).
3. Submit **Sign In** and verify navigation to `/` showing the signed-in Learner's name (`Learner`) and email (`learner@example.com`).

## Driving it with verify.sh

```bash
.agents/skills/verify-security-path/scripts/verify.sh drive sign-in
```

Artifacts written to `$EVIDENCE_DIR/<UTC>-sign-in/`:
- `sign-in.json`: Response body from `POST http://localhost:3001/api/auth/sign-in/email` (asserted HTTP 200, with `"token"` redacted to `"<redacted>"`).
- `dashboard.html`: SSR HTML from `GET http://localhost:3001/` with the cookie jar (asserted HTTP 200 and contains the Learner email or `Learner`).
- `me.json`: JSON response from `GET http://localhost:9999/api/v1/me` with the cookie jar (asserted HTTP 200 and contains the Learner email).
- `sign-in-wrong-password.json`: Response body from `POST http://localhost:3001/api/auth/sign-in/email` with the Learner email and a wrong password (asserted HTTP 401).
- `sign-up.json`: Response body from `POST http://localhost:3001/api/auth/sign-up/email` (asserted HTTP 4xx, confirming public sign-up is disabled).

The curl cookie jar is stored in `$STATE_DIR/cookies.txt` (never in `$EVIDENCE_DIR`, never printed, and deleted by `verify.sh cleanup`).

## Gotchas

- Better Auth validates the `Origin` header against `trustedOrigins` (`CORS_ORIGINS` + `BETTER_AUTH_URL`). Always include `-H "Origin: http://localhost:3001"` on `POST /api/auth/sign-in/email` and `POST /api/auth/sign-up/email` or Better Auth will reject the request with `403`.
- Cookies are domain-scoped to `localhost` (not port-scoped) and non-`Secure` in `NODE_ENV=development` (`http://localhost:9999`), allowing `curl -b "$STATE_DIR/cookies.txt"` to authenticate against both `:3001` and `:9999`.
- Never write live session credentials into `$EVIDENCE_DIR` or print `$STATE_DIR/cookies.txt` / `Set-Cookie` headers in command output, logs, or PR comments.
