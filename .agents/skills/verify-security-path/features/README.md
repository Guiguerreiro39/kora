# Security Path Verification Features

Index of runtime feature flows driven by `.agents/skills/verify-security-path/scripts/verify.sh`.

| Feature                              | Command                         | What it proves                                                                      |
| :----------------------------------- | :------------------------------ | :---------------------------------------------------------------------------------- |
| [login-page](./login-page.md)        | `verify.sh drive login-page`    | `/login` SSR renders `Sign In` and hydrated DOM exposes email/password inputs       |
| [session-redirect](./session-redirect.md) | `verify.sh drive session-redirect` | Unauthenticated `GET /` redirects to `/login` (or renders `Sign In` inline)         |
| [sign-in](./sign-in.md)              | `verify.sh drive sign-in`       | Credential sign-in sets session cookie, unlocks SSR `/`, and authenticates `/api/v1/me` |

## Seeded Learner

Created by `api/src/infra/db/seed.ts` from `LEARNER_EMAIL` and `LEARNER_PASSWORD` during `verify.sh launch` (override via `VERIFY_LEARNER_EMAIL` and `VERIFY_LEARNER_PASSWORD`):

| Email                 | Password                       | Name    |
| :-------------------- | :----------------------------- | :------ |
| `learner@example.com` | `verify-only-learner-password` | Learner |
