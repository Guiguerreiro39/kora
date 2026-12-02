# Editing the Roadmap

The Roadmap lives in `api/roadmap.json` (Phases, Steps, Resources, and Badges). Every Step id ever shipped is tracked in `api/roadmap.lock.json` (`active` and `retired`).

## Rules

- **Never change a Step id.** Completions are keyed by Step id. Renaming an id orphans its Completions: they stay in the database, derivation ignores them, and API boot warns `orphaned completions: [ids]`.
- **Add a Step:** Add the Step (with its XP and Resources) to `api/roadmap.json` and add its id to `active` in `api/roadmap.lock.json`. CI fails if a Step id in `api/roadmap.json` is missing from `active`.
- **Remove a Step:** Delete the Step from `api/roadmap.json` and move its id from `active` to `retired` in `api/roadmap.lock.json`. Never delete an id from `api/roadmap.lock.json`. CI fails if an `active` id is missing from `api/roadmap.json` without being `retired`, or if any id from `main`'s lock is missing from the PR lock (append-only). Completions on retired ids stay in the database and are ignored by derivation until the Step is re-added.
- **Re-add a retired Step:** Put the Step back in `api/roadmap.json` with the same id and move that id from `retired` to `active` in `api/roadmap.lock.json`. Existing Completions come back, including their XP, dates, Streak contribution, and any Badge that depends on them.

## Effect on existing Completions

- **Reword titles, edit Resources, or reorder Steps and Phases:** Existing Completions stay intact; `current` follows the new Roadmap order.
- **Change a Step's XP:** Applies to past Completions; XP totals use the new value.
- **Add a Step to a completed Phase:** Locks that Phase Badge again until the new Step gets a Completion (intended).

## Redeploying the API

`api/roadmap.json` is copied into the API container image at build time (`api/Dockerfile`).

- **Production:** After merging the change, redeploy the API the usual way (release or manual dispatch) so a new image is built and shipped. See [docs/architecture.md](./architecture.md) for the hosting plan (Fly.io + Turso).
- **Local or Docker Compose:** If the Learner is running the API locally or via Docker Compose, rebuild or restart the API so it reloads `ROADMAP_PATH` (default `./roadmap.json`). See [api/README.md](../api/README.md) and [api/docs/development.md](../api/docs/development.md).
