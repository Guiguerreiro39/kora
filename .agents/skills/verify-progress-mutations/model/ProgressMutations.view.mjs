export const title = "Concurrent Optimistic Progress Mutations";

export const stateDescriptions = {
  "Idle (Clean)": "No progress mutations are running and cache matches the server.",
  "S1 In Flight": "Step 1 manual toggle is in flight while Step 2 is idle.",
  "S2 In Flight": "Step 2 quiz pass or override mutation is in flight while Step 1 is idle.",
  "Both In Flight":
    "Both steps have concurrent in-flight mutations serialized per step.",
  "Idle (Quiz Sticky)":
    "All mutations settled and Step 2 holds sticky quiz completion matching the server.",
};

export const actionDescriptions = {
  StartTickS1: "Optimistically ticks Step 1 manual completion and sends the mutation.",
  StartUntickS1: "Optimistically unticks Step 1 manual completion and sends the mutation.",
  StartQuizPassS2: "Records an optimistic sticky quiz pass on Step 2 when Step 1 is complete.",
  StartOverrideS2: "Records an optimistic Skip Quiz override on Step 2 when Step 1 is complete.",
  SettleS1Success:
    "Server confirms Step 1; defers cache overwrite via skippedSuccess if Step 2 is still in flight.",
  SettleS1Error: "Step 1 failed and rolls back optimistic cache for Step 1.",
  SettleS2Success:
    "Server confirms Step 2; defers cache overwrite via skippedSuccess if Step 1 is still in flight.",
  SettleS2Error: "Step 2 failed and rolls back optimistic cache for Step 2.",
};

export const invariantDescriptions = {
  TypeOK: "All server, optimistic, in-flight, and skippedSuccess variables stay within valid domains.",
  StickyQuizNeverUnticked:
    "Once Step 2 is completed via quiz on the server, its optimistic cache never reverts away from quiz.",
  QuiescentCacheMatchesServer:
    "When both steps are idle, the optimistic cache exactly matches the authoritative server state.",
  NoSkippedFlagWhileBothIdle:
    "No skippedSuccess flag remains set once all concurrent mutations have settled.",
  InFlightMatchesOptimistic:
    "Every in-flight mutation corresponds to its exact expected optimistic step state.",
  Deadlock:
    "Concurrent mutations can always settle cleanly without entering a deadlock.",
};

export const colors = {
  Idle: "blue",
  Active: "orange",
  Concurrent: "pink",
  Sticky: "teal",
};

export const state = (v) => {
  if (v.s1InFlight !== "idle" && v.s2InFlight !== "idle") {
    return "Both In Flight";
  }
  if (v.s1InFlight !== "idle") {
    return "S1 In Flight";
  }
  if (v.s2InFlight !== "idle") {
    return "S2 In Flight";
  }
  if (v.s2Server === "quiz") {
    return "Idle (Quiz Sticky)";
  }
  return "Idle (Clean)";
};

export const group = (v) => {
  if (v.s1InFlight !== "idle" && v.s2InFlight !== "idle") return "Concurrent";
  if (v.s1InFlight !== "idle" || v.s2InFlight !== "idle") return "Active";
  if (v.s2Server === "quiz") return "Sticky";
  return "Idle";
};

export const step = (action) => {
  switch (action) {
    case "StartTickS1":
      return "optimistic tick s1";
    case "StartUntickS1":
      return "optimistic untick s1";
    case "StartQuizPassS2":
      return "optimistic quiz pass s2";
    case "StartOverrideS2":
      return "optimistic override s2";
    case "SettleS1Success":
      return "s1 ok";
    case "SettleS1Error":
      return "s1 failed -> rollback";
    case "SettleS2Success":
      return "s2 ok";
    case "SettleS2Error":
      return "s2 failed -> rollback";
    default:
      return action;
  }
};

export const actors = [
  { id: "Learner", label: "Learner", tone: "neutral" },
  { id: "Query Cache", label: "Query Cache", tone: "accent" },
  { id: "Progress API", label: "Progress API", tone: "accent" },
];

export const message = (action) => {
  switch (action) {
    case "Init":
      return { from: "Query Cache", to: "Query Cache", label: "both steps incomplete" };
    case "StartTickS1":
      return { from: "Learner", to: "Progress API", label: "tick s1" };
    case "StartUntickS1":
      return { from: "Learner", to: "Progress API", label: "untick s1" };
    case "StartQuizPassS2":
      return { from: "Learner", to: "Progress API", label: "quiz pass s2" };
    case "StartOverrideS2":
      return { from: "Learner", to: "Progress API", label: "override s2" };
    case "SettleS1Success":
      return { from: "Progress API", to: "Query Cache", label: "200 OK s1" };
    case "SettleS1Error":
      return { from: "Progress API", to: "Query Cache", label: "err s1 rollback" };
    case "SettleS2Success":
      return { from: "Progress API", to: "Query Cache", label: "200 OK s2" };
    case "SettleS2Error":
      return { from: "Progress API", to: "Query Cache", label: "err s2 rollback" };
    default:
      return { from: "Query Cache", to: "Query Cache", label: action };
  }
};

export const narrate = (action, _from, to) => {
  switch (action) {
    case "Init":
      return "Both steps begin incomplete with empty mutation queues.";
    case "StartTickS1":
      return "Step 1 optimistically ticked manual completion while dispatching the API request.";
    case "StartUntickS1":
      return "Step 1 optimistically unticked while dispatching the API request.";
    case "StartQuizPassS2":
      return "Step 2 optimistically recorded sticky quiz completion.";
    case "StartOverrideS2":
      return "Step 2 optimistically recorded Skip Quiz override completion.";
    case "SettleS1Success":
      return to.s1Skipped
        ? "Step 1 succeeded while Step 2 was still running, setting s1Skipped to defer reconciliation."
        : "Step 1 succeeded and reconciled cache cleanly with the server.";
    case "SettleS1Error":
      return "Step 1 failed and rolled back its optimistic state to match the server.";
    case "SettleS2Success":
      return to.s2Skipped
        ? "Step 2 succeeded while Step 1 was still running, setting s2Skipped to defer reconciliation."
        : "Step 2 succeeded and reconciled cache cleanly with the server.";
    case "SettleS2Error":
      return "Step 2 failed and rolled back its optimistic state to match the server.";
    default:
      return `${action} ran.`;
  }
};

export const scenarios = [
  {
    name: "Concurrent tick s1 and quiz pass s2 settle cleanly",
    description: "Both steps mutate concurrently and reconcile cache with server when quiescent.",
    steps: ["StartTickS1", "StartQuizPassS2", "SettleS1Success", "SettleS2Success"],
    expect: (v) =>
      v.s1Server === "manual" &&
      v.s2Server === "quiz" &&
      v.s1Opt === "manual" &&
      v.s2Opt === "quiz" &&
      v.s1Skipped === false &&
      v.s2Skipped === false,
  },
  {
    name: "Step 2 error rolls back without losing Step 1 tick",
    description: "Concurrent Step 2 failure preserves committed Step 1 completion.",
    steps: ["StartTickS1", "SettleS1Success", "StartOverrideS2", "SettleS2Error"],
    expect: (v) => v.s1Server === "manual" && v.s1Opt === "manual" && v.s2Opt === "none",
  },
  {
    name: "Unticking Step 1 preserves sticky quiz completion on Step 2",
    description: "Step 2 quiz credit remains sticky even after Step 1 is unticked and settled.",
    steps: [
      "StartTickS1",
      "SettleS1Success",
      "StartQuizPassS2",
      "SettleS2Success",
      "StartUntickS1",
      "SettleS1Success",
    ],
    expect: (v) => v.s1Server === "none" && v.s2Server === "quiz" && v.s2Opt === "quiz",
  },
];

export const preview = (v) => ({
  summary: state(v),
  badges: [
    { label: `s1: ${v.s1Opt}/${v.s1Server}`, tone: v.s1Opt === v.s1Server ? "muted" : "accent" },
    { label: `s2: ${v.s2Opt}/${v.s2Server}`, tone: v.s2Opt === v.s2Server ? "muted" : "accent" },
  ],
  cards: [
    {
      title: "Step 1 (Manual)",
      subtitle: String(v.s1InFlight),
      tone: v.s1InFlight === "idle" ? "neutral" : "accent",
      fields: [
        { label: "server", value: String(v.s1Server) },
        { label: "optimistic", value: String(v.s1Opt) },
        { label: "skipped", value: v.s1Skipped ? "true" : "false" },
      ],
      actions: [
        { label: "StartTickS1", action: "StartTickS1", tone: "accent" },
        { label: "SettleS1Success", action: "SettleS1Success", tone: "muted" },
        { label: "SettleS1Error", action: "SettleS1Error", tone: "alarm" },
      ],
    },
    {
      title: "Step 2 (Quiz-Gated)",
      subtitle: String(v.s2InFlight),
      tone: v.s2Server === "quiz" ? "accent" : "neutral",
      fields: [
        { label: "server", value: String(v.s2Server) },
        { label: "optimistic", value: String(v.s2Opt) },
        { label: "skipped", value: v.s2Skipped ? "true" : "false" },
      ],
      actions: [
        { label: "StartQuizPassS2", action: "StartQuizPassS2", tone: "accent" },
        { label: "SettleS2Success", action: "SettleS2Success", tone: "muted" },
        { label: "SettleS2Error", action: "SettleS2Error", tone: "alarm" },
      ],
    },
  ],
});
