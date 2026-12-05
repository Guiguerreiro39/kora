---
status: accepted
---

# Database-backed multi-user Paths replacing static roadmap.json

Kora pivots from a single-user AppSec checklist (`api/roadmap.json`) to a multi-user learning app where any **Learner** creates and owns multiple private **Paths**. We retire `api/roadmap.json`, `api/roadmap.lock.json`, and the legacy single-user `completion` table cleanly (with no legacy XP migration), storing **Paths**, **Chapters**, **Steps**, **Resources**, **Notes**, **Quizzes**, **Chapter Summaries**, **Intakes**, and **Completions** in the database scoped by `learner_id`, and seeding the rebuilt AppSec **Path** exclusively for the founding account.

## Considered Options

- **Keep `roadmap.json` alongside DB Paths**: Adds dual read/derivation code paths and legacy ID-locking maintenance for a single hand-authored plan.
- **Cloneable built-in Path templates**: Introduces template versioning and public-catalog concerns out of scope for private personal Paths.

## Consequences

- Every learner table carries `learner_id` ownership checks; Better Auth enables email+password sign-up (with an optional `INVITE_CODE` env gate) and per-Learner IANA `timezone` for weekly **Streaks**.
- **Badges** are derived automatically per **Path** (first Step, each Chapter complete, Path complete) instead of authored in JSON.
