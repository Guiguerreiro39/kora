# Feature: Session Redirect (`session-redirect`)

## Sub-features

- Pathless `_app` layout guard (`web/src/routes/_app.tsx`) checking `authSessionQueryOptions` in `beforeLoad`.
- Unauthenticated redirect from `/` to `/login?redirect=/` (HTTP 3xx `Location` header, or HTTP 200 SSR HTML containing `Sign In` if rendered inline).

## How to get to it (user POV)

1. Clear cookies (or use a private window) and navigate to `http://localhost:3001/`.
2. The `_app` guard detects no active Better Auth session and routes you to `http://localhost:3001/login?redirect=%2F`.

## Driving it with verify.sh

```bash
.agents/skills/verify-security-path/scripts/verify.sh drive session-redirect
```

Artifacts written to `$EVIDENCE_DIR/<UTC>-session-redirect/`:
- `result.txt`: `<http_code> <redirect_url>` captured from `curl` without `-L` against `http://localhost:3001/`.
- `root.html`: Raw response body from `GET /`.
- `analysis.txt`: Records `http_code`, `redirect_url`, and `contains_sign_in` (`true`/`false`).

Passes when either `http_code` is `3xx` pointing to `/login` or `http_code` is `200` and `root.html` contains `Sign In`.

## Gotchas

- Do not pass `-L` to `curl` when inspecting the redirect manually, or `curl` will follow the 307/302 and hide the redirect status/target.
- `beforeLoad` in `_app.tsx` queries `http://localhost:9999/api/auth/get-session` on the server; if `api/` is not running, the session resolves as `null` and still redirects to `/login`, so run `verify.sh doctor` first to prove the API is actually up.
