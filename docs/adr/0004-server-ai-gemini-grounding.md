---
status: accepted
---

# Server-side Vercel AI SDK with Gemini Search grounding and URL reachability filtering

All AI workflows (**Intake** chat, **Draft Path** synthesis, **Quizzes**, and **Chapter Summaries**) run server-side in `api/` through the Vercel AI SDK (`ai`), defaulting to Google Gemini (`@ai-sdk/google`) with built-in Google Search grounding and per-Learner DB-tracked usage quotas. Before surfacing a **Draft Path**, `api/` runs a fast parallel HTTP reachability check across generated **Resource** URLs—dropping `404`, `5xx`, and network failures while keeping `2xx`/`3xx` and tolerating `403` bot-wall responses so legitimate documentation links are not falsely purged.

## Considered Options

- **Ungrounded LLM + separate search vendor (Tavily/Brave/Exa)**: Requires managing a second paid API key and custom search-orchestration plumbing.
- **Client-side BYOK keys**: Exposes prompts, breaks server-side URL verification and quota control, and adds setup friction for multi-user Learners.

## Consequences

- Provider and model remain swappable via environment variables without changing route contracts.
- **Intake** chat and **Chapter Summary** endpoints stream responses, while **Draft Path** and **Quiz** generation use Zod-validated structured outputs alongside the existing OpenAPI CRUD routes.
- Learners can still manually add or remove **Resource** links on any **Step** if an external URL later rots.
