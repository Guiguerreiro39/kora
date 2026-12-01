# Security Path Verification Features

Index of runtime feature flows driven by `.agents/skills/verify-security-path/scripts/verify.sh`.

| Feature                              | Command                         | What it proves                                                                      |
| :----------------------------------- | :------------------------------ | :---------------------------------------------------------------------------------- |
| [login-page](./login-page.md)        | `verify.sh drive login-page`    | `/login` SSR renders `Sign In` and hydrated DOM exposes email/password inputs       |
| [session-redirect](./session-redirect.md) | `verify.sh drive session-redirect` | Unauthenticated `GET /` redirects to `/login` (or renders `Sign In` inline)         |
| [sign-in](./sign-in.md)              | `verify.sh drive sign-in`       | Credential sign-in sets session cookie, unlocks SSR `/`, and authenticates `/api/v1/me` |

## Seeded Accounts

Created by `api/src/infra/db/seed.ts` (`DEFAULT_SEED_USERS`) during `verify.sh launch`:

| Email               | Password            | Name       | Role  |
| :------------------ | :------------------ | :--------- | :---- |
| `admin@example.com` | `AdminPassword123!` | Seed Admin | admin |
| `user@example.com`  | `UserPassword123!`  | Seed User  | user  |
