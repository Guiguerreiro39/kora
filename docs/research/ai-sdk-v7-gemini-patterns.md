# AI SDK v7 Structured Tool-Calling & Gemini Multi-Model Tiering

- **Ticket:** Wayfinder Research #93
- **Date:** 2026-12-08
- **Packages Audited:** `ai@^7.0.188` (`7.0.188` installed), `@ai-sdk/google@^4.0.130` (`4.0.130` installed), `zod@^4.4.3`
- **Current Kora Baseline:** [`api/src/env.ts`](../../api/src/env.ts) defaults `AI_MODEL` to `"gemini-2.5-flash"`; [`api/src/infra/ai/gemini-ai.adapter.ts`](../../api/src/infra/ai/gemini-ai.adapter.ts) uses `streamText` (reading `result.textStream`) for Intake chat & Chapter Summaries and `generateText` (with manual `extractJsonObject(text)` + Zod parsing) for Draft Path & Quiz generation.

---

## Executive Summary

1. **Streaming Intake Chat + Structured Signals (`ai@^7.0.188`):** Use `streamText` with server-executed `tools` (with Zod `inputSchema` and `execute`), `stopWhen` (`isStepCount(...)` / `hasToolCall(...)`), and consume `result.stream` (renamed from `fullStream` in v7) alongside `onStepEnd` (renamed from `onStepFinish`)—or wrap in `createUIMessageStream` + `toUIMessageStream({ stream: result.stream })` with typed `data-*` parts and `messageMetadata`. Avoid putting `Output.object` on conversational Intake replies because it turns `textStream` into raw JSON and forces extra schema constraints/fallbacks.
2. **Structured Outputs (`Output.object`) + `google.tools.googleSearch({})`:** Combining `responseMimeType: "application/json"` + `responseSchema`/`responseJsonSchema` with `googleSearch` is **not supported on Gemini 2.5** (throws `400 INVALID_ARGUMENT`), which is why Kora currently parses prompt-formatted JSON manually. It **is supported as Preview on Gemini 3 and Gemini 4** models, and `@ai-sdk/google@4.0.130` automatically forwards `Output.object` + `google.tools.googleSearch({})` natively on those models. However, simultaneous Search + strict JSON schema carries a documented caveat: `groundingMetadata.groundingChunks` can be omitted or empty under constrained JSON decoding. For Kora's Draft Path URL verification, keep either a two-step retrieve-then-structure pipeline (or `structuredOutputs: false` with Zod validation / explicit URLs in schema) unless testing confirms grounding chunk preservation on the chosen Gemini 3/4 model.
3. **Gemini Model Tiering (December 2026):** `gemini-2.5-flash` and `gemini-2.5-pro` are deprecated/restricted for new projects and auto-route as of December 1, 2026 (`gemini-2.5-flash` → `gemini-3.5-flash-lite`; `gemini-2.5-pro` → `gemini-3.8-flash`, while `gemini-3.8-flash` itself is phasing out to `gemini-4-hydrogen`). Kora should move off `"gemini-2.5-flash"` onto an explicit multi-tier mapping via `AiPort` / `GeminiAiAdapterConfig`: **`gemini-3.5-flash-lite`** (`$0.30 / $2.50` per 1M tokens) for low-latency Intake chat & Step Tutor chat, **`gemini-4-hydrogen`** (`$1.50 / $7.50` per 1M tokens) for Search-grounded Draft Path generation and on-demand Step learning guides / Quizzes, and reserve **`gemini-4-carbon`** (`$4.00 / $20.00`) only if heavy reasoning escalation is needed.

---

## 1. Combining Streaming Intake Chat (`streamText`) with Structured Signals in AI SDK v7

### 1.1 AI SDK v7 API Changes Relevant to Kora

In `ai@^7.0.188` ([AI SDK 7.0 Migration Guide](https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0)), several v6 symbols were renamed (old names remain as deprecated aliases unless noted):

| v6 API | v7 Primary API | Notes | Source |
| :--- | :--- | :--- | :--- |
| `result.fullStream` | `result.stream` | `TextStreamPart` union (`text-delta` uses `part.text`) | [Migration Guide 7.0](https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0) |
| `stepCountIs(n)` | `isStepCount(n)` | Multi-step loop cap (default `isStepCount(1)`) | [Migration Guide 7.0](https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0) |
| `onStepFinish` | `onStepEnd` | `onStepEnd` takes precedence if both are passed | [Migration Guide 7.0](https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0) |
| `onFinish` | `onEnd` | Top-level completion callback | [Migration Guide 7.0](https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0) |
| `system` | `instructions` | System prompt option in `generateText` / `streamText` | [Migration Guide 7.0](https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0) |
| `result.toUIMessageStream(...)` | `toUIMessageStream({ stream: result.stream, ... })` | Stateless top-level helper from `'ai'` | [Migration Guide 7.0](https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0) |
| `experimental_output` | `output` (`Output.object(...)`) | Removed in v7 (`experimental_output` no longer exists) | [Migration Guide 7.0](https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0) |

### 1.2 Recommended Pattern for Kora's Current SSE Architecture (`AiPort` + Hono `streamSSE`)

Right now, [`intakes.handlers.ts`](../../api/src/modules/intakes/intakes.handlers.ts) streams custom Hono SSE events (`chunk`, `done`, `error`) from `AiPort.streamIntakeReply(...)`, and [`intakes.service.ts`](../../api/src/modules/intakes/intakes.service.ts) auto-triggers Draft Path generation using a hard turn threshold (`AUTO_GENERATE_USER_TURN_THRESHOLD`).

To replace turn-counting or brittle text/regex markers with deterministic structured signals:

1. **Define server-executed tools** on `streamText` using `tool({ description, inputSchema, execute })` ([Tool Calling Docs](https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling)):
   - `record_intake_context`: Captures clarified goal, experience level, weekly pace, focus, or preferred resource kinds as typed Zod fields and persists them in `execute`.
   - `signal_ready_to_generate`: Marks the Intake ready for Draft Path generation (with an optional structured `curriculumBrief` summary).
2. **Configure `stopWhen` intentionally** ([Tool Calling Docs](https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling), [`hasToolCall` Reference](https://ai-sdk.dev/docs/reference/ai-sdk-core/has-tool-call)):
   - Note that `stopWhen` defaults to `isStepCount(1)` and **is only evaluated when the last step contains tool results**.
   - If the model calls `record_intake_context` in Step 1 and must follow up with a conversational question/confirmation in Step 2, set `stopWhen: isStepCount(4)` (so Step 1 executes the tool and Step 2 streams the assistant's text reply).
   - If `signal_ready_to_generate` is strictly a terminal handoff and you do not need another LLM step afterwards (or if the model emits its brief closing text alongside the tool call), you can combine `stopWhen: [hasToolCall('signal_ready_to_generate'), isStepCount(4)]`.
3. **Consume `result.stream` (instead of `result.textStream`) + `onStepEnd`:**
   - Iterate `for await (const part of result.stream)` and yield typed union chunks from `AiPort` (e.g., `{ type: 'text-delta', delta: part.text }`, `{ type: 'tool-result', toolName: part.toolName, output: part.output }`, or emit structured signals from `onStepEnd` / `onToolExecutionEnd` ([Lifecycle Callbacks](https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling))).
   - Verify exact `TextStreamPart` field names in `ai@7.0.188`: `part.type === 'text-delta'` carries `part.text` (not `part.delta`).

```ts
import { isStepCount, streamText, tool } from 'ai';
import { z } from 'zod';

const result = streamText({
  model: google(config.model),
  instructions: INTAKE_SYSTEM_PROMPT,
  messages,
  tools: {
    record_intake_context: tool({
      description: 'Persist newly clarified learner preferences or end goal.',
      inputSchema: z.object({
        experience: z.string().optional(),
        weeklyHours: z.number().int().positive().optional(),
        resourceStyles: z.array(z.string()).optional(),
      }),
      execute: async (input) => {
        await onUpdatePreferences(input);
        return { saved: true };
      },
    }),
    signal_ready_to_generate: tool({
      description: 'Signal that enough context exists to generate the Draft Path.',
      inputSchema: z.object({
        summary: z.string(),
      }),
      execute: async ({ summary }) => {
        await onReadyToGenerate(summary);
        return { ready: true };
      },
    }),
  },
  stopWhen: isStepCount(4),
  onStepEnd({ toolResults }) {
    // Observe completed tool executions deterministically per step
  },
});

for await (const part of result.stream) {
  if (part.type === 'text-delta' && part.text.length > 0) {
    yield { type: 'text-delta', delta: part.text };
  }
  else if (part.type === 'tool-result' && part.toolName === 'signal_ready_to_generate') {
    yield { type: 'signal', name: 'ready_to_generate', payload: part.output };
  }
}
```

### 1.3 Pattern When Using AI SDK UI (`createUIMessageStream` + `toUIMessageStream`)

If Kora migrates Intake or Step Tutor chat endpoints from custom Hono SSE to the AI SDK UI stream protocol (`useChat` on the web):

- Wrap `streamText` inside `createUIMessageStream({ execute({ writer }) { ... } })` and return `createUIMessageStreamResponse({ stream })` ([`createUIMessageStream`](https://ai-sdk.dev/docs/reference/ai-sdk-ui/create-ui-message-stream), [`createUIMessageStreamResponse`](https://ai-sdk.dev/docs/reference/ai-sdk-ui/create-ui-message-stream-response)).
- Merge the model stream with `writer.merge(toUIMessageStream({ stream: result.stream, sendStart: false }))` after calling `writer.write({ type: 'start' })` ([Streaming Custom Data](https://ai-sdk.dev/docs/ai-sdk-ui/streaming-data)).
- Emit typed custom data parts (`type: 'data-<name>'`) from `onStepEnd` / `onEnd` / tool `execute`:
  - **Persistent `data-*` parts** (with optional `id` for reconciliation) stay in `message.parts`.
  - **Transient `data-*` parts** (`transient: true`) are delivered solely to `useChat`'s `onData` callback without polluting message history—ideal for ephemeral UI triggers like `{ type: 'data-ready-to-generate', data: { ready: true }, transient: true }` ([Streaming Custom Data](https://ai-sdk.dev/docs/ai-sdk-ui/streaming-data)).
- For message-level flags (model ID, token count, `readyToGenerate` boolean), attach them via `toUIMessageStream({ messageMetadata: ({ part }) => { if (part.type === 'finish') return { ... }; } })` ([Message Metadata](https://ai-sdk.dev/docs/ai-sdk-ui/message-metadata)).

### 1.4 Important Caveats for Intake Chat

- **Do not use `Output.object` on conversational Intake replies:** `Output.object` constrains the model's final step to JSON (`partialOutputStream`), adds an extra generation step when combined with tools ([Tool Calling with Structured Outputs](https://ai-sdk.dev/docs/troubleshooting/tool-calling-with-structured-outputs)), and prevents raw Markdown token streaming without partial-JSON field extraction.
- **Gemini 3/4 `thoughtSignature` across turns:** In `@ai-sdk/google@4.0.130` (`google-model-catalog.ts`), Gemini 3 and Gemini 4 models declare `'thought-signatures'` as required when replaying function calls in multi-turn history. Because Kora's `IntakeConversationMessage` currently stores only `{ role, content: string }`, execute Intake tools **within a single `streamText` multi-step turn** (persisting preferences/readiness into the Intake record on the server and injecting updated state into `instructions` on subsequent HTTP requests), OR persist full `ModelMessage[]` (`result.responseMessages` with `providerMetadata.google.thoughtSignature`) if tool-call parts are replayed across HTTP turns.

---

## 2. Combining `Output.object` / Structured Outputs with `google.tools.googleSearch({})`

### 2.1 Gemini API Support Matrix (Gemini 2.5 vs. Gemini 3 / 4)

| Model Family | `responseMimeType: "application/json"` + `responseSchema`/`responseJsonSchema` + `googleSearch` | Behavior & Source |
| :--- | :--- | :--- |
| **Gemini 2.5** (`gemini-2.5-flash`, `gemini-2.5-pro`, `gemini-2.5-flash-lite`) | **Not supported** | Rejected by the Gemini API with `400 INVALID_ARGUMENT` (*"controlled generation is not supported with google_search tool"*). ([Gemini Tools Docs](https://ai.google.dev/gemini-api/docs/tools)) |
| **Gemini 3 & Gemini 4** (`gemini-3.5-flash-lite`, `gemini-3.6-flash`, `gemini-3.8-flash`, `gemini-3.1-pro-preview`, `gemini-4-hydrogen`, `gemini-4-neon`, `gemini-4-carbon`, `gemini-4-argon`) | **Supported (Preview)** | Officially supported together in `generateContent` (`tools: [{ googleSearch: {} }]` + `response_mime_type: "application/json"` + `response_json_schema`) and in the Interactions API (`response_format`). ([Gemini Structured Output Docs](https://ai.google.dev/gemini-api/docs/structured-output), [Gemini 3 Docs](https://ai.google.dev/gemini-api/docs/generate-content/gemini-3), [Gemini Tools Docs](https://ai.google.dev/gemini-api/docs/tools)) |

### 2.2 How `@ai-sdk/google@4.0.130` Handles This Internally

Inspecting `api/node_modules/@ai-sdk/google/src/google-language-model.ts`, `google-prepare-tools.ts`, and `sanitize-response-json-schema.ts`:

1. **Provider tool (`google.tools.googleSearch({})`) + `output: Output.object(...)`:**
   - `GoogleLanguageModel.getArgs` only activates the synthetic `jsonResponseTool` fallback when `tools` contains a `type: 'function'` tool (and `!structuredOutput.withFunctionTools` or forced `toolChoice`).
   - Because `google.tools.googleSearch({})` is a `type: 'provider'` tool, `prepareRequest` sends **both** `tools: [{ googleSearch: {} }]` **and** `generationConfig: { responseMimeType: 'application/json', responseJsonSchema: sanitizeResponseJsonSchema(schema) }` (unless `providerOptions.google.structuredOutputs` is `false`).
   - `sanitizeResponseJsonSchema` automatically rewrites `const` to single-value `enum` because Google's `responseJsonSchema` rejects `const`.
2. **Mixing custom `tool(...)` + `google.tools.googleSearch({})` + `Output.object(...)`:**
   - On **Gemini 2.5**, `functionTools` lacks both `'with-provider-tools'` and `'with-response-schema'`, so `prepareTools` emits an `unsupported` warning when mixing function and provider tools.
   - On **Gemini 3 and Gemini 4**, `functionTools` includes `'with-provider-tools'` and `'with-response-schema'`. With default `AUTO` `toolChoice`, mixed function + provider tools + `responseJsonSchema` are sent together (`functionCallingConfig: { mode: 'VALIDATED' }` and `includeServerSideToolInvocations: true` on Gemini API). With `'required'` or `'tool'` `toolChoice`, `@ai-sdk/google` falls back to `jsonResponseTool` ([Google Provider Docs](https://ai-sdk.dev/providers/ai-sdk-providers/google)).
3. **Google Interactions API (`google.interactions(...)`):**
   - Supported in `@ai-sdk/google@4.0.130` (`google.interactions('gemini-4-hydrogen')`, etc.), mapping `Output.object` to `response_format: [{ type: 'text', mime_type: 'application/json', schema }]` alongside `{ type: 'google_search' }` ([Google Provider Docs](https://ai-sdk.dev/providers/ai-sdk-providers/google)). Note that `responseFormat` is dropped with a warning when an `agent` preset is used.

### 2.3 Known Caveats & Kora Recommendation

- **Schema Complexity Rejections:** Google enforces a subset of JSON Schema and rejects overly complex/deeply nested schemas or large nested `maxItems` with `400 INVALID_ARGUMENT` ([Structured Output Limitations](https://ai.google.dev/gemini-api/docs/structured-output#limitations), [Google Provider Docs](https://ai-sdk.dev/providers/ai-sdk-providers/google)). Notice `RawDraftPathSchema` in [`ai.port.ts`](../../api/src/core/ports/ai.port.ts) has nested arrays with `.max(12)` / `.max(20)` and `.max(4000)` string bounds—always test schema acceptance on the target model or pass `providerOptions: { google: { structuredOutputs: false } }` as an escape hatch (sends `responseMimeType: 'application/json'` without `responseJsonSchema` while AI SDK still validates with Zod).
- **`groundingMetadata.groundingChunks` Caveat:** Even on Gemini 3/4 where Search + `responseJsonSchema` is supported in Preview, developers have observed cases where `groundingMetadata.groundingChunks` / `groundingSupports` return empty or omitted when constrained JSON decoding is active, or rare text-assembly quirks near citation segments.
- **Recommendation for Kora's `generateDraftPath`:**
  - **Quiz Generation (`generateQuiz`):** Does **not** use `googleSearch`. Switch immediately to `output: Output.object({ schema: ... })` (replacing manual `extractJsonObject(text)`).
  - **Draft Path Generation (`generateDraftPath`):** Because Kora validates and prunes every Resource URL via `UrlReachabilityPort` and does not strictly depend on `groundingSupports` byte offsets (though `groundingChunks` can be useful for verifying URLs came from search), you have two clean options on Gemini 3/4 (`gemini-4-hydrogen`):
    1. **Single-call Search + `Output.object`:** Works natively on Gemini 3/4 (`googleSearch` + `Output.object({ schema: RawDraftPathSchema })`), embedding deep-linked `url` strings directly in the JSON payload. Validate whether `RawDraftPathSchema` hits Google's schema-complexity limit and whether `sources` / `groundingChunks` are needed.
    2. **Two-step Retrieve-then-Structure (highest reliability for grounding + complex schemas):**
       - *Step 1:* `generateText` with `tools: { google_search: google.tools.googleSearch({}) }` (no `Output.object`, using a fast model like `gemini-3.5-flash-lite` or `gemini-4-hydrogen`) to gather verified topic resources + full `result.sources` / `groundingMetadata`.
       - *Step 2:* `generateText` with `output: Output.object({ schema: RawDraftPathSchema })` (no search tool) to synthesize the curriculum strictly from Step 1's retrieved URLs and facts—guaranteed `groundingChunks` access, zero `400` schema+search conflicts, and zero regex JSON extraction. Note that Step 1 incurs Google Search grounding billing only once per generation.

---

## 3. Current Gemini Model Tiers, Latency, Grounding, & Cost Trade-Offs (Dec 2026)

### 3.1 Lifecycle & Deprecation Alert for Kora's Current Default (`gemini-2.5-flash`)

- Google's [Deprecations](https://ai.google.dev/gemini-api/docs/deprecations) and [Changelog](https://ai.google.dev/gemini-api/docs/changelog) pages document major late-2026 transitions:
  - **`gemini-2.5-flash` & `gemini-2.5-pro`:** Deprecated / removed from Google AI Studio model selection; effective **December 1, 2026**, API requests to `gemini-2.5-flash` auto-route to **`gemini-3.5-flash-lite`**, and `gemini-2.5-pro` auto-routes to **`gemini-3.8-flash`** (with `gemini-2.5` access restricted for new projects).
  - **`gemini-3.8-flash`:** Transitional late-3.x Flash model phasing out (November 30, 2026 transition toward **`gemini-4-hydrogen`**).
  - **`gemini-4-argon`:** Deprecated effective **December 15, 2026**, auto-routing to **`gemini-4-carbon`**.
- **Action required for Kora:** Update `AI_MODEL` default in [`api/src/env.ts`](../../api/src/env.ts) from `"gemini-2.5-flash"` and split `GeminiAiAdapterConfig` so each `AiOperation` can bind to an appropriate model tier (and `thinkingConfig.thinkingLevel`—Gemini 3/4 models replace numeric `thinkingBudget` with `thinkingLevel`: `'minimal' | 'low' | 'medium' | 'high' | 'xhigh'`, and deprecate `temperature`/`topP`/`topK` on 3.5-lite/3.6/4.x ([Thinking Docs](https://ai.google.dev/gemini-api/docs/thinking), [Gemini 3.6 Release Notes](https://ai.google.dev/gemini-api/docs/generate-content/whats-new-gemini-3.6))).

### 3.2 Active Gemini Model Comparison Table

All token prices below are **Standard Paid Tier USD per 1M tokens** from [Gemini API Pricing](https://ai.google.dev/gemini-api/docs/pricing) and [Gemini API Models](https://ai.google.dev/gemini-api/docs/models):

| Tier & Model ID | Status (Dec 2026) | Input / Output (per 1M) | Context Window | Thinking Levels | Streaming Latency & Tool Reliability | Search Grounding Support & Cost |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Flash-Lite:** `gemini-3.5-flash-lite` | **Active (Recommended fast tier)** | `$0.30` / `$2.50` (`$0.03` cached) | 1M in / 65K out | `minimal` (default), `low`, `medium`, `high` | **Fastest**; built for low-TTFT chat, routing, extraction. Set `thinkingLevel: 'medium'` if running multi-step tool loops to avoid premature stop ([3.6/3.5-lite Migration](https://ai.google.dev/gemini-api/docs/generate-content/whats-new-gemini-3.6)). | Supported. 5,000 free queries/mo shared, then `$14 / 1,000` executed search queries ([Google Search Pricing](https://ai.google.dev/gemini-api/docs/generate-content/google-search)). |
| **Legacy Flash-Lite:** `gemini-2.5-flash-lite` | Legacy (restricted to past active users) | `$0.10` / `$0.40` (`$0.01` cached) | 1M in | Budget-based (`Off` default) | Ultra-low latency, but **no Search+JSON support** and lacks Gemini 3/4 tool-calling reliability. | Supported (no Search+Schema). 1,500 RPD free, then `$35 / 1,000` grounded prompts ([Pricing](https://ai.google.dev/gemini-api/docs/pricing)). |
| **Flash / Everyday Agent:** `gemini-4-hydrogen` | **Active (Recommended workhorse)** | `$1.50` / `$7.50` (`$0.075` cached) | 1M unified (long decode up to 1M) | `low`, `medium`, `high` (default), `xhigh` | **Fast**; strong multi-step tool reliability, structured outputs, and coding/curriculum synthesis. Use `thinkingLevel: 'low'` or `'medium'` for interactive guides to keep TTFT snappy. | Supported (including Search+Schema Preview). 5,000 free queries/mo shared, then `$14 / 1,000` queries. |
| **Legacy Flash (3.x):** `gemini-3.6-flash` | Active (superseded for agents by 4 Hydrogen) | `$0.75 / $3.75` through Dec 31, 2026; `$1.50 / $7.50` Jan 1, 2027 | 1M in | `minimal`, `low`, `medium` (default), `high` | Fast, supports `minimal` thinking unlike `3.8-flash`/`4-hydrogen`; transitional pricing ends Dec 31, 2026. | Supported (Search+Schema Preview). `$14 / 1,000` queries after 5k free/mo. |
| **Mid-Pro / High-Speed Reasoning:** `gemini-4-neon` | **Active** | `$3.00` / `$15.00` (`$0.15` cached) | 1M unified | `low`, `medium`, `high` (default), `xhigh` | Moderate latency; near-flagship reasoning optimized for long autonomous agent chains. | Supported. `$14 / 1,000` queries after 5k free/mo. |
| **Flagship / Pro:** `gemini-4-carbon` | **Active (Flagship)** | `$4.00` / `$20.00` (`$0.20` cached) | 1M unified | `low`, `medium` (default), `high` | Deliberate (highest TTFT); strongest architectural judgment & complex synthesis. Paid tier only. | Supported. `$14 / 1,000` queries after 5k free/mo. |

*Note on Search Grounding Billing:* Starting with Gemini 3 & 4, Google bills **per search query executed by the model** (`$14 / 1,000` queries after 5,000 free/month shared), rather than per prompt (`$35 / 1,000` prompts on 2.5) ([Google Search Docs](https://ai.google.dev/gemini-api/docs/generate-content/google-search)). A single `generateDraftPath` call that triggers 4–5 web searches bills 4–5 queries.

### 3.3 Per-Operation Mapping for Kora

| Kora Operation | Primary Priorities | Recommended Model & Thinking Config | Rationale |
| :--- | :--- | :--- | :--- |
| **Intake Chat** (`intake_chat`) | Sub-second streaming TTFT, cheap multi-turn dialogue, reliable 1–2 tool calls (`record_intake_context`, `signal_ready_to_generate`) | **`gemini-3.5-flash-lite`** with `thinkingLevel: 'low'` (or `'minimal'` if single-step, `'medium'` if tool calling proves under-triggered) | 5× cheaper input & 3× cheaper output than `gemini-4-hydrogen`; ultra-low streaming latency for conversational UX. |
| **Step Tutor Chat** *(planned)* | Interactive streaming Q&A scoped to a Step's Study Brief + Learner Notes; occasional quick clarification or quiz hint | **`gemini-3.5-flash-lite`** (`thinkingLevel: 'low'`) with optional escalation to **`gemini-4-hydrogen`** for deep code/concept debugging | Keeps high-frequency chat margins low while preserving fast streaming response times; context caching (`$0.03/1M`) helps if Path/Chapter context is large. |
| **Draft Path Generation** (`draft_path`) | High curriculum coherence, strict schema compliance, reliable Google Search grounding for deep-linked URLs (background job—TTFT less critical) | **`gemini-4-hydrogen`** (`thinkingLevel: 'medium'`) | Runs asynchronously (`202 Accepted` job), so ~2–5s higher thinking latency is invisible; far stronger instruction following for Kora's narrow-step and deep-link constraints than Flash-Lite. |
| **On-Demand Step Learning Guides** *(planned)* & **Quizzes** (`quiz_generate`) | Structured/Markdown quality, accurate conceptual questions & distractors, moderate cost | **`gemini-4-hydrogen`** (`thinkingLevel: 'low'` for Step guides if streamed on-demand; `'medium'` for Quizzes) — or `gemini-3.5-flash-lite` (`'medium'`) if cost-sensitive on high-volume guides | `gemini-4-hydrogen` at `'low'` keeps streaming TTFT responsive for on-demand guides while delivering noticeably higher pedagogical accuracy than Flash-Lite. |
| **Chapter Summaries** (`chapter_summary`) | Clean Markdown synthesis of Steps + Learner Notes | **`gemini-3.5-flash-lite`** (`thinkingLevel: 'low'`) or **`gemini-4-hydrogen`** (`thinkingLevel: 'low'`) | Straightforward summarization over provided text; `gemini-3.5-flash-lite` handles this cheaply with fast streaming. |

---

## 4. Concrete Recommendations for Kora Implementation

1. **Replace single `AI_MODEL` string with operation-tiered config** (e.g., `AI_MODEL_FAST=gemini-3.5-flash-lite`, `AI_MODEL_QUALITY=gemini-4-hydrogen`, keeping `AI_MODEL` as fallback/override) in [`api/src/env.ts`](../../api/src/env.ts) and [`GeminiAiAdapterConfig`](../../api/src/infra/ai/gemini-ai.adapter.ts).
2. **Adopt AI SDK v7 native primitives:**
   - Replace `system:` with `instructions:`, `result.fullStream` with `result.stream`, `onStepFinish` with `onStepEnd`, and `stepCountIs` with `isStepCount`.
   - Migrate `generateQuiz` to `Output.object({ schema })` immediately (no search tool needed).
   - Migrate `streamIntakeReply` to `result.stream` + server-executed Intake tools (`record_intake_context`, `signal_ready_to_generate`) so readiness and preferences are structured events rather than turn-count heuristics or text parsing.
3. **Choose explicit Search + Schema strategy for `generateDraftPath`:** Use `gemini-4-hydrogen` (supporting Gemini 4 Search + Schema Preview) and verify via integration tests whether single-call `Output.object` + `google.tools.googleSearch({})` satisfies `RawDraftPathSchema` without schema-complexity `400`s or missing URLs; if `groundingChunks` or schema limits bite, adopt the two-step retrieve-then-structure pattern cleanly inside `GeminiAiAdapter.generateDraftPath`.
4. **Update Google provider options for Gemini 3/4:** Remove `temperature` / `topP` / `topK` overrides (deprecated on `gemini-3.5-flash-lite` / `gemini-4-*`) and pass `providerOptions.google.thinkingConfig.thinkingLevel` instead of `thinkingBudget`.

---

## Primary Sources

- Vercel AI SDK v7 Migration Guide: https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0
- Vercel AI SDK Core — Tool Calling (`stopWhen`, `isStepCount`, `onStepEnd`, `tool`): https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling
- Vercel AI SDK Core — `hasToolCall`: https://ai-sdk.dev/docs/reference/ai-sdk-core/has-tool-call
- Vercel AI SDK Core — Generating Structured Data (`Output.object`): https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data
- Vercel AI SDK Troubleshooting — Tool Calling with Structured Outputs: https://ai-sdk.dev/docs/troubleshooting/tool-calling-with-structured-outputs
- Vercel AI SDK UI — Streaming Custom Data & `createUIMessageStream`: https://ai-sdk.dev/docs/ai-sdk-ui/streaming-data and https://ai-sdk.dev/docs/reference/ai-sdk-ui/create-ui-message-stream
- Vercel AI SDK UI — `createUIMessageStreamResponse` & Message Metadata: https://ai-sdk.dev/docs/reference/ai-sdk-ui/create-ui-message-stream-response and https://ai-sdk.dev/docs/ai-sdk-ui/message-metadata
- Vercel AI SDK Google Provider (`@ai-sdk/google`): https://ai-sdk.dev/providers/ai-sdk-providers/google
- Google Gemini API — Models & `gemini-3.5-flash-lite`: https://ai.google.dev/gemini-api/docs/models and https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite
- Google Gemini API — Pricing: https://ai.google.dev/gemini-api/docs/pricing
- Google Gemini API — Deprecations & Changelog: https://ai.google.dev/gemini-api/docs/deprecations and https://ai.google.dev/gemini-api/docs/changelog
- Google Gemini API — Structured Output & Limitations: https://ai.google.dev/gemini-api/docs/structured-output and https://ai.google.dev/gemini-api/docs/structured-output#limitations
- Google Gemini API — Tools & Gemini 3 Structured Outputs with Search: https://ai.google.dev/gemini-api/docs/tools and https://ai.google.dev/gemini-api/docs/generate-content/gemini-3
- Google Gemini API — Grounding with Google Search & Pricing: https://ai.google.dev/gemini-api/docs/generate-content/google-search
- Google Gemini API — Thinking & Gemini 3.6/3.5-Lite Migration: https://ai.google.dev/gemini-api/docs/thinking and https://ai.google.dev/gemini-api/docs/generate-content/whats-new-gemini-3.6
