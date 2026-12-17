# Feature: Login Page (`login-page`)

## Sub-features

- Public SSR rendering of `/login` (`web/src/routes/login.tsx`) and `/signup` (`web/src/routes/signup.tsx`) without requiring an active session, emitting Dark-default root document attributes (`data-theme="dark"`, `theme-color="#0a0a0a"`, `color-scheme="dark"`), the shared `DraftingFrame` card (`data-slot="drafting-frame"`), and the inline `<head>` `kora:appearance` no-FOUC script from `__root.tsx`.
- `SignInForm` (`web/src/features/auth/ui/sign-in-form.tsx`) rendering the `"Sign in"` heading, controlled inputs with `name="email"` and `name="password"`, and the `Show password` visibility toggle (`PasswordInput`).
- Headless browser render verification (screenshot + hydrated DOM dump) when `google-chrome` or `chromium` is available on `PATH` (or `/Applications/Google Chrome.app` on macOS).

## How to get to it (user POV)

1. Open `http://localhost:3001/login` in a browser while signed out.
2. Observe the `Sign in` heading, `Email` (`name="email"`) and `Password` (`name="password"`) fields, and the `Sign in` submit button.

## Driving it with verify.sh

```bash
.agents/skills/verify-kora/scripts/verify.sh drive login-page
```

Artifacts written to `$EVIDENCE_DIR/<UTC>-login-page/`:
- `headers.txt` and `login.html` from `curl -sS -D headers.txt http://localhost:3001/login` (asserted to contain `Sign in`, `kora:appearance`, `data-theme="dark"`, `theme-color="#0a0a0a"`, `color-scheme="dark"`, and `data-slot="drafting-frame"`), plus `signup.html` from `GET /signup` (asserted to contain `Create account` and `data-slot="drafting-frame"`).
- When Chrome/Chromium is present: `login.png` (`1280x900` headless screenshot) and `login.dom.html` (asserted to contain `name="email"`, `name="password"`, and `Show password`).

## Gotchas

- `login.tsx` runs `authSessionQueryOptions` in `beforeLoad`; if `api/` on `:9999` is down, the session fetch fails cleanly to `null`, but always confirm health with `verify.sh doctor` first.
- Headless browser capture is skipped with a note if neither `google-chrome` nor `chromium` is on `PATH`; `login.html` is still fetched and asserted.
- If the browser already holds a valid session cookie, `/login` redirects to `/` instead of rendering the form.
