# Feature: Session Redirect (`session-redirect`)

## Sub-features

- Public root branching (`web/src/routes/index.tsx`): unauthenticated `GET /` serves the public Kora Landing page (`HTTP 200`, `data-slot="landing-page"`), while authenticated `GET /` renders `AuthenticatedLayout` on SSR and routes directly into `/paths/$pathId` (or `EmptyPaths` when 0 active Paths exist).
- Pathless `_app` layout guard (`web/src/routes/_app.tsx`) checking `authSessionQueryOptions` in `beforeLoad` and redirecting unauthenticated requests for protected routes (`/new`, `/settings`, `/paths/<id>`) to `/login?redirect=...`.

## How to get to it (user POV)

1. Clear cookies (or use a private window) and navigate to `http://localhost:3001/` — the public Kora Landing page loads immediately (`HTTP 200`).
2. Navigate while signed out to `http://localhost:3001/new`, `http://localhost:3001/settings`, or `http://localhost:3001/paths/<id>` — `_app` detects no active Better Auth session and redirects to `http://localhost:3001/login?redirect=...`.
3. Sign in and navigate to `http://localhost:3001/` — Kora routes directly into your active Path (`/paths/$pathId`) instead of showing the Landing page.

## Driving it with verify.sh

```bash
.agents/skills/verify-kora/scripts/verify.sh drive session-redirect
```

Artifacts written to `$EVIDENCE_DIR/<UTC>-session-redirect/`:
- `root-unauth.txt` and `root-unauth.html`: Unauthenticated `GET /` status (`200`) and Landing HTML (`data-slot="landing-page"`).
- `protected-redirects.txt`: Unauthenticated `GET /new`, `GET /settings`, and `GET /paths/sample-path-id` status (`3xx`) and `Location` target containing `/login` and `redirect=`.
- `root-auth.txt` and `root-auth.html`: Authenticated founding Learner `GET /` status (`200`) serving the authenticated shell (without `data-slot="landing-page"`).
- When Chrome/Chromium is available: `browser-redirect.json` proving authenticated `/` navigates straight to `/paths/<id>` and unauthenticated `/settings` lands on `/login?redirect=...`.

## Gotchas

- Do not pass `-L` to `curl` when inspecting protected route redirects manually, or `curl` will follow the 307/302 and hide the redirect status/target.
- `beforeLoad` in `index.tsx` and `_app.tsx` queries `http://localhost:9999/api/auth/get-session` on the server; always confirm `api/` is healthy with `verify.sh doctor` first.
