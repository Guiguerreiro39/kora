export const title = "Intake & Draft Path Workspace";

export const stateDescriptions = {
  "Stage 1: Topic": "Learner enters a new learning topic or picks a starter preset on /new.",
  "Stage 2: Clarify": "Active intake conversation collecting goals before draft path generation.",
  "Stage 2: Streaming SSE":
    "Clarify or refine SSE response is streaming with query hydration locked.",
  "Generating Draft": "Server accepted 202 draft generation; UI polls for stage progress.",
  "Generating (Background)":
    "Draft generation continues while the learner navigated to another route.",
  "Stage 3: Review Draft":
    "Generated Draft Path is ready for inspection, refinement, regeneration, or Start Path.",
  "Terminal: Completed": "Learner started the path; intake workspace is locked read-only.",
  "Terminal: Discarded": "Learner discarded the intake draft; workspace is locked read-only.",
  "Background Toast":
    "Background poller raised a Ready or Failed toast while learner is on another route.",
};

export const actionDescriptions = {
  createIntake: "Creates an in_progress intake and moves from Stage 1 Topic to Stage 2 Clarify.",
  fireAutoOpener: "Automatically streams the initial assistant opener exactly once.",
  sendMessageSse:
    "Appends an optimistic learner message, locks hydration, and starts SSE turn streaming.",
  sseDone: "Finishes SSE streaming, clearing optimistic bubble and unlocking query hydration.",
  sseErrorRollback:
    "Rolls back optimistic learner message and unlocks hydration after an SSE failure.",
  startGeneration: "Requests 202 draft path generation and enters the generating screen.",
  leaveIntakeRoute:
    "Navigates away from /new, aborting any active SSE stream while leaving server generation running.",
  returnToIntakeRoute: "Returns to /new and clears any pending background completion toast.",
  pollGenerationReady:
    "Poller observes draft ready: moves to Review and raises toast only if away from /new.",
  pollGenerationFailed:
    "Poller observes failure: falls back to Review or Clarify and raises toast only if away from /new.",
  commitStartPath: "Commits the ready draft into an active learning path (read-only terminal).",
  discardIntake: "Discards the in-progress intake (read-only terminal).",
  dismissToast: "Clears the background draft-ready or draft-failed toast notification.",
};

export const invariantDescriptions = {
  HydrationLockedMatchesSse:
    "Query hydration is locked strictly while an SSE stream is actively running.",
  OptimisticMsgOnlyDuringSse:
    "An optimistic user message is never left dangling outside an active SSE turn.",
  ReviewRequiresDraft: "Stage 3 Review is entered only after a draft path actually exists.",
  NoToastWhileViewingIntake:
    "Background completion or failure toasts are never shown while already viewing /new.",
  TerminalLocksStreaming:
    "Completed or discarded intakes never hold active SSE streams or hydration locks.",
  Deadlock:
    "The intake workspace always permits a valid user action or background poll transition.",
};

export const colors = {
  Topic: "blue",
  Active: "orange",
  Ready: "teal",
  Terminal: "pink",
};

export const state = (v) => {
  if (v.intakeStatus === "completed") return "Terminal: Completed";
  if (v.intakeStatus === "discarded") return "Terminal: Discarded";
  if (v.toastState !== "none") return "Background Toast";
  if (v.stage === "topic") return "Stage 1: Topic";
  if (v.sseActive) return "Stage 2: Streaming SSE";
  if (v.stage === "generating") {
    return v.activeView === "other_route" ? "Generating (Background)" : "Generating Draft";
  }
  if (v.stage === "review") return "Stage 3: Review Draft";
  return "Stage 2: Clarify";
};

export const group = (v) => {
  if (v.intakeStatus === "completed" || v.intakeStatus === "discarded") return "Terminal";
  if (v.stage === "topic") return "Topic";
  if (v.stage === "review" && !v.sseActive) return "Ready";
  return "Active";
};

export const step = (action) => {
  switch (action) {
    case "createIntake":
      return "create intake";
    case "fireAutoOpener":
      return "auto opener SSE";
    case "sendMessageSse":
      return "send message SSE";
    case "sseDone":
      return "SSE done";
    case "sseErrorRollback":
      return "SSE fail -> rollback";
    case "startGeneration":
      return "start draft gen";
    case "leaveIntakeRoute":
      return "leave /new";
    case "returnToIntakeRoute":
      return "return /new";
    case "pollGenerationReady":
      return "poll: ready";
    case "pollGenerationFailed":
      return "poll: failed";
    case "commitStartPath":
      return "start path";
    case "discardIntake":
      return "discard intake";
    case "dismissToast":
      return "dismiss toast";
    default:
      return action;
  }
};

export const actors = [
  { id: "Learner", label: "Learner", tone: "neutral" },
  { id: "Intake UI", label: "Intake UI", tone: "accent" },
  { id: "SSE Stream", label: "SSE Stream", tone: "accent" },
  { id: "Layout Poller", label: "Layout Poller", tone: "muted" },
];

export const message = (action, from, to) => {
  switch (action) {
    case "Init":
      return { from: "Intake UI", to: "Intake UI", label: "Stage 1 topic" };
    case "createIntake":
      return { from: "Learner", to: "Intake UI", label: "POST intake" };
    case "fireAutoOpener":
      return { from: "Intake UI", to: "SSE Stream", label: "auto opener" };
    case "sendMessageSse":
      return { from: "Learner", to: "SSE Stream", label: "optimistic + SSE" };
    case "sseDone":
      return { from: "SSE Stream", to: "Intake UI", label: "done (unlock)" };
    case "sseErrorRollback":
      return { from: "SSE Stream", to: "Intake UI", label: "err rollback" };
    case "startGeneration":
      return { from: "Learner", to: "Layout Poller", label: "202 generate" };
    case "leaveIntakeRoute":
      return { from: "Learner", to: "Intake UI", label: "navigate away" };
    case "returnToIntakeRoute":
      return { from: "Learner", to: "Intake UI", label: "resume /new" };
    case "pollGenerationReady":
      return {
        from: "Layout Poller",
        to: "Intake UI",
        label: from.activeView === "other_route" ? "ready + toast" : "ready (no toast)",
      };
    case "pollGenerationFailed":
      return {
        from: "Layout Poller",
        to: "Intake UI",
        label: from.activeView === "other_route" ? "failed + toast" : "failed (no toast)",
      };
    case "commitStartPath":
      return { from: "Learner", to: "Intake UI", label: "start path" };
    case "discardIntake":
      return { from: "Learner", to: "Intake UI", label: "discard" };
    case "dismissToast":
      return { from: "Learner", to: "Layout Poller", label: "dismiss toast" };
    default:
      return { from: "Intake UI", to: "Intake UI", label: `${action} -> ${to.stage}` };
  }
};

export const narrate = (action, from, to) => {
  switch (action) {
    case "Init":
      return "Learner landed on /new in Stage 1 ready to describe a topic.";
    case "createIntake":
      return "Created an active intake and entered Stage 2 Clarify.";
    case "fireAutoOpener":
      return "Auto-opener fired once and locked query hydration while streaming.";
    case "sendMessageSse":
      return "Learner sent a message optimistically while locking query hydration during SSE.";
    case "sseDone":
      return "SSE turn finished cleanly and unlocked query hydration.";
    case "sseErrorRollback":
      return "SSE failed, rolled back the optimistic message, and unlocked hydration.";
    case "startGeneration":
      return "Server accepted draft generation (202) and UI entered Generating.";
    case "leaveIntakeRoute":
      return "Leaving /new aborted any active SSE stream while server generation continued.";
    case "returnToIntakeRoute":
      return "Returning to /new cleared any background completion toast.";
    case "pollGenerationReady":
      return from.activeView === "other_route"
        ? "Background poller detected draft ready and showed a toast."
        : "Poller moved straight to Stage 3 Review without firing a duplicate toast.";
    case "pollGenerationFailed":
      return to.stage === "review"
        ? "Regeneration failed and kept the existing draft inspectable in Review."
        : "Initial draft generation failed and returned to Clarify.";
    case "commitStartPath":
      return "Learner started the generated path and locked the intake read-only.";
    case "discardIntake":
      return "Learner discarded the intake and locked the workspace read-only.";
    case "dismissToast":
      return "Learner dismissed the background draft toast.";
    default:
      return `${action} ran.`;
  }
};

export const explainDisabled = (action, v) => {
  if (action === "fireAutoOpener" && v.openerFired) {
    return "The automatic opener only fires once per intake.";
  }
  if (action === "commitStartPath" && !v.hasDraft) {
    return "A draft path must be generated before starting the path.";
  }
  if (action === "discardIntake" && v.stage === "generating") {
    return "Wait until draft generation finishes before discarding.";
  }
  return undefined;
};

export const scenarios = [
  {
    name: "Full happy path: create, opener, generate, start path",
    description: "Learner completes intake end-to-end and commits the generated path.",
    steps: [
      "createIntake",
      "fireAutoOpener",
      "sseDone",
      "startGeneration",
      "pollGenerationReady",
      "commitStartPath",
    ],
    expect: (v) => v.intakeStatus === "completed" && v.hasDraft === true && v.stage === "review",
  },
  {
    name: "Background generation raises toast only off /new",
    description: "Leaving /new while generating triggers ready_toast that clears on return.",
    steps: [
      "createIntake",
      "startGeneration",
      "leaveIntakeRoute",
      "pollGenerationReady",
      "returnToIntakeRoute",
    ],
    expect: (v) => v.stage === "review" && v.toastState === "none" && v.activeView === "on_intake",
  },
  {
    name: "SSE error rolls back optimistic message",
    description: "A failed SSE send clears optimistic bubble and unlocks hydration.",
    steps: ["createIntake", "sendMessageSse", "sseErrorRollback"],
    expect: (v) => !v.sseActive && !v.hasOptimisticMsg && !v.hydrationLocked,
  },
];

export const preview = (v) => ({
  summary: state(v),
  badges: [
    { label: `stage: ${v.stage}`, tone: "neutral" },
    {
      label: `status: ${v.intakeStatus}`,
      tone: v.intakeStatus === "in_progress" ? "accent" : "muted",
    },
  ],
  cards: [
    {
      title: "Intake Stage",
      subtitle: String(v.activeView),
      tone: group(v) === "Terminal" ? "muted" : "accent",
      fields: [
        { label: "stage", value: String(v.stage) },
        { label: "hasDraft", value: v.hasDraft ? "true" : "false" },
        { label: "toastState", value: String(v.toastState) },
      ],
      actions: [
        { label: "createIntake", action: "createIntake", tone: "accent" },
        { label: "startGeneration", action: "startGeneration", tone: "accent" },
        { label: "commitStartPath", action: "commitStartPath", tone: "muted" },
      ],
    },
    {
      title: "SSE & Hydration",
      subtitle: v.sseActive ? "streaming" : "idle",
      tone: v.sseActive ? "accent" : "neutral",
      fields: [
        { label: "openerFired", value: v.openerFired ? "true" : "false" },
        { label: "hasOptimisticMsg", value: v.hasOptimisticMsg ? "true" : "false" },
        { label: "hydrationLocked", value: v.hydrationLocked ? "true" : "false" },
      ],
      actions: [
        { label: "sendMessageSse", action: "sendMessageSse", tone: "accent" },
        { label: "sseDone", action: "sseDone", tone: "neutral" },
        { label: "sseErrorRollback", action: "sseErrorRollback", tone: "alarm" },
      ],
    },
  ],
});
