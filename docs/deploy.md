# Deploy Kora to Coolify and PostgreSQL

> [!NOTE]
> This runbook documents the self-hosted **Coolify + PostgreSQL 17** deployment architecture decided in [ADR-0005](./adr/0005-coolify-docker-compose-and-postgres.md).

This guide covers the one-time production setup for **Kora** on your own `linux/amd64` Virtual Machine running **Coolify v4+** and **PostgreSQL 17**, the one-time Coolify & GHCR repository rebrand cutover, plus ongoing deploys and rollbacks.

The result is a same-origin HTTPS web application on your custom domain that syncs your **Paths**, **Steps**, **Notes**, **Quizzes**, **Chapter Summaries**, **XP**, **Badges**, and weekly **Streaks** across desktop and mobile.

## Prerequisites

- An `x86_64` (`linux/amd64`) VM running **Coolify v4+** with Docker Engine and Docker Compose v2.25+
- A custom domain (e.g., `kora.example.com`) with DNS `A` / `AAAA` records pointing to the VM's public IP
- A GitHub Personal Access Token (classic or fine-grained) with `read:packages` scope to pull private GHCR images on the VM
- A Google Gemini API key (`GOOGLE_GENERATIVE_AI_API_KEY`) for **Intake**, **Draft Path**, **Study Guide**, **Tutor**, **Quiz**, and **Chapter Summary** generation
- Repository admin access on `Guiguerreiro39/kora` to add GitHub Actions secrets

Do not commit tokens, passwords, or `.env` files.

## One-time setup

### 1. Authenticate the VM to GHCR

`Guiguerreiro39/kora` is a private repository, so `ghcr.io/guiguerreiro39/kora-api` and `ghcr.io/guiguerreiro39/kora-web` are private container images.

SSH into the Coolify VM and log Docker in to GHCR once using your GitHub username and a PAT with `read:packages`:

```sh
echo "<github-pat-with-read-packages>" | docker login ghcr.io -u Guiguerreiro39 --password-stdin
```

### 2. Create a standalone PostgreSQL 17 database in Coolify

In the Coolify dashboard, inside your project and environment:

1. Select **+ New** -> **Database** -> **PostgreSQL** and choose **PostgreSQL 17** (`postgres:17-alpine`).
2. Start the database and enable **Scheduled Backups** to S3-compatible object storage in the database's **Backups** tab.
3. Keep the database **not** publicly exposed (`Make it publicly available` unchecked).
4. Copy the **Internal Database URL** shown by Coolify (for example, `postgresql://<user>:<password>@<postgres-container-name>:5432/<db>`).

### 3. Create the Coolify Docker Compose resource

In the same Coolify project and environment:

1. Select **+ New** -> **Private Repository** (via your connected GitHub App or deploy key) and choose `Guiguerreiro39/kora`, branch `main`.
2. Set **Build Pack** to **Docker Compose**.
3. Set **Base Directory** to `/` and **Docker Compose Location** to `/docker-compose.coolify.yml`.
4. Under **Network** / **Advanced** settings for the Compose application, enable **Connect to Predefined Network** so `migrate` and `api` can resolve the standalone PostgreSQL 17 container by its internal Coolify Docker hostname.
5. In the service list parsed from `docker-compose.coolify.yml`:
   - **`web`**: assign your public HTTPS domain (`https://<domain>`) mapped to container port `3000`. Coolify's built-in proxy (Traefik/Caddy) provisions Let's Encrypt TLS automatically.
   - **`api`**: leave **Domains** empty and expose **no** host ports. `web` reverse-proxies `/api/*` internally to `http://api:9999`.
   - **`migrate`**: one-shot init container (`restart: "no"`, `exclude_from_hc: true`). Assign no domains or ports.

> [!TIP]
> If your Coolify Traefik or Caddy configuration enforces custom proxy read timeouts or response buffering, ensure upstream read timeouts are at least **120 seconds** (for `POST /api/v1/intakes/:id/generate`) and proxy buffering stays disabled for `text/event-stream` SSE routes (**Intake** chat, **Study Guide** streaming, **Tutor** streaming, and **Chapter Summary** streaming).

### 4. Configure environment variables and secrets

Generate a 32+ byte Better Auth secret locally:

```sh
openssl rand -base64 32
```

Set the environment variables in Coolify on the `kora` Compose resource:

| Service(s) | Name | Kind | Value / Notes |
|---|---|---|---|
| `migrate`, `api` | `DATABASE_URL` | Coolify secret | Internal PostgreSQL 17 URI (`postgresql://...`) |
| `migrate`, `api` | `BETTER_AUTH_SECRET` | Coolify secret | 32+ random bytes from `openssl rand -base64 32` |
| `migrate`, `api` | `BETTER_AUTH_URL` | Coolify env | Public origin, e.g. `https://kora.example.com` |
| `migrate`, `api` | `CORS_ORIGINS` | Coolify env | Public origin, e.g. `https://kora.example.com` |
| `migrate`, `api` | `TRUST_PROXY` | Coolify env | `true` (default in `docker-compose.coolify.yml`) |
| `migrate`, `api` | `RATE_LIMIT_ENABLED` | Coolify env | `true` (default in `docker-compose.coolify.yml`) |
| `migrate`, `api` | `GOOGLE_GENERATIVE_AI_API_KEY` | Coolify secret | Google Gemini API key |
| `migrate`, `api` | `AI_MODEL_FAST` | Coolify env (optional) | Defaults to `gemini-3.5-flash-lite` (used for **Intake** chat, **Tutor**, and **Chapter Summaries**) |
| `migrate`, `api` | `AI_MODEL_STRONG` | Coolify env (optional) | Defaults to `gemini-4-hydrogen` (used for **Draft Path**, **Study Guide**, and **Quiz** generation) |
| `migrate`, `api` | `AI_QUOTA_INTAKE_CHAT_LIMIT` | Coolify env (optional) | Defaults to `60` **Intake** chat turns per rolling window |
| `migrate`, `api` | `AI_QUOTA_STUDY_GUIDE_LIMIT` | Coolify env (optional) | Defaults to `30` **Study Guide** generations per rolling window |
| `migrate`, `api` | `AI_QUOTA_STEP_TUTOR_LIMIT` | Coolify env (optional) | Defaults to `100` **Tutor** messages per rolling window |
| `migrate`, `api` | `INVITE_CODE` | Coolify secret | Optional invite code to gate new **Learner** sign-ups |
| `migrate` only | `LEARNER_EMAIL` | Coolify secret (initial) | Founding **Learner** email; removable after first deploy |
| `migrate` only | `SEED_LEARNER_EMAIL` | Coolify secret (optional) | Overrides `LEARNER_EMAIL` as the founding **Learner** |
| `migrate` only | `LEARNER_PASSWORD` | Coolify secret (initial) | 12+ characters; removable after first deploy |
| `migrate`, `api` | `API_IMAGE_TAG` | Coolify env (optional) | Defaults to `latest`; pin to a version tag to roll back |
| `web` | `WEB_IMAGE_TAG` | Coolify env (optional) | Defaults to `latest`; pin to a version tag to roll back |
| `web` | `API_INTERNAL_URL` | Compose env | `http://api:9999` (set in `docker-compose.coolify.yml`) |

Templates for local reference live in [api/.env.example](../api/.env.example) and [web/.env.example](../web/.env.example). Never set `AI_MODE=fake` in production — `api` rejects it at boot when `NODE_ENV=production`.

### 5. Configure the Coolify deploy webhook in GitHub Actions

1. In Coolify, go to **Settings** -> **Advanced** and enable **API Access**.
2. Go to **Keys & Tokens** -> **API Tokens**, create a token scoped strictly with the **`deploy`** permission, and copy it.
3. Open your `kora` Compose resource in Coolify, go to **Webhooks**, and copy the **Deploy Webhook URL** (typically `https://<coolify-host>/api/v1/deploy?uuid=<resource-uuid>&force=false`).
4. In GitHub (`Guiguerreiro39/kora` -> **Settings** -> **Secrets and variables** -> **Actions**), add two repository secrets:
   - `COOLIFY_WEBHOOK_URL`: the copied Coolify deploy webhook URL
   - `COOLIFY_TOKEN`: the deploy-scoped Coolify API token

> [!IMPORTANT]
> Coolify deploy webhooks require HTTP **`POST`** with `Authorization: Bearer <COOLIFY_TOKEN>` (`GET` returns `405`). `docker-compose.coolify.yml` sets `pull_policy: always` so each triggered deploy pulls the freshly pushed `:latest` GHCR images before restarting containers.

If either `COOLIFY_WEBHOOK_URL` or `COOLIFY_TOKEN` is missing, `.github/workflows/deploy.yml` logs a notice and exits `0` without failing CI.

### 6. Publish initial images and run the first deploy

1. In GitHub, open **Actions** -> **Release** -> **Run workflow** (with **ref** set to `main`) to build and push the initial `linux/amd64` `kora-api` and `kora-web` images to GHCR.
2. Trigger the first deploy either from Coolify (**Deploy**) or via **Actions** -> **Deploy** -> **Run workflow**.

On startup, `migrate` runs `node dist/src/infra/db/migrate.js && node dist/src/infra/db/seed.js --if-configured` before `api` boots and before `web` routes traffic.

## One-Time Coolify & GHCR Cutover

If migrating an existing live deployment from the legacy `Guiguerreiro39/security-path` repository and image names to **Kora**, perform these one-time operator steps after merging the rebrand to `main`:

1. **Rename the GitHub repository:**
   In GitHub, open **Settings** -> **General** -> **Repository name** and rename `Guiguerreiro39/security-path` to `Guiguerreiro39/kora`.
2. **Update local git remotes:**
   Update `origin` on each local clone:

   ```sh
   git remote set-url origin git@github.com:Guiguerreiro39/kora.git
   ```

   (Or use `https://github.com/Guiguerreiro39/kora.git` if cloning over HTTPS.)
3. **Publish and verify GHCR packages:**
   - Run **Actions** -> **Release** -> **Run workflow** (with **ref** set to `main`) to publish the new `ghcr.io/guiguerreiro39/kora-api` and `ghcr.io/guiguerreiro39/kora-web` images.
   - In GitHub **Packages**, confirm `kora-api` and `kora-web` are linked to `Guiguerreiro39/kora` with **Private** visibility (matching the private repository) so the Coolify VM's `read:packages` PAT can pull both images. If using a fine-grained PAT scoped to specific repositories, verify it covers `Guiguerreiro39/kora` (or re-run `docker login ghcr.io` on the VM with an updated PAT).
4. **Update Coolify's Compose resource & images:**
   - In Coolify, open the Compose application and update its connected Git repository source to `Guiguerreiro39/kora` (and rename the Coolify resource from the legacy name to `kora` if desired).
   - Confirm `/docker-compose.coolify.yml` resolves `ghcr.io/guiguerreiro39/kora-api:${API_IMAGE_TAG:-latest}` and `ghcr.io/guiguerreiro39/kora-web:${WEB_IMAGE_TAG:-latest}` (and clear any pinned `API_IMAGE_TAG` / `WEB_IMAGE_TAG` overrides pointing at legacy tags).
   - Trigger **Deploy** in Coolify (or run **Actions** -> **Deploy** -> **Run workflow**), verify `migrate`, `api`, and `web` come up healthy, and run the smoke test below.
   - Once verified, optionally delete the legacy GHCR packages after confirming no rollback to old tags is needed.

## Post-first-deploy cleanup and verification

### Remove one-time seed credentials

Once the first deploy succeeds and the founding **Learner** and Application Security **Path** are seeded, delete `LEARNER_EMAIL` (`SEED_LEARNER_EMAIL`) and `LEARNER_PASSWORD` from Coolify's environment variables. Subsequent deploys run `migrate.js` and cleanly skip `seed.js --if-configured` with exit `0`.

### Smoke-test the live deployment

1. Open `https://<your-domain>/`. Confirm valid TLS and clean page load.
2. Sign in with the founding **Learner** account and confirm the seeded **Application Security** **Path** loads cleanly.
3. Confirm `api` is not directly reachable on the public internet and unauthenticated requests through `web`'s proxy fail with `401`:

```sh
curl -i https://<your-domain>/api/v1/paths
```

4. Test **Intake** chat and **Chapter Summary** generation to confirm `text/event-stream` SSE streaming flows cleanly through Coolify's reverse proxy, and verify desktop + phone sync via refetch on focus.

## Releases, rollbacks, and backups

### Normal release flow

1. Merge changes to `main`.
2. `release-please` opens or updates the release PR for `api` and/or `web`.
3. Merging the release PR causes `.github/workflows/release.yml` to build and push versioned (`X.Y.Z`, `api-vX.Y.Z` / `web-vX.Y.Z`) and `:latest` `linux/amd64` images to GHCR, then invoke `.github/workflows/deploy.yml` (`POST` to Coolify's deploy webhook).

### Manual rollback

To roll back `api` or `web` to a known-good release:

1. Set `API_IMAGE_TAG` and/or `WEB_IMAGE_TAG` in Coolify environment variables to the desired semver tag (e.g., `1.8.0` or `0.1.9`).
2. Redeploy the Compose stack in Coolify (or run **Actions** -> **Deploy**).
3. Remove the pinned tag override once forward releases resume on `:latest`.

### Backups and restore drills

Coolify's standalone PostgreSQL 17 resource handles scheduled S3 dumps independently of application redeploys. Periodically verify a restore from an S3 snapshot into a disposable PostgreSQL 17 database or local container (`pg_restore`) so backups are proven recoverable before an incident.
