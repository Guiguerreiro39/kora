import { describe, expect, it } from "vitest";
import {
  createInitialNoteAutosaveState,
  type NoteAutosaveEvent,
  type NoteAutosaveMachineState,
  shouldWarnBeforeUnload,
  stepNoteAutosave,
  transitionNoteAutosave,
} from "@/features/progress/model/step-note-autosave.machine";

type DraftContent = "v0" | "v1" | "v2";
const DRAFTS: readonly DraftContent[] = ["v0", "v1", "v2"];

function enabledEvents(
  state: NoteAutosaveMachineState<DraftContent>,
): NoteAutosaveEvent<DraftContent>[] {
  const events: NoteAutosaveEvent<DraftContent>[] = [];
  if (!state.unmounted) {
    for (const next of DRAFTS) {
      events.push({ type: "edit", next });
    }
    if (state.timerPending) {
      events.push({ type: "timerFire" });
    }
    events.push({ type: "flush" }, { type: "retry" }, { type: "unmount" });
  }
  if (state.inFlight !== null) {
    events.push({ type: "saveSucceeded" }, { type: "saveFailed" });
  }
  return events;
}

describe("stepNoteAutosave pure state machine", () => {
  it("satisfies all four TLA+ safety invariants across every reachable bounded state", () => {
    const initial = createInitialNoteAutosaveState<DraftContent>("v0");
    const visited = new Map<string, NoteAutosaveMachineState<DraftContent>>();
    const queue: NoteAutosaveMachineState<DraftContent>[] = [initial];
    visited.set(JSON.stringify(initial), initial);

    while (queue.length > 0) {
      const current = queue.shift();
      if (current === undefined) break;

      // SavingStatusExplained
      if (current.status === "saving") {
        expect(current.inFlight !== null || current.timerPending || current.unmounted).toBe(true);
      }
      // SavedMatchesDraft
      if (current.status === "saved") {
        expect(current.draft).toBe(current.lastSaved);
        expect(current.inFlight).toBeNull();
      }
      // IdleNoInFlight
      if (current.inFlight !== null && !current.unmounted) {
        expect(current.status).toBe("saving");
      }
      // NoTimerWhileUnmounted
      if (current.unmounted) {
        expect(current.timerPending).toBe(false);
      }

      for (const event of enabledEvents(current)) {
        const next = stepNoteAutosave(current, event);
        const key = JSON.stringify(next);
        if (!visited.has(key)) {
          visited.set(key, next);
          queue.push(next);
        }
      }
    }

    expect(visited.size).toBeGreaterThan(10);
  });

  it("clears saving status and beforeunload warning when reverting draft during post-save re-debounce", () => {
    let state = createInitialNoteAutosaveState<DraftContent>("v0");
    state = stepNoteAutosave(state, { type: "edit", next: "v1" });
    state = stepNoteAutosave(state, { type: "timerFire" });
    state = stepNoteAutosave(state, { type: "edit", next: "v2" });

    // Older save ("v1") succeeds while draft is "v2": stays "saving" with re-debounce timer pending
    const afterSuccess = transitionNoteAutosave(state, { type: "saveSucceeded" });
    expect(afterSuccess.state).toEqual({
      draft: "v2",
      lastSaved: "v1",
      inFlight: null,
      status: "saving",
      timerPending: true,
      unmounted: false,
    });
    expect(afterSuccess.effects).toEqual([
      { type: "cacheSavedNote", updateNoteCache: false },
      { type: "scheduleTimer" },
    ]);

    // Reverting draft back to lastSaved ("v1") clears the timer and exits "saving" to "idle"
    const afterRevert = transitionNoteAutosave(afterSuccess.state, { type: "edit", next: "v1" });
    expect(afterRevert.state).toEqual({
      draft: "v1",
      lastSaved: "v1",
      inFlight: null,
      status: "idle",
      timerPending: false,
      unmounted: false,
    });
    expect(afterRevert.effects).toEqual([{ type: "clearTimer" }, { type: "restoreConfirmedNote" }]);
    expect(shouldWarnBeforeUnload(afterRevert.state)).toBe(false);
  });

  it("rolls back optimistic cache before flushing newer edits when an in-flight save fails after unmount", () => {
    let state = createInitialNoteAutosaveState<DraftContent>("v0");
    state = stepNoteAutosave(state, { type: "edit", next: "v1" });
    state = stepNoteAutosave(state, { type: "timerFire" });
    state = stepNoteAutosave(state, { type: "edit", next: "v2" });
    state = stepNoteAutosave(state, { type: "unmount" });

    const failed = transitionNoteAutosave(state, { type: "saveFailed" });
    expect(failed.state.inFlight).toBeNull();
    expect(failed.state.timerPending).toBe(false);
    expect(failed.state.unmounted).toBe(true);
    expect(failed.effects).toEqual([
      { type: "rollbackOptimisticNote" },
      { type: "flushDirect", content: "v2" },
    ]);
  });

  it("caches optimistic draft on flush while a save is in flight without starting a second save", () => {
    let state = createInitialNoteAutosaveState<DraftContent>("v0");
    state = stepNoteAutosave(state, { type: "edit", next: "v1" });
    state = stepNoteAutosave(state, { type: "timerFire" });
    state = stepNoteAutosave(state, { type: "edit", next: "v2" });

    const flushed = transitionNoteAutosave(state, { type: "flush" });
    expect(flushed.state.inFlight).toBe("v1");
    expect(flushed.state.status).toBe("saving");
    expect(flushed.effects).toEqual([
      { type: "clearTimer" },
      { type: "cacheOptimisticNote", content: "v2" },
    ]);
  });
});
