export const title = "Kora Async Draft Path Generation Lifecycle";

export const stateDescriptions = {
  "Intake idle":
    "The Intake is active and waiting for the Learner to request their first Draft Path.",
  "Draft Path ready":
    "A Draft Path has been generated and saved; the Learner can refine it, discard the Intake, or start the Path.",
  "Generating Draft Path":
    "A background AI worker is actively creating the initial Draft Path for this Intake.",
  "Refining Draft Path":
    "A previous Draft Path already exists while a background AI worker generates an updated version.",
  "Generation failed":
    "The latest background generation attempt failed or timed out, so the Intake is idle for a retry.",
  "Recovered stale (abort pending)":
    "Stale recovery marked a stuck run as failed in the database and is about to abort the old worker entry in memory.",
  "Starting Path (aborting worker)":
    "The Path has been created and marked completed in the database; cleanup is about to abort any lingering worker.",
  "Path started":
    "The Learner started the Path from this Intake and no background worker cleanup remains.",
  "Discarding Intake (aborting worker)":
    "The Learner discarded the Intake in the database; cleanup is about to abort any lingering worker.",
  "Intake discarded":
    "The Intake was discarded by the Learner and all background work has settled.",
  "Stale worker overwrote newer run":
    "Anomaly: an older background worker overwrote the database state owned by a newer generation run.",
  "DB stuck generating (worker exited)":
    "Anomaly: the database says generation is still running, but the worker owning that run has already exited.",
  "Path started while generating":
    "Anomaly: the Intake was marked completed while the database still reported an active generation run.",
  "Worker running on terminal Intake":
    "Anomaly: a background worker continued running without an abort signal after the Intake finished or was discarded.",
};

export const actionDescriptions = {
  ReserveQuota:
    "Reserves one draft_path AI quota slot before asking the database to start a generation run.",
  ClaimGenerationSuccess:
    "Atomically marks the Intake as generating in the database with a monotonic start timestamp.",
  ClaimGenerationRejected:
    "Handles a rejected generation claim (Intake no longer eligible) and immediately refunds the reserved quota slot.",
  RegisterWorker:
    "Stores the worker's abort controller in the in-memory registry unless a strictly newer run already owns it.",
  VerifyRunActive:
    "Double-checks that this worker still owns the active database row and was not aborted before running the AI pipeline.",
  WorkerFinishPipeline:
    "Completes AI generation passes 1-3 and prepares to persist the resulting Draft Path.",
  WorkerCompleteDb:
    "Saves the generated Draft Path to PostgreSQL and returns generation status to idle if this run still owns the row.",
  WorkerAbortOrFail:
    "Catches an abort signal or generation error and enters cleanup to settle state and quota.",
  WorkerSettleFail:
    "Refunds the worker's quota slot and marks the database row failed if this run was not aborted and still owns it.",
  StaleRecoverDb:
    "Detects an expired generating row in PostgreSQL, marks it failed, and records the cutoff timestamp for abort cleanup.",
  StaleRecoverAbort:
    "Aborts any in-memory worker entry started at or before the stale recovery cutoff timestamp and releases its quota.",
  DiscardDb:
    "Marks the Intake as discarded in PostgreSQL first, then schedules cleanup to abort any active background worker.",
  TerminalAbort:
    "Aborts the currently registered worker after a Discard or Start Path commit and releases its quota slot.",
  StartPathValidate:
    "Verifies the Intake is active, idle, and has a Draft Path ready before attempting to start the Path.",
  StartPathCommit:
    "Atomically marks the Intake completed and creates at most one Path row, then schedules post-commit abort cleanup.",
  Done:
    "Records a quiescent terminal point once all background workers, quota cleanup, and recovery steps have settled.",
};

export const invariantDescriptions = {
  TypeOK:
    "All database, registry, worker, quota, and recovery variables stay within their valid modeled domains.",
  AtMostOnePathPerIntake:
    "A single Intake can never create more than one Learning Path, even with concurrent Start Path clicks.",
  QuotaConservation:
    "Held draft_path quota reservations never exceed the Learner's limit, and failed or discarded runs never leak slots.",
  NoTerminalWhileGenerating:
    "A completed or discarded Intake is never left stuck in the generating status.",
  NoStaleRunOverwrite:
    "An older worker from an earlier attempt can never overwrite or fail a newer generation run's database row.",
  NoOrphanedGeneratingRow:
    "Whenever the database reports an active generation run, the owning worker has not already terminated.",
  NoUnabortedWorkerOnTerminalIntake:
    "Once Discard or Start Path finishes cleanup, no background worker keeps running unaborted on that Intake.",
  Deadlock:
    "The flow never gets stuck in an unintended dead end where no valid next step exists.",
};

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

export const preview = (v) => {
  const phase = group(v);
  const label = state(v);
  const phaseTone =
    phase === "Anomaly"
      ? "alarm"
      : phase === "Generating"
        ? "accent"
        : phase === "Terminal"
          ? "muted"
          : "neutral";
  const heldList = Array.isArray(v.quotaHeld) ? v.quotaHeld : [];
  const workerSummary = (id) => {
    const pc = v.runPc?.[id] ?? "unused";
    const aborted = v.runAborted?.[id] ?? "none";
    const startedAt = v.runStartedAt?.[id] ?? 0;
    const settled = v.runQuotaSettled?.[id] ? "settled" : "open";
    return `${pc} (started=${startedAt}, abort=${aborted}, quota=${settled})`;
  };
  const workerTone = (id) => {
    const aborted = v.runAborted?.[id] ?? "none";
    const pc = v.runPc?.[id] ?? "unused";
    if (aborted !== "none") {
      return "alarm";
    }
    if (pc === "running" || pc === "db_started" || pc === "verifying_active") {
      return "accent";
    }
    return "muted";
  };

  const badges = [{ label: phase, tone: phaseTone }];
  if (v.dbHasDraft) {
    badges.push({ label: "Draft ready", tone: "accent" });
  }
  if (heldList.length > 0) {
    badges.push({ label: `Quota ${heldList.length}`, tone: "muted" });
  }
  if (v.staleOverwriteOccurred) {
    badges.push({ label: "Stale overwrite", tone: "alarm" });
  }

  return {
    summary: label,
    badges,
    cards: [
      {
        title: "Intake DB Row",
        subtitle: String(v.dbStatus ?? "unknown"),
        tone:
          v.dbStatus === "completed" || v.dbStatus === "discarded"
            ? "muted"
            : v.dbGenStatus === "generating"
              ? "accent"
              : "neutral",
        fields: [
          { label: "dbStatus", value: String(v.dbStatus ?? "unknown") },
          {
            label: "dbGenStatus",
            value: String(v.dbGenStatus ?? "idle"),
            tone: v.dbGenStatus === "generating" ? "accent" : v.dbGenStatus === "failed" ? "alarm" : "neutral",
          },
          {
            label: "dbHasDraft",
            value: v.dbHasDraft ? "true" : "false",
            tone: v.dbHasDraft ? "accent" : "muted",
          },
          { label: "dbStartedAt", value: String(v.dbStartedAt ?? 0) },
          { label: "dbDraftRunId", value: String(v.dbDraftRunId ?? 0) },
          { label: "pathsCreated", value: String(v.pathsCreated ?? 0) },
        ],
        actions: [
          { label: "Start Path", action: "StartPathValidate", tone: "accent" },
          { label: "Discard Intake", action: "DiscardDb", tone: "alarm" },
        ],
      },
      {
        title: "Active Workers",
        subtitle: v.regRunId ? `reg=${v.regRunId}` : "registry empty",
        tone: v.regRunId ? "accent" : "neutral",
        fields: [
          { label: "Worker 1", value: workerSummary(1), tone: workerTone(1) },
          { label: "Worker 2", value: workerSummary(2), tone: workerTone(2) },
          { label: "regRunId", value: String(v.regRunId ?? 0) },
        ],
      },
      {
        title: "Quota & Recovery",
        subtitle: heldList.length > 0 ? `held ${heldList.length}` : "idle",
        tone: v.staleOverwriteOccurred ? "alarm" : v.recoveryCutoffTs ? "accent" : "neutral",
        fields: [
          { label: "quotaHeld", value: heldList.length > 0 ? heldList.join(", ") : "none" },
          { label: "recoveryCutoffTs", value: String(v.recoveryCutoffTs ?? 0) },
          { label: "terminalPendingAbort", value: v.terminalPendingAbort ? "true" : "false" },
          { label: "startPathPending", value: String(v.startPathPending ?? 0) },
          {
            label: "staleOverwriteOccurred",
            value: v.staleOverwriteOccurred ? "true" : "false",
            tone: v.staleOverwriteOccurred ? "alarm" : "muted",
          },
        ],
        actions: [
          { label: "Reserve Quota", action: "ReserveQuota", tone: "accent" },
          { label: "Stale Recover", action: "StaleRecoverDb", tone: "alarm" },
        ],
      },
    ],
  };
};
