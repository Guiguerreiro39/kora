export const title = "Step Tutor SSE & Prompt Handoff";

export const stateDescriptions = {
  "Empty (Idle)": "Tutor thread has no messages yet and is ready for input.",
  "Populated (Idle)": "Tutor thread has at least one completed exchange; reset is allowed.",
  "Streaming Turn": "Tutor SSE response is actively streaming with an empty composer.",
  "Streaming (Draft Prefilled)":
    "Tutor SSE response is streaming while the composer holds typed text or a Study Guide prompt.",
  "Turn Error (Draft Restored)":
    "Streaming failed and restored the learner's draft so they can retry.",
  "Resetting Thread": "Clearing the populated tutor conversation on the server.",
  Unmounted: "Tutor panel unmounted after aborting any active streaming or reset work.",
};

export const actionDescriptions = {
  typeDraft: "Learner enters text into the tutor composer.",
  clearDraft: "Learner clears the text currently typed in the tutor composer.",
  receiveStudyGuidePrompt:
    "Receives an Ask Tutor prompt: auto-sends if idle, or prefills draft if already streaming.",
  sendTurn: "Sends the typed draft over SSE and clears the composer.",
  turnDone: "Completes the SSE turn and marks the tutor thread populated.",
  turnFailRestoreDraft: "Fails the active SSE turn and restores the draft text for retry.",
  startReset: "Starts resetting a populated tutor thread while idle.",
  resetDone: "Finishes resetting the thread back to empty.",
  resetFailed: "Reset request failed and restored the populated thread to idle.",
  unmountTutor: "Unmounts the tutor panel and aborts active streaming requests.",
};

export const invariantDescriptions = {
  ResetRequiresPopulatedThread: "A tutor thread reset can only run while the thread is populated.",
  UnmountedStopsActiveWork: "Once unmounted, no streaming turn or reset request stays active.",
  ErrorRestoresDraft: "When a turn fails with error, the learner's draft is always restored.",
  ResettingDoesNotStream: "A thread reset never runs after the tutor panel has unmounted.",
  Deadlock: "The tutor conversation flow always offers a valid next step.",
};

export const colors = {
  Idle: "blue",
  Active: "orange",
  Populated: "teal",
  Error: "pink",
};

export const state = (v) => {
  if (!v.mounted) return "Unmounted";
  if (v.turn === "resetting") return "Resetting Thread";
  if (v.turn === "streaming") {
    return v.draft === "typed" ? "Streaming (Draft Prefilled)" : "Streaming Turn";
  }
  if (v.turn === "error") return "Turn Error (Draft Restored)";
  return v.thread === "populated" ? "Populated (Idle)" : "Empty (Idle)";
};

export const group = (v) => {
  if (!v.mounted) return "Populated";
  if (v.turn === "error") return "Error";
  if (v.turn === "streaming" || v.turn === "resetting") return "Active";
  if (v.thread === "populated") return "Populated";
  return "Idle";
};

export const step = (action) => {
  switch (action) {
    case "typeDraft":
      return "type draft";
    case "clearDraft":
      return "clear draft";
    case "receiveStudyGuidePrompt":
      return "Study Guide handoff";
    case "sendTurn":
      return "send SSE turn";
    case "turnDone":
      return "turn complete";
    case "turnFailRestoreDraft":
      return "SSE fail -> restore";
    case "startReset":
      return "reset thread";
    case "resetDone":
      return "reset complete";
    case "resetFailed":
      return "reset failed";
    case "unmountTutor":
      return "unmount (abort)";
    default:
      return action;
  }
};

export const actors = [
  { id: "Learner", label: "Learner", tone: "neutral" },
  { id: "Study Guide", label: "Study Guide", tone: "muted" },
  { id: "Tutor Panel", label: "Tutor Panel", tone: "accent" },
  { id: "Tutor API", label: "Tutor API", tone: "accent" },
];

export const message = (action, from) => {
  switch (action) {
    case "Init":
      return { from: "Tutor Panel", to: "Tutor Panel", label: "mount empty" };
    case "typeDraft":
      return { from: "Learner", to: "Tutor Panel", label: "type question" };
    case "clearDraft":
      return { from: "Learner", to: "Tutor Panel", label: "clear draft" };
    case "receiveStudyGuidePrompt":
      return {
        from: "Study Guide",
        to: from.turn === "streaming" ? "Tutor Panel" : "Tutor API",
        label: from.turn === "streaming" ? "prefill draft" : "auto-send prompt",
      };
    case "sendTurn":
      return { from: "Learner", to: "Tutor API", label: "POST SSE turn" };
    case "turnDone":
      return { from: "Tutor API", to: "Tutor Panel", label: "done (populated)" };
    case "turnFailRestoreDraft":
      return { from: "Tutor API", to: "Tutor Panel", label: "error + restore draft" };
    case "startReset":
      return { from: "Learner", to: "Tutor API", label: "DELETE thread" };
    case "resetDone":
      return { from: "Tutor API", to: "Tutor Panel", label: "thread empty" };
    case "resetFailed":
      return { from: "Tutor API", to: "Tutor Panel", label: "reset failed" };
    case "unmountTutor":
      return { from: "Tutor Panel", to: "Tutor API", label: "abort" };
    default:
      return { from: "Tutor Panel", to: "Tutor Panel", label: action };
  }
};

export const narrate = (action, from) => {
  switch (action) {
    case "Init":
      return "The tutor panel mounted with an empty thread and empty draft.";
    case "typeDraft":
      return "Learner typed a question into the tutor composer.";
    case "clearDraft":
      return "Learner cleared the draft composer.";
    case "receiveStudyGuidePrompt":
      return from.turn === "streaming"
        ? "A Study Guide prompt arrived mid-stream and prefilled the draft instead of colliding."
        : "A Study Guide prompt auto-sent immediately over SSE.";
    case "sendTurn":
      return "Learner sent the draft over SSE and cleared the composer.";
    case "turnDone":
      return "The tutor response completed and populated the thread.";
    case "turnFailRestoreDraft":
      return "The SSE turn failed and restored the learner's draft text.";
    case "startReset":
      return "Learner started resetting the populated tutor conversation.";
    case "resetDone":
      return "The tutor thread was cleared back to empty.";
    case "resetFailed":
      return "Reset failed and returned the populated thread to idle.";
    case "unmountTutor":
      return "Unmounting aborted any active SSE turn.";
    default:
      return `${action} ran.`;
  }
};

export const explainDisabled = (action, v) => {
  if (action === "startReset" && v.thread !== "populated") {
    return "Reset is disabled when the tutor thread is already empty.";
  }
  if (action === "startReset" && v.turn !== "idle") {
    return "Wait for the active tutor turn to settle before resetting.";
  }
  return undefined;
};

export const scenarios = [
  {
    name: "Study Guide handoff mid-stream prefills then sends",
    description:
      "Learner sends a turn; a Study Guide prompt arrives mid-stream and prefills draft until the turn completes.",
    steps: ["typeDraft", "sendTurn", "receiveStudyGuidePrompt", "turnDone", "sendTurn", "turnDone"],
    expect: (v) => v.thread === "populated" && v.turn === "idle" && v.draft === "empty",
  },
  {
    name: "SSE error restores draft for retry",
    description: "A failed turn restores draft so learner can re-send without retyping.",
    steps: ["typeDraft", "sendTurn", "turnFailRestoreDraft", "sendTurn", "turnDone"],
    expect: (v) => v.thread === "populated" && v.turn === "idle",
  },
  {
    name: "Populate then reset thread cleanly",
    description: "Populated idle thread resets back to empty.",
    steps: ["receiveStudyGuidePrompt", "turnDone", "startReset", "resetDone"],
    expect: (v) => v.thread === "empty" && v.turn === "idle",
  },
];

export const preview = (v) => ({
  summary: state(v),
  badges: [
    { label: `thread: ${v.thread}`, tone: v.thread === "populated" ? "accent" : "muted" },
    { label: `turn: ${v.turn}`, tone: v.turn === "error" ? "alarm" : "neutral" },
  ],
  cards: [
    {
      title: "Tutor Thread",
      subtitle: String(v.thread),
      tone: v.turn === "error" ? "alarm" : "neutral",
      fields: [
        { label: "turn", value: String(v.turn) },
        { label: "draft", value: String(v.draft) },
      ],
      actions: [
        { label: "receiveStudyGuidePrompt", action: "receiveStudyGuidePrompt", tone: "accent" },
        { label: "sendTurn", action: "sendTurn", tone: "accent" },
        { label: "startReset", action: "startReset", tone: "alarm" },
      ],
    },
  ],
});
