# Kora Flow Studio user guide

This guide explains how to use Kora Flow Studio step by step, even if you have never written code or used a formal verification tool.

---

## What Flow Studio is

Flow Studio is a safe, local simulator for Kora's product workflows.

Before engineers build or change a feature (such as saving notes, generating a learning path, or submitting a quiz), Flow Studio lets anyone on the team:

- View the full journey as a diagram instead of reading code.
- Click through every step like a real user to see what happens next.
- Automatically check edge cases to prove a user cannot get stuck, lose data, or trigger an impossible state.
- Draft a new flow in plain English with the built-in AI assistant.

> Clicking around in Flow Studio runs in memory on your own computer. It never changes the live Kora app, never touches a real database, and never saves files to the project unless you review and approve them.

---

## Plain-English glossary

Use this table to translate labels you see on screen:

| Term on screen | Meaning |
|---|---|
| **Model** | A flow blueprint. The rules describing how one feature behaves from start to finish. |
| **State** / **Stage** | A step or situation in the flow (for example, Editing, Saving, or Failed). |
| **Action** | A user click, background job, or event that moves the flow forward (for example, Click Save or Network fails). |
| **Invariant** | A safety rule that must always stay true, regardless of event order (for example, "a user can never be graded twice"). |
| **Scenario** | A named journey test. A specific sequence of steps you expect to work every time. |
| **Trace** | A step-by-step replay showing how the flow reached a specific point from the start. |
| **Play Mode** | The interactive simulator where you step through the flow one click at a time. |
| **Why blocked?** | A list showing why a button or action is not allowed right now, with the exact condition that failed. |
| **Flow Architect** | The built-in AI assistant inside the **Architect** tab that turns a plain-English description into a checked flow blueprint. |
| **Tier A** | A single-feature or UI flow (for example, autosaving notes, a form, or a modal state). |
| **Tier B** | A multi-step backend or background workflow (for example, generating a Draft Path across multiple services). |
| **Anti-Vacuity Gate** | An automatic quality check proving your safety rules test real situations instead of passing because nothing happens. |

---

## 1. Starting Flow Studio and finding your way around

### Start the app

1. Open a terminal inside the Kora repository folder.
2. Run:

   ```sh
   pnpm --dir tools/flow-studio dev
   ```

3. Open your browser and go to:

   ```text
   http://127.0.0.1:4311
   ```

   A local helper server also runs on `http://127.0.0.1:4310`. Everything stays on your machine.

   To run the production build from a single port (`http://127.0.0.1:4310`):

   ```sh
   pnpm --dir tools/flow-studio build && pnpm --dir tools/flow-studio start
   ```

### Understand the three columns

1. **Left sidebar** displays the active-model switcher at the top, followed by the active model's safety rules (**Invariants**), named **Scenarios**, **Model Health** checks, and **Group by variables** controls.
2. **Middle panel** has two tabs at the top:
   - **Code** shows the underlying blueprint file for engineers.
   - **Architect** opens the plain-English AI assistant for designing new flows.
3. **Right canvas (Flow Map)** renders stages (each with a short plain-English description), arrows (with hover descriptions), status badges, and replay controls.

### Keyboard navigation and workspace layout

- **Switch models (`⌘K` / `Ctrl+K`)**: Click the active-model switcher at the top of the sidebar (or press `⌘K` / `Ctrl+K`) to open a searchable model picker grouped by repository folder (`api/`, `web/`, `.agents/skills/`, `tools/flow-studio/`). Each row shows the model's status dot, title, short path, format badge, and state count. Use arrow keys and `Enter` to select, `Esc` to close, or pick **+ New scratch flow** to start an in-memory draft.
- **Collapse the sidebar (`⌘B` / `Ctrl+B`)**: Click the sidebar toggle button on the left side of the top toolbar (or press `⌘B` / `Ctrl+B`) to collapse the left sidebar completely to `0px` and give the editor and diagram full viewport width. While collapsed, a compact active-model switcher pill (`⌘K`) appears in the top toolbar so you can see and switch models without expanding the sidebar.
- **Focus Graph / Focus Code / Split**: Use the layout toggle in the top-right toolbar to focus solely on the diagram or code panel, and click **Split** to bring both panes back.

---

## 2. How to view and explore existing flows

Follow these steps whenever you want to understand or review an existing workflow.

### Step 1. Open a flow

1. Click the active-model switcher at the top of the **Left sidebar** (or press `⌘K` / `Ctrl+K`).
2. Search or browse by folder and select one of the 10 repository flows (including `IntakeGeneration`, `ProgressMutations`, `app-navigation-auth`, `intake-workspace`, `step-note-autosave`, `step-quiz`, `modal-sse-panel`, `step-tutor-sse`, `session-feedback-hud`, and `path-lifecycle-settings`).
3. Wait for the check to finish. Look at the badge in the top-right header of the Flow Map:
   - Green `<N>/<N> invariants hold` means every safety rule passed.
   - Red `<N>/<N> broken` means at least one safety rule can be violated.
4. Click **Fit view** to center the diagram on screen.

### Step 2. Read the Flow Map

- **Boxes (stages)** represent situations the user or system can be in.
  - `INIT` marks where the flow starts.
  - `END` marks where the flow finishes.
- **Arrows** show transitions from one stage to another.
- **Click any box or arrow** to open the Inspector panel on the right:
  - It shows the stage status (`holds`, `mayBreak`, or `breaks`), details, and concrete examples.
  - Click **Walk shortest path here** on any stage to open **Play Mode** with the shortest route to that stage loaded.

### Step 3. Click through the flow in Play Mode

1. Click **Play** in the top toolbar (or click **Walk shortest path here** inside a stage Inspector).
2. Read the **Domain preview** card, when defined, to see a simplified mock-up of what the user sees right now.
3. Under **Enabled actions**, review the buttons available from this step:
   - Hover over a button to preview what changes before you click.
   - Click a button to take that step and move forward.
4. Backtrack or explore another branch anytime:
   - Click **Undo** to step back once.
   - Click **Reset** to return to the start.
   - Click any earlier step in the breadcrumb trail to rewind and try another choice.
5. Expand **Why blocked?** to see actions that are not allowed right now and the exact condition blocking each one.
6. Optional: click **Save trace as scenario** to copy the journey you walked as a reusable scenario snippet.
7. Click **Exit Play** or the close button when you finish.

### Step 4. Read the replay in plain English

When you are in **Play Mode**, watching a **Scenario**, or inspecting a broken safety rule, a replay deck opens at the bottom of the Flow Map. Switch between its three views:

- **Story Cards** (best for non-technical readers) reads like a step-by-step storyboard in plain English.
- **Actor Sequence Diagram** shows who talked to whom (for example, `Learner` to `API`) in order from top to bottom.
- **Diff Table** lists the exact values that changed at each step.

Click the **Preview** toggle inside the deck to see the **Domain preview** card for whichever step is selected.

### Step 5. Check Scenarios and Model Health

Scroll down in the **Left sidebar** to review the health summary for the open flow:

- **Scenarios** lists named journeys expected to work every time.
  - `pass` means the flow completes the journey.
  - `fail` means the journey breaks.
  - `bounded` means exploration stopped early at a safety limit.
  - Click **Show witness trace** on a scenario to replay its exact recorded steps on the map (including round-trip journeys that return to an earlier state).
- **Model Health** checks each action, scenario action coverage, and every reachable ending:
  - `ok` fires normally and moves the flow forward.
  - `stutter` fires but leaves every variable unchanged.
  - `bfs-shadow` fires and changes state, though the quick summary badge could not confirm uniqueness on its own (expected on back/reset/recovery actions; on forward actions, check whether a direct entry path or warm-state transition is missing).
  - `dead` (red) can never happen in any reachable situation. This usually signals a bug or an overly strict rule.
  - **Scenario coverage** lists how many declared actions are exercised by passing scenarios and highlights uncovered actions so missing entry paths stand out.
  - Under **Terminal outcomes**, click **Show shortest example trace** to watch how a user reaches that ending.
  - Click **Run Vacuity & Fault Audit** to inject a few temporary bugs in memory and verify that the flow's safety rules catch them.

---

## 3. How to create a new flow

Use **Option A** to describe a feature in plain English and let the AI draft the blueprint. Use **Option B** to edit the blueprint code directly.

### Option A. Guided creation with the Flow Architect (recommended)

1. In the middle panel header, click the **Architect** tab next to **Code**.
2. Choose a **Tier** at the top of the panel:
   - **Tier A** fits a single screen or UI behavior (autosaving notes, forms, modal states).
   - **Tier B** fits a multi-step backend or background process (queues, retries, multiple services).
3. Pick an available AI tool from the **ACP provider** dropdown (`agy`, `gemini`, or `agent`).
   - If the pane displays "No local ACP CLI detected", ask an engineer to install one of those CLIs or set `FLOW_STUDIO_ACP_COMMAND`. You can still view, play, and check every existing flow without it.
4. Fill in the **Flow Brief** in plain English (it starts expanded on a blank session, auto-collapses into a compact summary bar with its title and counts after your first message so the chat gets more room, and can be toggled anytime with **Edit** / **Collapse**). Example:
   - **Title**: `Quiz Submission`
   - **Actors (comma-separated)**: `Learner, API`
   - **States**: `Editing, Submitting, Graded, RetryNeeded`
   - **Invariants**: `Never grade twice, Failed submit allows retry`
5. Type notes or questions in the chat box to discuss edge cases, or click **Generate draft now** to build the first version right away.
   - Flow Architect replies render formatted Markdown (headings, bold/italic, bullet and numbered lists, inline code, fenced code blocks, tables, blockquotes, and safe `http:`, `https:`, or `mailto:` links) with raw HTML and unsafe URLs neutralized. Your own sent messages stay plain text.
   - Live thoughts, tool calls, and sandbox permission decisions appear in an activity card attached to the bottom of the active reply right above the composer. The thread auto-scrolls while you stay at the bottom and pauses if you scroll up (with a **Jump to latest** button to re-pin). When a turn completes, fails, or is cancelled, the card auto-collapses into an expandable **Thinking (N updates)** disclosure.
6. Watch the **Flow Map** on the right update with the draft.
   - **Keep working while it drafts:** Switching to **Code**, **Focus Graph**, **Play Mode**, or another model never cancels a running generation. A live **Running** status indicator stays on the **Architect** tab (and a jump-back pill appears in the top toolbar in **Focus Graph** mode). When a background draft finishes, it waits behind **Draft ready — View** so it never overwrites the flow you are currently viewing.
   - **Survives page reloads:** The active session ID is kept for the current browser tab, so refreshing the page automatically re-attaches and replays your conversation and any in-flight turn (stale sessions after a local server restart reset quietly to a blank session). Detached turns enforce a 5-minute safety timeout (configurable via `FLOW_STUDIO_ACP_TURN_TIMEOUT_MS`), and clicking **New session** starts fresh once a turn finishes.
7. Sanity-check the draft yourself:
   - Click **Play** in the top toolbar.
   - Switch the bottom replay deck to **Story Cards**.
   - Click through both happy paths and error paths. Expand **Why blocked?** if something behaves unexpectedly.
   - Reply to the Flow Architect in chat if anything looks wrong or missing.
8. Read the **Plain-English Contract Card** to verify each rule matches what you meant.
9. Check the **Anti-Vacuity Gate**:
   - `Pass` means the draft is ready to save.
   - `Warnings` or `Missing` means you should review the listed issues and ask the Flow Architect to fix them (or run `audit_draft_vacuity`) before saving. You can only bypass the gate by checking **Override & Save Anyway**.
10. Click **Review & Save Proposal**, inspect the proposed files and changes, and confirm to save them to the repository.

> The Flow Architect runs inside a permission sandbox. It can read flows and test drafts in memory, and it logs every call inside each reply's **Thinking (N updates)** disclosure under **Sandbox permissions**. It cannot run shell commands or write files to your computer without your explicit approval in **Review & Save Proposal**.

### Option B. Quick manual draft (`+ New Scratch Flow`)

1. Switch to the **Code** tab in the middle panel.
2. Click **+ New Scratch Flow**. The `Scratch (in memory)` badge shows nothing is saved to disk yet.
3. Edit the blueprint. With **Auto-run ON**, the Flow Map updates as you type (or click **Run** / press `Cmd/Ctrl+Enter`).
4. Click **Revert** to undo unsaved changes.
5. When ready, click **Save As...**, pick a repository path, and save. Save later edits with **Save** (`Cmd/Ctrl+S`).

---

## 4. Turning a verified flow into code and tests

Once product and engineering agree on a flow, engineers use these tools to hand it off into implementation.

### Promote to TDD

Click **Promote to TDD** in the top toolbar after a flow finishes checking:

- **Tier A** (TypeScript `*.tla.ts` models) generates red-first Vitest tests covering key paths and invariants, previews the diff before writing, writes `.machine.test.ts` or `.model.test.ts` files only under `api/src` or `web/src` (non-overwrite by default), and exports an ITF JSON fixture (`EXPORT-ONLY`).
- **Tier B** (`.tla` protocol specs) generates a Markdown handoff pack with the covering trace summary, Java TLC cross-check command, and runtime trace-validation instructions.

### Java TLC cross-check and runtime trace validation (Tier B)

When viewing a `.tla` model (such as `IntakeGeneration.tla`), two extra buttons appear in the Flow Map header:

- **Java TLC Cross-Check** runs Java TLC alongside the built-in checker and shows a comparison banner (`match`, `mismatch`, `error`, or `unavailable`). Configure `JAVA` and `TLA2TOOLS` environment variables, or install them with `mise`.
- **Validate Trace** accepts a pasted or uploaded NDJSON log from the running app (one JSON state object per line). Flow Studio builds a temporary trace-validation module and, when the app diverges from the blueprint, opens the divergence step and variable diff in the replay deck.

### Headless CI check

Run every discovered flow, safety rule, scenario, dead-action, and scenario-coverage check from the command line:

```sh
pnpm --dir tools/flow-studio check:models
```

Formal model files (`*.tla.ts`, `*.machine.ts`, `*.view.mjs`, `*.tla`, and `*/model/*.cfg`, excluding `tools/flow-studio/tests/` and `node_modules/`) are human-gated. Antigravity's `.agents/hooks.json` prompts before edits to model or guard files, and `lefthook.yml` blocks commits touching them unless `ALLOW_MODEL_EDIT=1` is set after explicit approval.

### External AI agents (loopback MCP)

While Flow Studio is running, it exposes a stateless, non-destructive Streamable HTTP MCP server at:

```text
http://127.0.0.1:4310/mcp
```

Connected agents can call 7 tools without writing to disk: `list_models`, `read_model`, `update_flow_brief`, `check_draft`, `audit_draft_vacuity`, `simulate_trace`, and `propose_save_and_tdd_kit`.

### Adding plain-English views (`.view.mjs`)

To add actor names, step narration, named scenarios, plain-English descriptions, and visual **Domain preview** cards to a flow, add a sibling `<ModelName>.view.mjs` file next to the model.

Flow Studio supports three optional, backward-compatible description exports on `.view.mjs` modules. Each export can be either a plain lookup object or a function:

- **`stateDescriptions`**: `{ [bucketLabel]: string }` or `(bucketLabel, vars) => string` — shown clamped on graph stage cards (with full text on hover) and in full inside the Node Inspector drawer.
- **`actionDescriptions`**: `{ [actionName]: string }` or `(action, fromVars, toVars) => string` — shown in edge hover tooltips, the Edge Inspector's collapsed actions list, the Node Inspector's self-loop actions list, Play Mode action cards, and the Model Health **Actions** list.
- **`invariantDescriptions`**: `{ [invariantName]: string }` or `(invariantName) => string` — shown as a clamped subtitle under each rule in the sidebar **Invariants** list (with full text on hover) and in full alongside violated invariants in the Inspector and Trace Play Deck header.

If a model omits a view module or leaves any description blank, Flow Studio generates a readable plain-English fallback automatically (including a built-in explanation for `Deadlock`). When a view module exists, `pnpm --dir tools/flow-studio check:models` emits non-blocking `[WARN]` messages for any observed state, action, or invariant missing an authored description. All returned description strings are sanitized inside Flow Studio's view sandbox.

Reference examples:

- [IntakeGeneration.view.mjs](../.agents/skills/verify-intake-generation/model/IntakeGeneration.view.mjs)
- [step-note-autosave.view.mjs](../web/src/features/progress/model/step-note-autosave.view.mjs)

---

## 5. Troubleshooting and FAQ

### Can I break Kora by clicking around in Flow Studio?
No. Flow Studio is a separate local tool excluded from production deployments. Exploring flows, stepping through Play Mode, and chatting with the Flow Architect happen in memory. Files change only when you click **Save** or approve a proposal dialog.

### How do I avoid looking at code?
Click **Focus Graph** in the top-right toolbar to hide the **Code** / **Architect** panel. Use **Play Mode**, **Story Cards**, and the **Domain preview** card to review flows in plain English.

### What does a `State cap` or `Timeout cap` banner mean?
Flow Studio stopped exploring early to keep your computer responsive on a large flow. Increase **Max states** or **Timeout (ms)** in the top toolbar and click **Run** to explore further.

### Why is an action missing or greyed out in Play Mode?
Some actions only unlock when specific conditions hold (for example, you cannot retry before a failure occurs). Expand **Why blocked?** in the Play Mode panel to see the exact failing condition.

### The Architect tab says "No local ACP CLI detected". What should I do?
Ask an engineer to install Antigravity (`agy`), Gemini CLI (`gemini`), or Cursor (`agent`), or set `FLOW_STUDIO_ACP_COMMAND`. You can still view existing flows, click through Play Mode, inspect Scenarios and Model Health, and run checks without an AI CLI.

### `Java TLC Cross-Check` returned `unavailable`. Is something broken?
No. That optional cross-check runs only when a Java JDK and `tla2tools.jar` are installed (via `JAVA` and `TLA2TOOLS` environment variables or `mise`). The built-in checker still verifies the flow.
