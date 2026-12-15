> [!WARNING]
> **Superseded v1 Snapshot:** This document captures the original single-user v1 (`security-path`, static `roadmap.json`, libSQL/Turso, Fly.io) architecture draft from November 2026 and is preserved strictly for historical reference. For Kora's current multi-user PostgreSQL 17 + Coolify + AI **Path** architecture, see [api/docs/architecture.md](../../api/docs/architecture.md), [web/docs/architecture.md](../../web/docs/architecture.md), [docs/deploy.md](../deploy.md), and [docs/adr/](../adr/).

# security-path: architecture (draft, Engineering Lead)

Status: draft, 30 Nov 2026. Inputs: `docs/prd.md`, `GLOSSARY.md`, `DESIGN.md` + `design/mockups/` (PR #2, merged 30 Nov 2026 01:41 Lisbon time), high-level issues #3–#7, the source "security path" Page, and the three templates (`hono-open-api@2f28109`, `tanstack-open-api@33c0733`, `expo-open-api@247b5ef`).

> [!NOTE]
> This draft captures the initial v1 architecture. The Fly.io + Turso/libSQL hosting and database choices have been superseded by self-hosted **Coolify Docker Compose + PostgreSQL 17** in [ADR-0005](./adr/0005-coolify-docker-compose-and-postgres.md) (implemented in `#80` / PR `#87`; see [docs/deploy.md](./deploy.md) for current production operations).

## 0. Current repo state

`Guiguerreiro39/security-path` (private, default `main`) is **not scaffolded**. It holds only `README.md`, `docs/prd.md`, `GLOSSARY.md`, `DESIGN.md` and `design/mockups/**`. No code, no CI, and labels are GitHub defaults. Everything below starts from the templates.

## 1. Big decisions

| Decision | Choice | Why | Rejected |
|---|---|---|---|
| Client platform | **Responsive web app** (tanstack-open-api). No Expo app. No service worker or offline mode. | PRD stories 22–23 only ask for "works on my phone screen" and "same on laptop and phone". DESIGN.md's breakpoints (<768, 768, 1120) already cover phone and desktop. One client means one UI to build. | Expo app: a second UI for the same screens, store or dev builds, double resync work. Offline PWA: offline ticking adds sync conflicts for no PRD benefit. An optional `manifest.webmanifest` for "Add to Home Screen" is a 10-minute add if Guilherme wants it (not in tickets). |
| Backend | **hono-open-api** with Better Auth, Drizzle and libSQL/Turso. Pruned to auth + progress. Redis, BullMQ, S3, SSE, files, tasks and the observability stack are removed. | Progress has to live on a server to sync devices (PRD). The template's convention is that the backend's `/doc` is the contract and the frontend generates hooks from it. | TanStack Start server functions talking to the DB directly: smaller, but it breaks Guilherme's contract convention and his auth setup. |
| Repo layout | **One repo, `security-path`, with two independent projects**: `api/` (from hono-open-api) and `web/` (from tanstack-open-api). Each keeps its own `package.json`, lockfile, linter (ESLint vs Biome) and Dockerfile. No pnpm workspace merge. One root CI with two jobs, one root lefthook, and release-please in manifest mode (`api`, `web`). | The issues, PRD and design already live here. "One ticket = one PR" holds even when the API changes, because the backend change and the `web/openapi.json` resync land in the same PR. The cross-project drift check becomes possible. **No new repo is needed.** | Two repos (`security-path-api`, `security-path-web`): zero config merge, but every API ticket becomes two PRs across two trackers. Not worth it for one Learner. |
| Roadmap source | **One hand-edited file: `api/roadmap.json`**, validated with zod at boot and in CI. It holds Phases → Steps → Resources, and the Badge definitions. | PRD story 25 and #7: "one plain file in the repo". JSON adds no dependency (YAML would). Badges sit in the same file because their rules point at Phase and Step ids. | DB-seeded roadmap: then a reword would need a migration. |
| Who derives state | **The API owns derivation.** A pure `deriveProgress(roadmap, completions, now)` returns a single `ProgressView`. The web app renders it and never re-implements the XP, streak or badge rules. | Each rule has one owner, and the PRD's highest-value test seam is a pure function. | Client-side derivation: the rules get duplicated if Expo ever arrives, and the server can't report "newly earned". |
| Auth | Better Auth email+password, **sign-up disabled**, and **one Learner account created by an idempotent seed from env** (`LEARNER_EMAIL`, `LEARNER_PASSWORD`). Every progress route uses `requireAuth`. The admin plugin and RBAC are pruned. Cookie session with a 90-day sliding expiry, same origin through the web server's `/api` proxy. The login is the plainest restyled template sign-in, with no design time (PO). | PRD story 24, "only me". Same origin means no CORS or third-party cookie problems on iOS Safari. | Shared-secret header or basic auth: weaker on a phone, and it doesn't match the template. |
| Sync across devices | TanStack Query with `refetchOnWindowFocus` and refetch on reconnect. No realtime. | Opening the app on the phone after ticking on the laptop refetches. SSE/Redis is overkill for one person. | Template SSE live queries. |
| Hosting | **Fly.io, region `mad` (Madrid, closest to Lisbon)**: two apps, `security-path-api` (private, reached over Fly's private network at `security-path-api.internal:9999`) and `security-path-web` (public HTTPS, proxies `/api`). Both are built from the template Dockerfiles and pushed to GHCR, and a deploy workflow runs on release or manual dispatch. The DB is **Turso (libSQL)** in the nearest Turso region. Guilherme creates the accounts, the secrets and the first deploy; Forge only writes the config (ticket 13). *(Superseded by [ADR-0005](./adr/0005-coolify-docker-compose-and-postgres.md): self-hosted Coolify Docker Compose + PostgreSQL 17.)* | Matches the templates (Docker, GHCR, libSQL). Madrid is the lowest-latency Fly region for Lisbon. The api stays off the public internet. | Render or Railway (no Iberian region). A self-managed VPS (more ops). |

## 2. Core types (api `src/modules/progress/domain/`)

```ts
// roadmap.ts: the authored file, validated by zod (RoadmapFileSchema)
type PhaseId = string & { readonly __brand: "PhaseId" };  // "p1-learn-the-attacks"
type StepId  = string & { readonly __brand: "StepId" };   // "apprentice-sqli"; immutable once shipped
type BadgeId = string & { readonly __brand: "BadgeId" };  // "first-step"

interface Resource { title: string; url: string }          // domain derived from url, never authored
interface Step     { id: StepId; title: string; xp: number; resources: Resource[] }
interface Phase    { id: PhaseId; title: string; months: string; steps: Step[] } // order = array order
type BadgeRule =
  | { kind: "firstCompletion" }
  | { kind: "phaseComplete"; phaseId: PhaseId }
  | { kind: "stepComplete"; stepId: StepId };
interface BadgeDef { id: BadgeId; name: string; description: string; glyph: "numeral" | "flag" | "award" | "bug" | "pen"; rule: BadgeRule }
interface Roadmap  { phases: Phase[]; badges: BadgeDef[] }

// Load-time invariants (fail boot and fail CI): ids unique and slug-shaped; xp an integer from 1 to 1000;
// each phase has ≥1 step; urls are https?; every badge rule references an existing phase or step.

interface Completion { stepId: StepId; completedAt: Date }   // the only persisted progress

// derive.ts: pure, no I/O, `now` injected
function deriveProgress(roadmap: Roadmap, completions: readonly Completion[], now: Date): ProgressView;

interface ProgressView {
  phases: Array<{ id; number; title; months; xpTotal; done; total; isCurrent;
    steps: Array<{ id; number; title; xp; resources: Array<Resource & { domain: string }>;
                   completedAt: string | null }> }>;
  totals: { xp: number; done: number; total: number };
  current: { phaseId: PhaseId; stepId: StepId } | null;       // first unticked Step in Roadmap order; null = Roadmap done
  streak: { current: number; longest: number; thisWeekCounted: boolean; weekClosesAt: string;
            weeks: Array<{ weekStart: string; counted: boolean }> };  // 12, oldest → this week
  badges: Array<{ id; name; description; glyph; rule: BadgeRule; ruleLabel: string;
                  earnedAt: string | null; progress: { done: number; total: number } | null }>;
}

// Mutation response = new snapshot + what changed (computed as derive(after) vs derive(before) on the server)
interface CompletionResult { view: ProgressView; xpDelta: number; newlyEarnedBadgeIds: BadgeId[]; streakChanged: boolean }
```

Derivation rules:
- Any Step can be ticked in any order. `current` is only a suggestion: the first unticked Step in Roadmap order, highlighted (PO).
- Completions whose `stepId` is no longer in the Roadmap are **ignored but kept** in the DB. Re-adding the id restores them. XP always comes from the file's current value.
- Lisbon week: `weekStart` is the local Monday 00:00 in Europe/Lisbon, computed from **local calendar dates through `Intl.DateTimeFormat`**, not by adding 7×24h (DST changes on Sundays). No new date dependency.
- Current streak: consecutive counted weeks ending this week, or ending last week if this week hasn't counted yet (the "this week not yet" state). Longest: the maximum run over all counted weeks, **recomputed from Completions every time**. There's no stored high-water mark, so it drops if the record run is unticked (PO, 30 Nov).
- Badge `earnedAt`: the `completedAt` of the Completion that satisfied the rule (for a Phase, the latest one in that Phase; for firstCompletion, the earliest one). Progress for Phase Badges is done/total in that Phase. Milestone Badges have `progress: null` and show "Phase 2". The date moves if the qualifying Completion is unticked and re-ticked (PO: OK). Adding a Step to a finished Phase re-locks its Badge until that Step is ticked (PO: intended).

## 3. Data model (Drizzle, libSQL)

```ts
// api/src/infra/db/schema/completions.ts
export const completion = sqliteTable("completion", {
  stepId:      text("step_id").primaryKey(),                       // no FK: steps live in roadmap.json
  completedAt: integer("completed_at", { mode: "timestamp_ms" }).notNull(),
  createdAt:   integer("created_at",   { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
```
That is the whole data model: **nothing but Completions is stored**, and every XP, progress, Streak and Badge value is derived from them. Also present are Better Auth's own `user`, `session`, `account` and `verification` tables from the template. There's no `user_id`, because there's one Learner and no multi-user model (PRD). An untick is a hard delete. Undo after an untick re-PUTs with the original `completedAt`.

## 4. API (zod-openapi, `/doc` is the contract)

| Method | Path | Body | Response | Notes |
|---|---|---|---|---|
| GET | `/api/v1/progress` | — | `200 ProgressView` | Needs auth. One read for every screen (48 Steps is tiny). |
| PUT | `/api/v1/completions/{stepId}` | `{ completedAt?: string }` | `200 CompletionResult` | Idempotent. `completedAt` is only sent by Undo-of-untick; the server rejects future dates (422). `404` for an unknown Step. |
| DELETE | `/api/v1/completions/{stepId}` | — | `200 CompletionResult` | Idempotent (it's fine if nothing was there). |
| * | `/api/auth/*` | Better Auth | | `sign-up/*` returns 4xx (disabled). |
| GET | `/health`, `/doc`, `/reference` | | | Template system module. |

Errors use the template's error envelope (`401`, `404`, `422`). After any API change, the same PR regenerates `web/openapi.json` and `web/src/shared/api/generated`, and root CI fails if `api`'s generated document differs from `web/openapi.json`.

## 5. Client state (web)

- Server state: the orval-generated `useGetApiV1Progress` and the mutation hooks, wrapped in `features/progress/api/progress-query.ts`.
- Tick and untick: an **optimistic patch** of the cached view (the Step's `completedAt`, the Phase `done` and the totals using the Step's `xp`). `onSuccess` replaces the cache with `result.view`. `onError` rolls back and sets the row's error strip. Streak and Badge changes come from the server response. They render about 100 ms later, which is fine against DESIGN's 60–120 ms sequence; that's acceptable for one user (the risk is noted).
- UI-only state (a small store in `features/progress/model/session-feedback.ts`, React state or context, no new library): the `just` Step ids (cleared on navigation), the HUD queue (one at a time, 5 s, paused on hover or focus, holding the Undo payload), and the unlock band (all `newlyEarnedBadgeIds`, stacked in one band, cleared on leaving Home or ticking again).
- Theme: `prefers-color-scheme` drives light and dark tokens (DESIGN has both). No toggle.

## 6. Module / file layout

```
security-path/
├─ .github/workflows/{ci.yml,pr-title.yml,release.yml}   # ci: jobs api, web, contract-drift, (e2e later)
├─ lefthook.yml  commitlint.config.mjs  release-please-config.json  .release-please-manifest.json
├─ AGENTS.md  docs/agents/{issue-tracker.md,triage-labels.md,domain.md}  docs/roadmap-editing.md
├─ .agents/skills/verify-security-path/…                 # from /create-verification-skill
├─ api/                                                   # from hono-open-api (pruned)
│  ├─ roadmap.json                                        # THE plan file
│  ├─ roadmap.lock.json                                   # every Step id ever shipped (#7 guard)
│  └─ src/
│     ├─ env.ts                                          # + LEARNER_EMAIL/LEARNER_PASSWORD; REDIS/S3 removed
│     ├─ modules/progress/
│     │  ├─ domain/{roadmap.ts,derive.ts,week.ts,streak.ts,badges.ts}(+ *.test.ts)
│     │  ├─ progress.{routes,handlers,schema,service,repository}.ts
│     │  └─ progress.test.ts                             # route tests via tests/helpers/test-app.ts
│     ├─ infra/db/schema/completions.ts  infra/db/repositories/drizzle-completion.repository.ts
│     └─ infra/db/seed.ts                                # seeds the Learner only
└─ web/                                                   # from tanstack-open-api (pruned)
   ├─ openapi.json  orval.config.ts
   └─ src/
      ├─ styles/theme.css                                # DESIGN tokens + @theme block
      ├─ routes/{__root.tsx,login.tsx,_app.tsx,_app/index.tsx,_app/roadmap.tsx,_app/badges.tsx}
      ├─ shared/ui/{app-shell.tsx,button.tsx,hud.tsx,skeleton.tsx,…}  shared/api/generated/**
      ├─ features/progress/{api,model,ui}/                # next-step, step-row, resource-line, segmented-progress, phase-section, ledger
      ├─ features/streak/ui/{week-strip.tsx,streak-section.tsx}
      └─ features/badges/ui/{badge-ring.tsx,badge-list.tsx,unlock-band.tsx}
```

## 7. Test seams

1. **`deriveProgress`, `week`, `streak` and `badges`** (pure, vitest, table tests, `now` injected). This is the PRD's top seam: untick, Sunday 23:59 vs Monday 00:01 Lisbon, DST weeks (last Sunday of March and October), a missed week, a Roadmap edit after Completions (reword, reorder, remove, XP change).
2. **Roadmap file validation** runs over the real `api/roadmap.json` in CI (bad ids, dangling badge refs, duplicates), plus the lock-file guard.
3. **Completion repository**: a contract test against in-memory libSQL (the template has a `tests/contracts` pattern).
4. **HTTP**: route tests with the template's `test-app` helper (401 without a session, sign-up disabled, PUT/DELETE idempotent, 404/422).
5. **Web**: component tests with MSW (template `src/test/msw-server.ts`) for Home, Roadmap and Badges, including optimistic tick and rollback on 500, and the HUD Undo.
6. **One e2e** (PRD): Playwright, run against `docker compose` (api+web): sign in, tick the next Step, see XP and the segment update, reload, still ticked, untick. Playwright is the one new dev dependency. The PRD asks for this check, and the templates have no browser runner.
7. **Contract drift**: CI regenerates `/doc` from the api and diffs it with `web/openapi.json`, then runs the template's orval drift check.

## 8. Risky bits → run /blast-radius (and /interrogate on the PR)

1. **Lisbon week math and DST** (ticket 14). Off-by-one at the week boundary breaks the success metric (Streak 8).
2. **Completion keying and Roadmap edits** (tickets 3 and 19). Changing a Step id silently orphans its history. Mitigation: ids are immutable, `roadmap.lock.json` plus a CI guard, and orphans are kept and logged.
3. **Auth lockdown** (ticket 5). Sign-up has to be truly disabled (Better Auth `emailAndPassword.disableSignUp`), every `/api/v1/*` route guarded, production cookies `secure`, and the seed must never overwrite an existing password.
4. **Template prune** (ticket 2). Removing Redis, S3, the queue and SSE touches `container.ts`, `lifecycle.ts`, `env.ts`, compose and CI. The risk is a broken boot or dead env vars.
5. **Optimistic tick, Undo and rollback** (ticket 11). Races between a quick tick, Undo and a retick. Mutations are serialized per Step (TanStack `scope`).
6. **Undo-of-untick with a client-supplied `completedAt`** (ticket 10). Reject future dates (422); otherwise trust the single authenticated Learner.

## 9. Open questions

The product questions were all answered by PO on 30 Nov 2026 and are folded in above and in the tickets.

### Ops (resolved)
- Hosting: decided 1 Dec 2026 (Fly.io `mad` + Turso). Guilherme creates the accounts and secrets and does the first deploy.
- Hosting & DB (superseded): migrated from Fly.io + Turso to self-hosted Coolify Docker Compose + PostgreSQL 17 per [ADR-0005](./adr/0005-coolify-docker-compose-and-postgres.md) and [docs/deploy.md](./deploy.md) (#80, PR #87).
- Repo layout: decided 1 Dec 2026 (one repo, `api/` + `web/`).
