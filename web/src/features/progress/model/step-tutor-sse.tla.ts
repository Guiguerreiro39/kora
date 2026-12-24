import {
  createInitialStepTutorSseState,
  stepTutorSse,
  type TutorDraftState,
  type TutorThreadState,
  type TutorTurnState,
} from "./step-tutor-sse.machine.ts";

const initial = createInitialStepTutorSseState();

let thread: TutorThreadState = initial.thread;
let turn: TutorTurnState = initial.turn;
let draft: TutorDraftState = initial.draft;
let mounted: boolean = initial.mounted;

function apply(next: typeof initial): void {
  thread = next.thread;
  turn = next.turn;
  draft = next.draft;
  mounted = next.mounted;
}

export function typeDraft(): void {
  if (!mounted || draft === "typed" || turn === "resetting") return;
  apply(stepTutorSse({ thread, turn, draft, mounted }, { type: "typeDraft" }));
}

export function clearDraft(): void {
  if (!mounted || draft === "empty") return;
  apply(stepTutorSse({ thread, turn, draft, mounted }, { type: "clearDraft" }));
}

export function receiveStudyGuidePrompt(): void {
  if (!mounted || turn === "resetting" || (turn === "streaming" && draft === "typed")) {
    return;
  }
  apply(stepTutorSse({ thread, turn, draft, mounted }, { type: "receiveStudyGuidePrompt" }));
}

export function sendTurn(): void {
  if (!mounted || draft !== "typed" || (turn !== "idle" && turn !== "error")) return;
  apply(stepTutorSse({ thread, turn, draft, mounted }, { type: "sendTurn" }));
}

export function turnDone(): void {
  if (!mounted || turn !== "streaming") return;
  apply(stepTutorSse({ thread, turn, draft, mounted }, { type: "turnDone" }));
}

export function turnFailRestoreDraft(): void {
  if (!mounted || turn !== "streaming") return;
  apply(stepTutorSse({ thread, turn, draft, mounted }, { type: "turnFailRestoreDraft" }));
}

export function startReset(): void {
  if (!mounted || thread !== "populated" || turn !== "idle") return;
  apply(stepTutorSse({ thread, turn, draft, mounted }, { type: "startReset" }));
}

export function resetDone(): void {
  if (!mounted || turn !== "resetting") return;
  apply(stepTutorSse({ thread, turn, draft, mounted }, { type: "resetDone" }));
}

export function resetFailed(): void {
  if (!mounted || turn !== "resetting") return;
  apply(stepTutorSse({ thread, turn, draft, mounted }, { type: "resetFailed" }));
}

export function unmountTutor(): void {
  if (!mounted) return;
  apply(stepTutorSse({ thread, turn, draft, mounted }, { type: "unmountTutor" }));
}

export function ResetRequiresPopulatedThread(): boolean {
  if (turn === "resetting") {
    return thread === "populated";
  }
  return true;
}

export function UnmountedStopsActiveWork(): boolean {
  if (!mounted) {
    return turn === "idle";
  }
  return true;
}

export function ErrorRestoresDraft(): boolean {
  if (turn === "error") {
    return draft === "typed";
  }
  return true;
}

export function ResettingDoesNotStream(): boolean {
  return !(turn === "resetting" && !mounted);
}
