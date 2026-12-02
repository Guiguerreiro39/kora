# Deploy to Fly.io and Turso

This guide is the one-time production setup for security-path, and the steps you repeat when a release should go live. Forge ships the config in this repository. You create the accounts, apps, database, and secrets, and you run the first deploy.

The result is an HTTPS site that you can open on a laptop and a phone, with the same progress on both.

## Prerequisites

- A [Fly.io](https://fly.io) account and the `fly` CLI
- A [Turso](https://turso.tech) account and the `turso` CLI
- Permission to add a GitHub Actions secret on `Guiguerreiro39/security-path`

Do not commit tokens, passwords, or a `.env` file.

## One-time setup

### 1. Create the Fly apps

App names are global. If `security-path-api` or `security-path-web` is already taken, pick another name and update `api/fly.toml`, `web/fly.toml`, and `API_INTERNAL_URL` before you deploy.

```sh
fly auth login
fly apps create security-path-api
fly apps create security-path-web
```

`security-path-api` must stay off the public internet. After you create it, list its addresses:

```sh
fly ips list -a security-path-api
```

If the api has a public IPv4 or IPv6 address, release it. The web app reaches the api at `security-path-api.internal:9999` on Fly's private network. Do not add an `[http_service]` block to `api/fly.toml`.

### 2. Create the Turso database

List the available Turso regions and pick the code closest to Madrid. Madrid itself may not be available. A nearby European region is fine.

```sh
turso auth login
turso db locations
turso db create security-path --location <code>
turso db show security-path --url
turso db tokens create security-path
```

The URL looks like `libsql://<db>-<org>.turso.io`. Keep the URL and the token. You will set them as Fly secrets in the next step.

### 3. Set api secrets and confirm public origins

Generate a Better Auth secret of at least 32 characters:

```sh
openssl rand -base64 32
```

Set the api secrets. Replace the placeholders with the Turso URL, the Turso token, the generated secret, and the login you will use on the site.

```sh
fly secrets set -a security-path-api \
  DATABASE_URL="libsql://<db>-<org>.turso.io" \
  DATABASE_AUTH_TOKEN="<turso-db-token>" \
  BETTER_AUTH_SECRET="<32-or-more-random-bytes>" \
  LEARNER_EMAIL="<your-email>" \
  LEARNER_PASSWORD="<12-or-more-characters>"
```

Leave `LEARNER_EMAIL` and `LEARNER_PASSWORD` set as Fly secrets for as long as you deploy the api. The seed runs in every `release_command`, and it exits 1 if either secret is missing.

`api/fly.toml` already sets `BETTER_AUTH_URL` and `CORS_ORIGINS` to `https://security-path-web.fly.dev`. If you use a different web app name or a custom domain, change those two values in `api/fly.toml` to the public origin of the web app, then deploy the api again.

The web app has no Fly secrets. `web/fly.toml` sets `API_INTERNAL_URL=http://security-path-api.internal:9999`, plus `NODE_ENV=production` and `PORT=3000`.

### 4. Add the GitHub Actions deploy token

Create an organization-scoped Fly token and store it only as the repository secret `FLY_API_TOKEN`. A deploy token is scoped to a single app, and this workflow must deploy both `security-path-api` and `security-path-web`.

```sh
fly tokens create org -x 999999h
```

Add the token in the GitHub repository under Settings, Secrets and variables, Actions, as `FLY_API_TOKEN`. Do not commit it.

The repository is private, so GHCR images are private too. The Deploy workflow logs in to GHCR with `GITHUB_TOKEN`, pulls the image on the runner, and runs `flyctl deploy --local-only --image …`. Fly then pushes that image to `registry.fly.io`. You do not need a second registry secret.

### 5. Run the first deploy

GHCR images are published automatically when release-please creates an `api` or `web` GitHub release. The first deploy usually happens before any such release, so there is no image yet.

Build and push both images from `main` without creating a release or deploying: Actions, Release, Run workflow. Leave **ref** set to `main`. The workflow tags each image with the short commit sha and with `latest`.

Then run Deploy by hand: Actions, Deploy, Run workflow. Set **app** to `both`, leave **tag** empty to use `latest`, and run it from `main`.

The workflow deploys the api first, then the web. The api `release_command` runs migrations and the Learner seed before the new api Machine starts. The workflow always passes `--ha=false`, so each app stays on one `shared-cpu-1x` Machine.

If `FLY_API_TOKEN` is missing, the workflow prints `FLY_API_TOKEN is not set. Skipping deploy.` and exits successfully. It does not call Fly.

## Env and secret names

| App | Name | Kind | Value |
|---|---|---|---|
| api | `DATABASE_URL` | Fly secret | `libsql://<db>-<org>.turso.io` |
| api | `DATABASE_AUTH_TOKEN` | Fly secret | Turso DB token |
| api | `BETTER_AUTH_SECRET` | Fly secret | 32+ random bytes |
| api | `BETTER_AUTH_URL` | fly.toml env | `https://<web host>` (public origin) |
| api | `CORS_ORIGINS` | fly.toml env | `https://<web host>` |
| api | `LEARNER_EMAIL`, `LEARNER_PASSWORD` | Fly secrets | Your login (seed only) |
| api | `NODE_ENV`, `PORT` | fly.toml env | `production`, `9999` |
| web | `API_INTERNAL_URL` | fly.toml env | `http://security-path-api.internal:9999` |
| web | `NODE_ENV`, `PORT` | fly.toml env | `production`, `3000` |
| repo | `FLY_API_TOKEN` | GitHub Actions secret | Org-scoped Fly token |

Every production key also appears, with an empty value, in `api/.env.example` and `web/.env.example`. Those files are templates. They are not used by Fly.

## How the Learner is seeded

The api image's `release_command` runs `node dist/src/infra/db/migrate.js` and then `node dist/src/infra/db/seed.js`. The seed reads `LEARNER_EMAIL` and `LEARNER_PASSWORD` from the Fly secrets. Those secrets must stay set, because the seed runs on every api deploy and exits 1 if either one is missing.

The seed is idempotent:

- If no user exists, it creates the Learner and exits 0.
- If a user with the same email already exists, it skips and exits 0. It does not change that user's password.
- If a user with a different email already exists, it exits non-zero and the deploy stops.

To change the password later, do not rely on the seed. Update the account through a supported auth flow, or replace the user in Turso, and keep the Fly secrets in sync.

## How a Roadmap change reaches production

`api/roadmap.json` is copied into the api image at build time. See [roadmap-editing.md](./roadmap-editing.md) for the edit rules.

1. Merge the change to `main`.
2. release-please opens or updates a release PR for `api` (and `web`, if that package also changed).
3. When that release PR merges, the Release workflow publishes a GitHub release, builds the image, and pushes `ghcr.io/guiguerreiro39/security-path-api` tagged with the version, the component tag (`api-v…`), and `latest`.
4. Release then calls Deploy, which ships the new api image to Fly. The `release_command` migrates the database and re-runs the idempotent seed.

You can also open Actions, Deploy, Run workflow, choose `api`, `web`, or `both`, and optionally pin a tag such as `1.2.0` or `api-v1.2.0`.

## After the first deploy

Open `https://security-path-web.fly.dev/` (or your custom host). The site should redirect to `/login` over valid TLS. Sign in with `LEARNER_EMAIL` and `LEARNER_PASSWORD`.

Confirm the api is not public and that unauthenticated progress calls fail:

```sh
curl -i https://security-path-web.fly.dev/api/v1/progress
```

Expect `401`. `POST /api/auth/sign-up/email` should return 4xx, because sign-up is disabled.

Tick a Step on the laptop, then open the site on the phone. The phone should show that Step as done after a refresh or a refetch on focus.

## Auto-stop

The web app may stop its Machine when idle and start it again on the next request. The first request after a stop can be slow.

The api is reached at `security-path-api.internal:9999`. That name does not go through Fly Proxy, so Proxy auto-stop would not wake the api. This repo leaves auto-stop off on the api on purpose. If you later switch the web app to a Flycast address and add a private service to the api, you can enable auto-stop there. Do not put a public `[http_service]` on the api.
