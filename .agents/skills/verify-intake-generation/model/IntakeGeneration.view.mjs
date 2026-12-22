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

export const actors = [
  { id: "Learner", label: "Learner", tone: "neutral" },
  { id: "API/DB", label: "API / DB", tone: "neutral" },
  { id: "Worker 1", label: "Worker 1", tone: "accent" },
  { id: "Worker 2", label: "Worker 2", tone: "accent" },
  { id: "Quota", label: "Quota", tone: "muted" },
  { id: "Recovery", label: "Recovery", tone: "alarm" },
];

const workerActorFor = (signature) => {
  const match = /\((\d+)\)\s*$/.exec(String(signature ?? ""));
  return match && match[1] === "2" ? "Worker 2" : "Worker 1";
};

export const message = (action, from, to, signature) => {
  const worker = workerActorFor(signature);
  switch (action) {
    case "Init":
      return { from: "API/DB", to: "API/DB", label: "Intake created (in_progress)" };
    case "ReserveQuota":
      return { from: "API/DB", to: "Quota", label: "reserve draft_path slot" };
    case "ClaimGenerationSuccess":
      return { from: worker, to: "API/DB", label: "claim generation (startedAt++)" };
    case "ClaimGenerationRejected":
      return { from: worker, to: "Quota", label: "claim rejected — refund slot" };
    case "RegisterWorker":
      return { from: worker, to: "API/DB", label: "register AbortController" };
    case "VerifyRunActive":
      return { from: worker, to: "API/DB", label: "verify run still owns row" };
    case "WorkerFinishPipeline":
      return { from: worker, to: worker, label: "finish passes 1–3" };
    case "WorkerCompleteDb":
      return {
        from: worker,
        to: "API/DB",
        label:
          to.staleOverwriteOccurred && !from.staleOverwriteOccurred
            ? "stale overwrite via completeGeneration"
            : "persist Draft Path",
      };
    case "WorkerAbortOrFail":
      return { from: worker, to: worker, label: "observe abort or failure" };
    case "WorkerSettleFail":
      return {
        from: worker,
        to: "Quota",
        label:
          to.staleOverwriteOccurred && !from.staleOverwriteOccurred
            ? "stale failGeneration overwrite"
            : "settle failure & refund quota",
      };
    case "StaleRecoverDb":
      return { from: "Recovery", to: "API/DB", label: "mark stale run failed" };
    case "StaleRecoverAbort":
      return { from: "Recovery", to: "API/DB", label: "abort stale registry entry" };
    case "DiscardDb":
      return { from: "Learner", to: "API/DB", label: "discard Intake" };
    case "TerminalAbort":
      return { from: "API/DB", to: "Quota", label: "abort worker & release quota" };
    case "StartPathValidate":
      return { from: "Learner", to: "API/DB", label: "validate Start Path" };
    case "StartPathCommit":
      return { from: "Learner", to: "API/DB", label: "commit Path started" };
    case "Done":
      return { from: "API/DB", to: "API/DB", label: "quiescent terminal state" };
    default:
      return { from: "API/DB", to: "API/DB", label: String(signature ?? action) };
  }
};

export const narrate = (action, from, to, signature) => {
  const worker = workerActorFor(signature);
  switch (action) {
    case "Init":
      return "An in-progress Intake starts idle with no Draft Path and zero reserved quota slots.";
    case "ReserveQuota":
      return `The API reserved a draft_path quota slot (held: ${to.quotaHeld?.length ?? "?"}).`;
    case "ClaimGenerationSuccess":
      return `${worker} locked the Intake row and claimed generation with dbStartedAt=${to.dbStartedAt}.`;
    case "ClaimGenerationRejected":
      return `${worker} could not claim generation because the Intake is no longer eligible, so it refunded its quota slot.`;
    case "RegisterWorker":
      return `${worker} published its run entry in the in-memory registry (regRunId=${to.regRunId}).`;
    case "VerifyRunActive":
      return `${worker} re-checked DB ownership and abort signal before running the AI pipeline.`;
    case "WorkerFinishPipeline":
      return `${worker} completed generation passes 1–3 and prepared to persist the Draft Path.`;
    case "WorkerCompleteDb":
      return to.staleOverwriteOccurred && !from.staleOverwriteOccurred
        ? `${worker} overwrote a newer run's DB row via completeGeneration.`
        : `${worker} committed the Draft Path to PostgreSQL and returned generation status to idle.`;
    case "WorkerAbortOrFail":
      return `${worker} caught an abort or error and moved into failure cleanup.`;
    case "WorkerSettleFail":
      return to.staleOverwriteOccurred && !from.staleOverwriteOccurred
        ? `${worker} failed a newer run's DB row via failGeneration.`
        : `${worker} released its quota slot and settled failure state.`;
    case "StaleRecoverDb":
      return `Stale recovery marked the generating Intake failed at cutoff timestamp ${to.recoveryCutoffTs}.`;
    case "StaleRecoverAbort":
      return "Stale recovery aborted any registry entry older than the recovery cutoff and cleared recoveryCutoffTs.";
    case "DiscardDb":
      return "The Learner discarded the Intake in PostgreSQL before aborting any running worker.";
    case "TerminalAbort":
      return "Post-commit cleanup aborted the registered worker and released its quota slot.";
    case "StartPathValidate":
      return `Start Path passed the idle/draft validation check (pending callers: ${to.startPathPending}).`;
    case "StartPathCommit":
      return to.dbStatus === "completed" && from.dbStatus !== "completed"
        ? `Start Path committed the Intake as completed (pathsCreated=${to.pathsCreated}).`
        : "A concurrent Start Path commit observed the Intake was no longer startable and exited without creating a second Path.";
    case "Done":
      return "All workers and recovery steps are quiescent.";
    default:
      return `${action} executed (${signature ?? action}).`;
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
