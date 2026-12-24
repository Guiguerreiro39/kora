import {
  createInitialIntakeWorkspaceState,
  type IntakeStage,
  type IntakeStatus,
  type IntakeToastState,
  type IntakeViewLocation,
  stepIntakeWorkspace,
} from "./intake-workspace.machine.ts";

const initial = createInitialIntakeWorkspaceState();

let stage: IntakeStage = initial.stage;
let intakeStatus: IntakeStatus = initial.intakeStatus;
let activeView: IntakeViewLocation = initial.activeView;
let openerFired: boolean = initial.openerFired;
let sseActive: boolean = initial.sseActive;
let hasOptimisticMsg: boolean = initial.hasOptimisticMsg;
let hydrationLocked: boolean = initial.hydrationLocked;
let hasDraft: boolean = initial.hasDraft;
let toastState: IntakeToastState = initial.toastState;

function apply(next: typeof initial): void {
  stage = next.stage;
  intakeStatus = next.intakeStatus;
  activeView = next.activeView;
  openerFired = next.openerFired;
  sseActive = next.sseActive;
  hasOptimisticMsg = next.hasOptimisticMsg;
  hydrationLocked = next.hydrationLocked;
  hasDraft = next.hasDraft;
  toastState = next.toastState;
}

export function createIntake(): void {
  if (stage !== "topic" || intakeStatus !== "none") return;
  apply(
    stepIntakeWorkspace(
      {
        stage,
        intakeStatus,
        activeView,
        openerFired,
        sseActive,
        hasOptimisticMsg,
        hydrationLocked,
        hasDraft,
        toastState,
      },
      { type: "createIntake" },
    ),
  );
}

export function fireAutoOpener(): void {
  if (
    stage !== "clarify" ||
    intakeStatus !== "in_progress" ||
    activeView !== "on_intake" ||
    openerFired ||
    sseActive
  ) {
    return;
  }
  apply(
    stepIntakeWorkspace(
      {
        stage,
        intakeStatus,
        activeView,
        openerFired,
        sseActive,
        hasOptimisticMsg,
        hydrationLocked,
        hasDraft,
        toastState,
      },
      { type: "fireAutoOpener" },
    ),
  );
}

export function sendMessageSse(): void {
  if (
    (stage !== "clarify" && stage !== "review") ||
    intakeStatus !== "in_progress" ||
    activeView !== "on_intake" ||
    sseActive
  ) {
    return;
  }
  apply(
    stepIntakeWorkspace(
      {
        stage,
        intakeStatus,
        activeView,
        openerFired,
        sseActive,
        hasOptimisticMsg,
        hydrationLocked,
        hasDraft,
        toastState,
      },
      { type: "sendMessageSse" },
    ),
  );
}

export function sseDone(): void {
  if (!sseActive) return;
  apply(
    stepIntakeWorkspace(
      {
        stage,
        intakeStatus,
        activeView,
        openerFired,
        sseActive,
        hasOptimisticMsg,
        hydrationLocked,
        hasDraft,
        toastState,
      },
      { type: "sseDone" },
    ),
  );
}

export function sseErrorRollback(): void {
  if (!sseActive) return;
  apply(
    stepIntakeWorkspace(
      {
        stage,
        intakeStatus,
        activeView,
        openerFired,
        sseActive,
        hasOptimisticMsg,
        hydrationLocked,
        hasDraft,
        toastState,
      },
      { type: "sseErrorRollback" },
    ),
  );
}

export function startGeneration(): void {
  if (
    (stage !== "clarify" && stage !== "review") ||
    intakeStatus !== "in_progress" ||
    activeView !== "on_intake" ||
    sseActive
  ) {
    return;
  }
  apply(
    stepIntakeWorkspace(
      {
        stage,
        intakeStatus,
        activeView,
        openerFired,
        sseActive,
        hasOptimisticMsg,
        hydrationLocked,
        hasDraft,
        toastState,
      },
      { type: "startGeneration" },
    ),
  );
}

export function leaveIntakeRoute(): void {
  if (intakeStatus !== "in_progress" || activeView !== "on_intake") return;
  apply(
    stepIntakeWorkspace(
      {
        stage,
        intakeStatus,
        activeView,
        openerFired,
        sseActive,
        hasOptimisticMsg,
        hydrationLocked,
        hasDraft,
        toastState,
      },
      { type: "leaveIntakeRoute" },
    ),
  );
}

export function returnToIntakeRoute(): void {
  if (activeView !== "other_route") return;
  apply(
    stepIntakeWorkspace(
      {
        stage,
        intakeStatus,
        activeView,
        openerFired,
        sseActive,
        hasOptimisticMsg,
        hydrationLocked,
        hasDraft,
        toastState,
      },
      { type: "returnToIntakeRoute" },
    ),
  );
}

export function pollGenerationReady(): void {
  if (stage !== "generating" || intakeStatus !== "in_progress") return;
  apply(
    stepIntakeWorkspace(
      {
        stage,
        intakeStatus,
        activeView,
        openerFired,
        sseActive,
        hasOptimisticMsg,
        hydrationLocked,
        hasDraft,
        toastState,
      },
      { type: "pollGenerationReady" },
    ),
  );
}

export function pollGenerationFailed(): void {
  if (stage !== "generating" || intakeStatus !== "in_progress") return;
  apply(
    stepIntakeWorkspace(
      {
        stage,
        intakeStatus,
        activeView,
        openerFired,
        sseActive,
        hasOptimisticMsg,
        hydrationLocked,
        hasDraft,
        toastState,
      },
      { type: "pollGenerationFailed" },
    ),
  );
}

export function commitStartPath(): void {
  if (
    stage !== "review" ||
    intakeStatus !== "in_progress" ||
    activeView !== "on_intake" ||
    !hasDraft ||
    sseActive
  ) {
    return;
  }
  apply(
    stepIntakeWorkspace(
      {
        stage,
        intakeStatus,
        activeView,
        openerFired,
        sseActive,
        hasOptimisticMsg,
        hydrationLocked,
        hasDraft,
        toastState,
      },
      { type: "commitStartPath" },
    ),
  );
}

export function discardIntake(): void {
  if (
    intakeStatus !== "in_progress" ||
    activeView !== "on_intake" ||
    sseActive ||
    stage === "generating"
  ) {
    return;
  }
  apply(
    stepIntakeWorkspace(
      {
        stage,
        intakeStatus,
        activeView,
        openerFired,
        sseActive,
        hasOptimisticMsg,
        hydrationLocked,
        hasDraft,
        toastState,
      },
      { type: "discardIntake" },
    ),
  );
}

export function dismissToast(): void {
  if (toastState === "none") return;
  apply(
    stepIntakeWorkspace(
      {
        stage,
        intakeStatus,
        activeView,
        openerFired,
        sseActive,
        hasOptimisticMsg,
        hydrationLocked,
        hasDraft,
        toastState,
      },
      { type: "dismissToast" },
    ),
  );
}

export function HydrationLockedMatchesSse(): boolean {
  return hydrationLocked === sseActive;
}

export function OptimisticMsgOnlyDuringSse(): boolean {
  if (hasOptimisticMsg) {
    return sseActive;
  }
  return true;
}

export function ReviewRequiresDraft(): boolean {
  if (stage === "review") {
    return hasDraft;
  }
  return true;
}

export function NoToastWhileViewingIntake(): boolean {
  if (activeView === "on_intake") {
    return toastState === "none";
  }
  return true;
}

export function TerminalLocksStreaming(): boolean {
  if (intakeStatus === "completed" || intakeStatus === "discarded") {
    return !sseActive && !hasOptimisticMsg && !hydrationLocked;
  }
  return true;
}
