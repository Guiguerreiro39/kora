import {
  createInitialSessionFeedbackHudState,
  type HudKind,
  type PendingCommitStatus,
  type ResourceState,
  type StepId,
  stepSessionFeedbackHud,
} from "./session-feedback-hud.machine.ts";

const initial = createInitialSessionFeedbackHudState();

let hudKind: HudKind = initial.hudKind;
let pendingCommit: PendingCommitStatus = initial.pendingCommit;
let resourceState: ResourceState = initial.resourceState;
let deleteCalls: 0 | 1 | 2 = initial.deleteCalls;
let justStep: StepId = initial.justStep;
let badgeStep: StepId = initial.badgeStep;

function apply(next: typeof initial): void {
  hudKind = next.hudKind;
  pendingCommit = next.pendingCommit;
  resourceState = next.resourceState;
  deleteCalls = next.deleteCalls;
  justStep = next.justStep;
  badgeStep = next.badgeStep;
}

export function tickStep1(): void {
  if (hudKind === "tick_undo" && justStep === "s1") return;
  apply(
    stepSessionFeedbackHud(
      { hudKind, pendingCommit, resourceState, deleteCalls, justStep, badgeStep },
      { type: "tickStep1" },
    ),
  );
}

export function unlockBadgeForStep1(): void {
  if (justStep !== "s1" || badgeStep === "s1") return;
  apply(
    stepSessionFeedbackHud(
      { hudKind, pendingCommit, resourceState, deleteCalls, justStep, badgeStep },
      { type: "unlockBadgeForStep1" },
    ),
  );
}

export function requestRemoveResource(): void {
  if (resourceState !== "present" || pendingCommit === "armed") return;
  apply(
    stepSessionFeedbackHud(
      { hudKind, pendingCommit, resourceState, deleteCalls, justStep, badgeStep },
      { type: "requestRemoveResource" },
    ),
  );
}

export function undoHud(): void {
  if (hudKind !== "tick_undo" && hudKind !== "resource_undo") return;
  apply(
    stepSessionFeedbackHud(
      { hudKind, pendingCommit, resourceState, deleteCalls, justStep, badgeStep },
      { type: "undoHud" },
    ),
  );
}

export function hudTimerExpire(): void {
  if (hudKind === "empty") return;
  apply(
    stepSessionFeedbackHud(
      { hudKind, pendingCommit, resourceState, deleteCalls, justStep, badgeStep },
      { type: "hudTimerExpire" },
    ),
  );
}

export function dismissHud(): void {
  if (hudKind === "empty") return;
  apply(
    stepSessionFeedbackHud(
      { hudKind, pendingCommit, resourceState, deleteCalls, justStep, badgeStep },
      { type: "dismissHud" },
    ),
  );
}

export function clearJust(): void {
  if (justStep === "none" && badgeStep === "none") return;
  apply(
    stepSessionFeedbackHud(
      { hudKind, pendingCommit, resourceState, deleteCalls, justStep, badgeStep },
      { type: "clearJust" },
    ),
  );
}

export function postNotice(): void {
  if (hudKind === "notice") return;
  apply(
    stepSessionFeedbackHud(
      { hudKind, pendingCommit, resourceState, deleteCalls, justStep, badgeStep },
      { type: "postNotice" },
    ),
  );
}

export function unmountShell(): void {
  if (hudKind === "empty" && pendingCommit !== "armed") return;
  apply(
    stepSessionFeedbackHud(
      { hudKind, pendingCommit, resourceState, deleteCalls, justStep, badgeStep },
      { type: "unmountShell" },
    ),
  );
}

export function deleteFailedRestore(): void {
  if (resourceState !== "deleted" || pendingCommit !== "committed") return;
  apply(
    stepSessionFeedbackHud(
      { hudKind, pendingCommit, resourceState, deleteCalls, justStep, badgeStep },
      { type: "deleteFailedRestore" },
    ),
  );
}

export function clearQueryCache(): void {
  if (resourceState === "present" && pendingCommit === "none") return;
  apply(
    stepSessionFeedbackHud(
      { hudKind, pendingCommit, resourceState, deleteCalls, justStep, badgeStep },
      { type: "clearQueryCache" },
    ),
  );
}

export function AtMostOneDeletePerRemoval(): boolean {
  return deleteCalls <= 1;
}

export function BadgeAlignedWithJustStep(): boolean {
  if (badgeStep !== "none") {
    return badgeStep === justStep;
  }
  return true;
}

export function UndoNeverCommitsDelete(): boolean {
  if (pendingCommit === "cancelled") {
    return resourceState === "present" && deleteCalls === 0;
  }
  return true;
}

export function ArmedCommitMatchesResourceHud(): boolean {
  if (pendingCommit === "armed") {
    return hudKind === "resource_undo" && resourceState === "pending_remove";
  }
  return true;
}
