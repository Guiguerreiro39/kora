export const title = "Modal AI SSE Panel (Study Guide / Chapter Summary)";

export const stateDescriptions = {
  "Closed (Uncached)": "Modal is closed and no AI content has been cached yet.",
  "Closed (Cached)": "Modal is closed with cached content available for lazy GET.",
  "Open (Idle)": "Modal is open with no active GET or SSE request.",
  "Open (Lazy GET)": "Modal opened cached content and is running a lazy GET query.",
  "Streaming (Open)": "SSE generation is actively streaming inside the open modal.",
  "Streaming (Closed)":
    "User closed the modal without aborting the SSE stream; completion still caches.",
  "Stream Error": "The last SSE generation failed and displays an error inside the modal.",
  Unmounted: "Panel unmounted cleanly with dialog closed and all requests aborted.",
};

export const actionDescriptions = {
  openDialog: "Opens the modal and starts a lazy GET if content is already cached.",
  closeDialog: "Closes the modal without aborting an active SSE stream.",
  lazyGetDone: "Completes the lazy GET query for cached content.",
  startSseGenerate: "Cancels any active lazy GET and starts POST SSE generation.",
  sseComplete: "Finishes SSE generation and caches content even when the modal is closed.",
  sseFail: "Records an SSE generation failure and stops streaming.",
  unmountPanel: "Unmounts the panel, closing the modal and aborting both GET and SSE requests.",
};

export const invariantDescriptions = {
  NoConcurrentGetAndSse:
    "A lazy GET query and a POST SSE generation request never run concurrently.",
  UnmountedHasNoActiveRequests:
    "Once unmounted, no GET request, SSE stream, or open dialog remains active.",
  StreamingClearsError: "While SSE generation is actively streaming, streamError is cleared.",
  Deadlock: "The modal SSE lifecycle always permits a valid user action or completion.",
};

export const colors = {
  Idle: "blue",
  Active: "orange",
  Cached: "teal",
  Error: "pink",
};

export const state = (v) => {
  if (!v.mounted) return "Unmounted";
  if (v.sseActive) return v.dialogOpen ? "Streaming (Open)" : "Streaming (Closed)";
  if (v.streamError) return "Stream Error";
  if (v.lazyGetActive) return "Open (Lazy GET)";
  if (v.dialogOpen) return "Open (Idle)";
  return v.cached ? "Closed (Cached)" : "Closed (Uncached)";
};

export const group = (v) => {
  if (!v.mounted) return "Cached";
  if (v.streamError) return "Error";
  if (v.sseActive || v.lazyGetActive) return "Active";
  if (v.cached) return "Cached";
  return "Idle";
};

export const step = (action) => {
  switch (action) {
    case "openDialog":
      return "open modal";
    case "closeDialog":
      return "close modal";
    case "lazyGetDone":
      return "GET finished";
    case "startSseGenerate":
      return "start SSE";
    case "sseComplete":
      return "SSE done (cache)";
    case "sseFail":
      return "SSE failed";
    case "unmountPanel":
      return "unmount (abort)";
    default:
      return action;
  }
};

export const actors = [
  { id: "Learner", label: "Learner", tone: "neutral" },
  { id: "Modal", label: "Modal", tone: "accent" },
  { id: "Content API", label: "Content API", tone: "accent" },
];

export const message = (action, _from, to) => {
  switch (action) {
    case "Init":
      return { from: "Modal", to: "Modal", label: "mount closed" };
    case "openDialog":
      return {
        from: "Learner",
        to: to.lazyGetActive ? "Content API" : "Modal",
        label: to.lazyGetActive ? "open + lazy GET" : "open modal",
      };
    case "closeDialog":
      return { from: "Learner", to: "Modal", label: "close (keep SSE)" };
    case "lazyGetDone":
      return { from: "Content API", to: "Modal", label: "200 OK cached" };
    case "startSseGenerate":
      return { from: "Learner", to: "Content API", label: "POST SSE (cancel GET)" };
    case "sseComplete":
      return { from: "Content API", to: "Modal", label: "done -> cache" };
    case "sseFail":
      return { from: "Content API", to: "Modal", label: "stream error" };
    case "unmountPanel":
      return { from: "Modal", to: "Content API", label: "abort all" };
    default:
      return { from: "Modal", to: "Modal", label: action };
  }
};

export const narrate = (action, from, to) => {
  switch (action) {
    case "Init":
      return "The modal SSE panel mounted closed with no cached content.";
    case "openDialog":
      return to.lazyGetActive
        ? "Opening the modal triggered a lazy GET for cached content."
        : "Opening the modal revealed the panel.";
    case "closeDialog":
      return from.sseActive
        ? "Closing the modal kept the active SSE stream running in the background."
        : "Closing the modal hid the panel.";
    case "lazyGetDone":
      return "The lazy GET query finished delivering cached markdown.";
    case "startSseGenerate":
      return "Starting SSE generation canceled any active GET and cleared prior stream errors.";
    case "sseComplete":
      return from.dialogOpen
        ? "SSE completed and cached the content inside the open modal."
        : "SSE completed while the modal was closed and still populated the cache.";
    case "sseFail":
      return "SSE generation failed and surfaced a retryable error.";
    case "unmountPanel":
      return "Unmounting aborted all active GET and SSE requests.";
    default:
      return `${action} ran.`;
  }
};

export const explainDisabled = (action, v) => {
  if (action === "startSseGenerate" && !v.dialogOpen) {
    return "Open the modal before starting SSE generation.";
  }
  if (action === "startSseGenerate" && v.sseActive) {
    return "An SSE generation stream is already active.";
  }
  return undefined;
};

export const scenarios = [
  {
    name: "Close modal mid-SSE still caches result",
    description: "Closing dialog does not abort SSE; completion populates cache cleanly.",
    steps: ["openDialog", "startSseGenerate", "closeDialog", "sseComplete"],
    expect: (v) => v.cached === true && !v.sseActive && !v.dialogOpen,
  },
  {
    name: "Regenerate cancels active lazy GET",
    description: "Opening cached content starts GET, then startSseGenerate cancels GET atomically.",
    steps: [
      "openDialog",
      "startSseGenerate",
      "sseComplete",
      "closeDialog",
      "openDialog",
      "startSseGenerate",
    ],
    expect: (v) => v.sseActive === true && v.lazyGetActive === false,
  },
  {
    name: "Unmount aborts active stream",
    description: "Unmounting mid-stream closes dialog and cancels active SSE.",
    steps: ["openDialog", "startSseGenerate", "unmountPanel"],
    expect: (v) => !v.mounted && !v.sseActive && !v.lazyGetActive,
  },
];

export const preview = (v) => ({
  summary: state(v),
  badges: [
    { label: v.cached ? "Cached" : "Uncached", tone: v.cached ? "accent" : "muted" },
    { label: v.dialogOpen ? "Open" : "Closed", tone: "neutral" },
  ],
  cards: [
    {
      title: "Modal State",
      subtitle: v.mounted ? "mounted" : "unmounted",
      tone: v.streamError ? "alarm" : v.dialogOpen ? "accent" : "neutral",
      fields: [
        { label: "dialogOpen", value: v.dialogOpen ? "true" : "false" },
        { label: "cached", value: v.cached ? "true" : "false" },
        { label: "streamError", value: v.streamError ? "true" : "false" },
      ],
      actions: [
        { label: "openDialog", action: "openDialog", tone: "accent" },
        { label: "closeDialog", action: "closeDialog", tone: "muted" },
        { label: "unmountPanel", action: "unmountPanel", tone: "alarm" },
      ],
    },
    {
      title: "Network Requests",
      subtitle: v.sseActive ? "SSE" : v.lazyGetActive ? "GET" : "idle",
      tone: v.sseActive || v.lazyGetActive ? "accent" : "muted",
      fields: [
        { label: "lazyGetActive", value: v.lazyGetActive ? "true" : "false" },
        { label: "sseActive", value: v.sseActive ? "true" : "false" },
      ],
      actions: [
        { label: "startSseGenerate", action: "startSseGenerate", tone: "accent" },
        { label: "sseComplete", action: "sseComplete", tone: "muted" },
        { label: "sseFail", action: "sseFail", tone: "alarm" },
      ],
    },
  ],
});
