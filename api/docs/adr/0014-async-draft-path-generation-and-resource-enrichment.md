---
status: accepted
---

# In-process DB-tracked async Draft Path generation and bounded Resource enrichment

We run **Draft Path** generation asynchronously as an in-process background task tracked on the `intake` table in SQLite/libSQL (`generationStatus`, `generationAttempts`, `generationError`, `generationStartedAt`), returning `202 Accepted` immediately (and closing Intake chat SSE streams cleanly after enqueueing) while the web client polls conditionally every 3 seconds only while at least one Draft Path is generating. Each job runs up to 3 total attempts (180s per attempt) retrying timeouts, transient AI/invalid-JSON errors, and verification quality failures (steps left with 0 valid specific Resources when attempts remain) under a single `draft_path` AI quota slot, with startup/stale-timeout recovery marking orphaned `generating` jobs as `failed` and a cap of 2 concurrent generations per **Learner**. For **Resource** previews, URL verification performs a bounded `GET` (up to ~64 KB of `text/html` until `</head>` over SSRF-safe HTTPS redirects) to extract and persist nullable `ogImageUrl` (`og:image` / `twitter:image`), rendered directly in the browser with `referrerPolicy="no-referrer"` and automatic fallback to a plain link row, while YouTube/Vimeo links embed via click-to-load `youtube-nocookie.com` / Vimeo players detected from the URL. This explicitly departs from template ADR-0006 (Redis/BullMQ worker) and ADR-0008 (Redis PubSub/SSE live queries) for Kora's single-process Fly.io + Turso topology.

## Considered Options

- **Re-introducing Redis, BullMQ, and a separate `src/worker.ts` process (template ADR-0006/0008)**: Rejected because Redis and BullMQ were intentionally pruned for Kora's lightweight single-process API + Turso deployment; adding a broker and worker container for low-volume Draft Path jobs adds operational cost and failure modes disproportionate to the workload.
- **Holding synchronous HTTP or SSE connections open for 90–180+ seconds**: Rejected because long-lived requests trip proxy/route timeouts, prevent the Learner from navigating the app, and lose generation state on tab close or reload.
- **Server-side image proxy or client-side CORS scraping for `og:image`**: Rejected because a server-side proxy turns the API into an open media relay (bandwidth, caching, abuse risk), while client-side scraping fails CORS; persisting a validated `ogImageUrl` during verification with client `referrerPolicy="no-referrer"` and `onError` fallback keeps the API lean and resilient.
- **Unbounded eager `<iframe>` embeds or migration-time bulk scraping of historical Resources**: Rejected because eager iframes slow Step Workspace loads and leak third-party cookies prior to interaction, and bulk scraping historical rows risks long migrations and rate-limiting; URL-based video detection upgrades existing YouTube/Vimeo links immediately with zero migration cost.

## Consequences

- `intake` stores persisted generation lifecycle state (`idle | generating | failed`, attempt counter, error message, `generationStartedAt`) so reloading or navigating away preserves accurate elapsed time, retry count, and failure reporting; `Discard` aborts any in-flight `AbortController` and releases the quota slot, while concurrent mutations (`Generate`, chat messages, `Start Path`) reject with `409 GENERATION_IN_PROGRESS`.
- Stage 3 refinement (`Refine with chat`) and `Regenerate` run through the same async pipeline while preserving the existing `draftPathJson` intact until a replacement succeeds.
- API restarts mid-generation do not resume in-flight LLM calls automatically; startup/stale-timeout recovery transitions orphaned `generating` rows to `failed` so the Learner can trigger a clean one-click Retry.
- `resource` (and `DraftResource`) persists nullable `ogImageUrl`; manual `+ Add Resource` runs the same bounded extractor best-effort (3s timeout, non-fatal) and auto-tags YouTube/Vimeo URLs as `kind: "video"`.
- Bare root-domain homepages are rejected during verification (exempting `kind: "lab"` single-page interactive tools), and verification quality failures trigger corrective retries while attempts remain (`attempt < 3`), keeping the best structurally valid draft on attempt 3.
