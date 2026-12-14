---
status: accepted
---

# Multi-stage Blueprint and parallel per-Chapter Draft Path generation

**Draft Path** generation runs as a three-stage asynchronous pipeline instead of a single whole-**Path** Search + JSON call: (1) design the full **Path** blueprint and **Chapter** **Prerequisite** DAG first, (2) expand **Chapters** in bounded parallel batches with targeted per-**Chapter** Google Search grounding and **Step** synthesis, and (3) assemble, verify **Resource** URLs, and repair only failing **Chapters**. Single-shot whole-**Path** synthesis consistently compressed broad, complex domains (such as Application Security or Japanese) into ~4 shallow **Chapters** with thin Search coverage because architecture, **Step** detail, and link curation competed inside one output budget.

## Considered Options

- **Keep single-shot synthesis with higher prompt/schema limits**: Lower latency and fewer API calls, but the model still compresses **Step** granularity on large **Paths**, one Search call cannot cover 10–18 distinct **Chapters**, and any URL/schema failure discards the entire **Draft Path**.
- **Lazy Chapter expansion after starting a Path**: Faster initial **Intake**, but breaks the **Draft Path** review promise because the **Learner** cannot inspect concrete **Steps** and **Resources** across the full **Path** before committing.

## Consequences

- **Draft Path** generation takes longer (bounded parallel waves with per-call timeouts and a 360s overall cap), so the server reports real stage progress (e.g., blueprint → expanding **Chapters** `k` of `N` → verifying **Resources**) rather than a client-side timer.
- Stage 3 **Draft Path** revisions can regenerate only affected **Chapters** while preserving untouched **Chapters** and their keys verbatim.
- Per-**Chapter** URL verification drops invalid, unreachable, and bare root-homepage links (keeping single-page `lab` exemptions) and repairs only failing **Chapters**, while allowing genuinely self-contained practice/deliverable manual **Steps** to carry zero external **Resources**.
- A full **Draft Path** generation or revision still consumes a single `draft_path` AI quota slot regardless of **Chapter** count, and extends ADR-0004's Gemini Search grounding to run per **Chapter** via the fast model while strong-model reasoning handles blueprint and **Step** synthesis.
