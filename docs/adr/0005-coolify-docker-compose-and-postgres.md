---
status: accepted
---

# Self-hosted Coolify Docker Compose hosting and PostgreSQL 17 cutover

Kora migrates production hosting and persistence off Fly.io and Turso/libSQL onto a self-hosted `linux/amd64` Virtual Machine running **Coolify v4+** and a standalone Coolify-managed **PostgreSQL 17** database (tracked in #80, #82, and #83). Production runs from a single root Compose stack (`docker-compose.coolify.yml`) pulling pre-built GHCR images (`:latest` by default with `pull_policy: always`, overridable via `API_IMAGE_TAG` and `WEB_IMAGE_TAG`), an internal `api` container reached by `web` over Docker networking at `http://api:9999`, a one-shot `migrate` init service (`exclude_from_hc: true`) running migrations and optional founding **Learner** seeding (`seed.js --if-configured`), and public HTTPS terminated on `web:3000` by Coolify's built-in proxy (Traefik/Caddy) with `TRUST_PROXY=true` on `api`.

## ADR Updates and Supersessions

- _Supersedes the Fly.io + Turso hosting decision in [docs/architecture.md](../architecture.md)_ (and #20) in favor of self-hosted Coolify + PostgreSQL 17.
- _Reopens and supersedes the libSQL/SQLite persistence choice in [api/docs/adr/0003-database-portability-and-migrations.md](../../api/docs/adr/0003-database-portability-and-migrations.md)_, executing the clean one-time PostgreSQL cutover inside `api/src/infra/db/` that ADR-0003 explicitly anticipated.
- _Amends [api/docs/adr/0012-ci-containerization-and-compose.md](../../api/docs/adr/0012-ci-containerization-and-compose.md)_ for PostgreSQL 17 Compose topologies (`api/docker-compose.yml`, `docker-compose.e2e.yml`), Coolify production Compose (`docker-compose.coolify.yml`), and removing the unused `/data` SQLite directory from `api/Dockerfile`.

## Considered Options

- **Keep local SQLite on a Docker volume (`file:/data/kora.db`) or self-hosted `sqld` (`libsql`)**: Rejected because Coolify's built-in scheduled S3 backups and database management target first-class database resources such as PostgreSQL, whereas single-file SQLite or `sqld` complicates backup consistency and upgrade management.
- **Bundle PostgreSQL directly inside `docker-compose.coolify.yml` instead of a standalone Coolify database resource**: Rejected because a standalone Coolify PostgreSQL 17 resource provides UI-managed scheduled S3 backups, independent restarts/upgrades decoupled from app deploys, and clean separation over Coolify's shared Docker network.
- **Run `pnpm test` against a Dockerized Postgres container instead of `@electric-sql/pglite` or run VM-side `docker build` in Coolify**: Rejected because pairing `pg` (`drizzle-orm/node-postgres`) at runtime with dev-only `@electric-sql/pglite` (`drizzle-orm/pglite`) keeps parallel `:memory:` unit tests fast with zero Docker setup while Compose/E2E runs against real PostgreSQL 17; likewise, pulling GHCR images built in GitHub Actions keeps release-please tags intact and avoids heavy Node/Vite builds on the VM.
- **Pin exact immutable tags via the Coolify REST API on every release**: Rejected in favor of `pull_policy: always` on `:latest` plus a simple authenticated HTTP `POST` deploy webhook in `.github/workflows/deploy.yml`, keeping CI minimal while retaining manual tag overrides (`API_IMAGE_TAG` / `WEB_IMAGE_TAG`) for rollbacks.

## Consequences

- **Clean-slate database cutover (#82)**: No Turso data is migrated; `api/src/infra/db/` adopts `pg` + dev-only `@electric-sql/pglite`, idiomatic PostgreSQL columns (`timestamptz`, native `boolean`, `text` UUIDv4 PKs, `text({ enum })`), `db.transaction()` instead of SQLite `db.batch()`, a fresh `0000` PostgreSQL baseline migration, and retires `DATABASE_AUTH_TOKEN` and `@libsql/client`. Local development (`pnpm dev`) targets PostgreSQL 17 via `api/docker-compose.yml` (`docker compose up -d postgres`).
- **One-shot migrate & optional founding seed**: `docker-compose.coolify.yml` runs `node dist/src/infra/db/migrate.js && node dist/src/infra/db/seed.js --if-configured` before `api` starts; `LEARNER_EMAIL` / `LEARNER_PASSWORD` can be removed from Coolify after initial seeding of the founding **Learner** and Application Security **Path**.
- **Coolify networking, security, and CI/CD (#83)**: `api/fly.toml` and `web/fly.toml` are retired; `api` has no public host ports or proxy routes; `web` exposes port `3000` exclusively to Coolify's reverse proxy over HTTPS so Better Auth `Secure` cookies stay same-origin; `.github/workflows/deploy.yml` triggers Coolify via `POST` (`COOLIFY_WEBHOOK_URL` + `COOLIFY_TOKEN`), skipping cleanly when unset.
