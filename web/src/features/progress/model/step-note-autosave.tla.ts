import {
  createInitialNoteAutosaveState,
  type NoteSaveStatus,
  stepNoteAutosave,
} from "./step-note-autosave.machine.ts";

type DraftContent = "v0" | "v1" | "v2";

const initial = createInitialNoteAutosaveState<DraftContent>("v0");

let draft: DraftContent = initial.draft;
let lastSaved: DraftContent = initial.lastSaved;
let inFlight: DraftContent | null = initial.inFlight;
let status: NoteSaveStatus = initial.status;
let timerPending: boolean = initial.timerPending;
let unmounted: boolean = initial.unmounted;

export function edit(next: DraftContent): void {
  if (unmounted) return;
  const nextState = stepNoteAutosave(
    { draft, lastSaved, inFlight, status, timerPending, unmounted },
    { type: "edit", next },
  );
  draft = nextState.draft;
  lastSaved = nextState.lastSaved;
  inFlight = nextState.inFlight;
  status = nextState.status;
  timerPending = nextState.timerPending;
  unmounted = nextState.unmounted;
}

export function timerFire(): void {
  if (!timerPending || unmounted) return;
  const nextState = stepNoteAutosave(
    { draft, lastSaved, inFlight, status, timerPending, unmounted },
    { type: "timerFire" },
  );
  draft = nextState.draft;
  lastSaved = nextState.lastSaved;
  inFlight = nextState.inFlight;
  status = nextState.status;
  timerPending = nextState.timerPending;
  unmounted = nextState.unmounted;
}

export function flush(): void {
  if (unmounted) return;
  const nextState = stepNoteAutosave(
    { draft, lastSaved, inFlight, status, timerPending, unmounted },
    { type: "flush" },
  );
  draft = nextState.draft;
  lastSaved = nextState.lastSaved;
  inFlight = nextState.inFlight;
  status = nextState.status;
  timerPending = nextState.timerPending;
  unmounted = nextState.unmounted;
}

export function retry(): void {
  if (unmounted) return;
  const nextState = stepNoteAutosave(
    { draft, lastSaved, inFlight, status, timerPending, unmounted },
    { type: "retry" },
  );
  draft = nextState.draft;
  lastSaved = nextState.lastSaved;
  inFlight = nextState.inFlight;
  status = nextState.status;
  timerPending = nextState.timerPending;
  unmounted = nextState.unmounted;
}

export function saveSucceeded(): void {
  if (inFlight === null) return;
  const nextState = stepNoteAutosave(
    { draft, lastSaved, inFlight, status, timerPending, unmounted },
    { type: "saveSucceeded" },
  );
  draft = nextState.draft;
  lastSaved = nextState.lastSaved;
  inFlight = nextState.inFlight;
  status = nextState.status;
  timerPending = nextState.timerPending;
  unmounted = nextState.unmounted;
}

export function saveFailed(): void {
  if (inFlight === null) return;
  const nextState = stepNoteAutosave(
    { draft, lastSaved, inFlight, status, timerPending, unmounted },
    { type: "saveFailed" },
  );
  draft = nextState.draft;
  lastSaved = nextState.lastSaved;
  inFlight = nextState.inFlight;
  status = nextState.status;
  timerPending = nextState.timerPending;
  unmounted = nextState.unmounted;
}

export function unmount(): void {
  if (unmounted) return;
  const nextState = stepNoteAutosave(
    { draft, lastSaved, inFlight, status, timerPending, unmounted },
    { type: "unmount" },
  );
  draft = nextState.draft;
  lastSaved = nextState.lastSaved;
  inFlight = nextState.inFlight;
  status = nextState.status;
  timerPending = nextState.timerPending;
  unmounted = nextState.unmounted;
}

export function SavingStatusExplained(): boolean {
  if (status === "saving") {
    return inFlight !== null || timerPending || unmounted;
  }
  return true;
}

export function SavedMatchesDraft(): boolean {
  if (status === "saved") {
    return draft === lastSaved && inFlight === null;
  }
  return true;
}

export function IdleNoInFlight(): boolean {
  if (inFlight !== null && !unmounted) {
    return status === "saving";
  }
  return true;
}

export function NoTimerWhileUnmounted(): boolean {
  if (unmounted) {
    return !timerPending;
  }
  return true;
}
