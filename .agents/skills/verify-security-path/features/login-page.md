# Feature: Login Page (`login-page`)

## Sub-features

- Public SSR rendering of `/login` (`web/src/routes/login.tsx`) without requiring an active session.
- `SignInForm` (`web/src/features/auth/ui/sign-in-form.tsx`) rendering the `"Sign In"` heading and controlled inputs with `name="email"` and `name="password"`.
- Headless browser render verification (screenshot + hydrated DOM dump) when `google-chrome` or `chromium` is available on `PATH`.

## How to get to it (user POV)

1. Open `http://localhost:3001/login` in a browser while signed out.
2. Observe the `Sign In` heading, `Email` (`name="email"`) and `Password` (`name="password"`) fields, and the `Sign In` submit button.

## Driving it with verify.sh

```bash
.agents/skills/verify-security-path/scripts/verify.sh drive login-page
```

Artifacts written to `$EVIDENCE_DIR/<UTC>-login-page/`:
- `headers.txt` and `login.html` from `curl -sS -D headers.txt http://localhost:3001/login` (asserted to contain `Sign In`).
- When Chrome/Chromium is present on `PATH`: `login.png` (`1280x900` headless screenshot) and `login.dom.html` (asserted to contain `name="email"` and `name="password"`).

## Gotchas

- `login.tsx` runs `authSessionQueryOptions` in `beforeLoad`; if `api/` on `:9999` is down, the session fetch fails cleanly to `null`, but always confirm health with `verify.sh doctor` first.
- Headless browser capture is skipped with a note if neither `google-chrome` nor `chromium` is on `PATH`; `login.html` is still fetched and asserted.
- If the browser already holds a valid session cookie, `/login` redirects to `/` instead of rendering the form.
