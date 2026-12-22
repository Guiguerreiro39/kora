export const title = "Kora Async Draft Path Generation Lifecycle";

export const colors = {
  Idle: "blue",
  Generating: "orange",
  Terminal: "teal",
  Anomaly: "pink",
};

export const state = (v) => {
  const anyUnabortedRunning = [1, 2].some(
    (r) => v.runPc[r] === "running" && v.runAborted[r] === "none",
  );
  const ownerAlive = [1, 2].some(
    (r) => v.runStartedAt[r] === v.dbStartedAt && v.runPc[r] !== "done",
  );
  const orphaned =
    v.dbStatus === "in_progress" &&
    v.dbGenStatus === "generating" &&
    v.dbStartedAt !== 0 &&
    !ownerAlive;

  if (v.staleOverwriteOccurred) {
    return "Stale worker overwrote newer run";
  }
  if (orphaned) {
    return "DB stuck generating (worker exited)";
  }
  if (v.dbStatus === "completed" && v.dbGenStatus === "generating") {
    return "Path started while generating";
  }
  if (!v.terminalPendingAbort && v.dbStatus !== "in_progress" && anyUnabortedRunning) {
    return "Worker running on terminal Intake";
  }
  if (v.dbStatus === "completed") {
    return v.terminalPendingAbort ? "Starting Path (aborting worker)" : "Path started";
  }
  if (v.dbStatus === "discarded") {
    return v.terminalPendingAbort ? "Discarding Intake (aborting worker)" : "Intake discarded";
  }
  if (v.dbGenStatus === "generating") {
    return v.dbHasDraft ? "Refining Draft Path" : "Generating Draft Path";
  }
  if (v.dbGenStatus === "failed") {
    return v.recoveryCutoffTs !== 0
      ? "Recovered stale (abort pending)"
      : "Generation failed";
  }
  return v.dbHasDraft ? "Draft Path ready" : "Intake idle";
};

export const group = (v) => {
  const s = state(v);
  if (
    s === "Stale worker overwrote newer run" ||
    s === "DB stuck generating (worker exited)" ||
    s === "Path started while generating" ||
    s === "Worker running on terminal Intake"
  ) {
    return "Anomaly";
  }
  if (
    s === "Path started" ||
    s === "Starting Path (aborting worker)" ||
    s === "Intake discarded" ||
    s === "Discarding Intake (aborting worker)"
  ) {
    return "Terminal";
  }
  if (
    s === "Generating Draft Path" ||
    s === "Refining Draft Path" ||
    s === "Recovered stale (abort pending)"
  ) {
    return "Generating";
  }
  return "Idle";
};

export const step = (action, from, to) => {
  switch (action) {
    case "ReserveQuota":
      return "reserve draft_path quota slot";
    case "ClaimGenerationSuccess":
      return "claim generation in DB";
    case "ClaimGenerationRejected":
      return "claim rejected, refund quota";
    case "RegisterWorker":
      return "register worker in registry";
    case "VerifyRunActive":
      return "verify run still owns DB row";
    case "WorkerFinishPipeline":
      return "worker finishes passes 1-3";
    case "WorkerCompleteDb":
      return to.staleOverwriteOccurred && !from.staleOverwriteOccurred
        ? "stale worker overwrites newer run via completeGeneration"
        : "worker persists Draft Path";
    case "WorkerAbortOrFail":
      return "worker catches abort or error";
    case "WorkerSettleFail":
      return to.staleOverwriteOccurred && !from.staleOverwriteOccurred
        ? "stale worker fails newer run via failGeneration"
        : "worker settles failure and refunds quota";
    case "StaleRecoverDb":
      return "stale recovery marks DB failed";
    case "StaleRecoverAbort":
      return "stale recovery aborts stale registry entry";
    case "DiscardDb":
      return "Learner discards Intake in DB";
    case "TerminalAbort":
      return "abort any active worker for terminal Intake";
    case "StartPathValidate":
      return "Start Path passes idle check";
    case "StartPathCommit":
      return "Start Path commits completed status";
    case "Done":
      return "end state";
    default:
      return action;
  }
};

export const scenarios = [
  {
    name: "Happy path to Path started",
    description:
      "Learner reserves quota, worker generates and saves a Draft Path, Learner starts the Path, and post-commit abort settles.",
    steps: [
      "ReserveQuota",
      "ClaimGenerationSuccess",
      "RegisterWorker",
      "VerifyRunActive",
      "WorkerFinishPipeline",
      "WorkerCompleteDb",
      "StartPathValidate",
      "StartPathCommit",
      "TerminalAbort",
    ],
    expectBucket: "Path started",
    expect: (v) => v.dbStatus === "completed" && v.pathsCreated === 1 && !v.terminalPendingAbort,
  },
  {
    name: "Discard and recovery journey",
    description:
      "Active generation is discarded by the Learner, post-commit abort marks the worker aborted, and the worker settles without leaving quota leaked.",
    steps: [
      "ReserveQuota",
      "ClaimGenerationSuccess",
      "RegisterWorker",
      "VerifyRunActive",
      "DiscardDb",
      "TerminalAbort",
      "WorkerAbortOrFail",
      "WorkerSettleFail",
    ],
    expectBucket: "Intake discarded",
    expect: (v) => v.dbStatus === "discarded" && v.runAborted[1] === "discard" && v.regRunId === 0,
  },
  {
    name: "Stale recovery reachable",
    description: "Stale generation recovery can mark an orphaned run failed and settle cleanly.",
    reach: (v) => v.dbGenStatus === "failed" && v.recoveryCutoffTs === 0 && v.dbStatus === "in_progress",
  },
];
