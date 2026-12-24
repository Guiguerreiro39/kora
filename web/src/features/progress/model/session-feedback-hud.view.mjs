export const title = "Session Feedback HUD & Deferred Removal";

export const stateDescriptions = {
  "Idle (Resource Present)": "No HUD pill is showing and the step resource is present.",
  "Idle (Resource Deleted)":
    "No HUD pill is showing after a deferred resource deletion committed once.",
  "Idle (Undo Cancelled)":
    "No HUD pill is showing after the learner canceled a pending resource removal.",
  "Tick Undo HUD": "Step 1 completion HUD pill is showing with an Undo action.",
  "Tick Undo + Badge": "Step 1 completion HUD pill is showing with an aligned unlocked badge.",
  "Resource Undo HUD": "Resource removal is armed for 5s inside the HUD pill before firing DELETE.",
  "Notice HUD": "A generic notice pill replaced any previous HUD entry after flushing commits.",
};

export const actionDescriptions = {
  tickStep1: "Shows the Step 1 completion Undo HUD and flushes any prior armed commit.",
  unlockBadgeForStep1: "Attaches an unlocked badge strictly matching the currently ticked step.",
  requestRemoveResource: "Marks the resource pending removal and arms a deferred DELETE commit.",
  undoHud: "Cancels the active HUD undo action and restores a pending resource without DELETE.",
  hudTimerExpire: "Expires the 5s HUD timer, flushing any armed DELETE exactly once.",
  dismissHud:
    "Dismisses the HUD pill manually and flushes any armed DELETE while keeping step highlight.",
  clearJust: "Clears the highlighted just-ticked step and any attached badge cue.",
  postNotice: "Replaces the active HUD slot with a notice, flushing any prior armed DELETE.",
  unmountShell: "Unmounts the authenticated shell, flushing any armed DELETE exactly once.",
  deleteFailedRestore: "Restores the resource after a committed DELETE fails on the server.",
  clearQueryCache: "Clears cached query state and resets pending resource removal tracking.",
};

export const invariantDescriptions = {
  AtMostOneDeletePerRemoval:
    "A single deferred resource removal never dispatches more than one DELETE request.",
  BadgeAlignedWithJustStep:
    "An unlocked badge cue is always attached to the exact step currently highlighted.",
  UndoNeverCommitsDelete:
    "Canceling a pending removal via Undo restores the resource and fires zero DELETE requests.",
  ArmedCommitMatchesResourceHud:
    "An armed deferred commit always corresponds to an active Resource Undo HUD pill.",
  Deadlock: "The HUD feedback lifecycle always allows a valid user action or settlement.",
};

export const colors = {
  Idle: "blue",
  Undo: "orange",
  Notice: "teal",
  Deleted: "pink",
};

export const state = (v) => {
  if (v.hudKind === "tick_undo") {
    return v.badgeStep === "s1" ? "Tick Undo + Badge" : "Tick Undo HUD";
  }
  if (v.hudKind === "resource_undo") {
    return "Resource Undo HUD";
  }
  if (v.hudKind === "notice") {
    return "Notice HUD";
  }
  if (v.resourceState === "deleted") {
    return "Idle (Resource Deleted)";
  }
  if (v.pendingCommit === "cancelled") {
    return "Idle (Undo Cancelled)";
  }
  return "Idle (Resource Present)";
};

export const group = (v) => {
  if (v.hudKind === "tick_undo" || v.hudKind === "resource_undo") return "Undo";
  if (v.hudKind === "notice") return "Notice";
  if (v.resourceState === "deleted") return "Deleted";
  return "Idle";
};

export const step = (action) => {
  switch (action) {
    case "tickStep1":
      return "tick step 1";
    case "unlockBadgeForStep1":
      return "unlock badge";
    case "requestRemoveResource":
      return "queue remove resource";
    case "undoHud":
      return "undo";
    case "hudTimerExpire":
      return "5s timer expire";
    case "dismissHud":
      return "dismiss pill";
    case "clearJust":
      return "clear highlight";
    case "postNotice":
      return "post notice";
    case "unmountShell":
      return "unmount shell";
    case "deleteFailedRestore":
      return "DELETE failed -> restore";
    case "clearQueryCache":
      return "clear cache";
    default:
      return action;
  }
};

export const actors = [
  { id: "Learner", label: "Learner", tone: "neutral" },
  { id: "HUD Pill", label: "HUD Pill", tone: "accent" },
  { id: "Resource API", label: "Resource API", tone: "accent" },
  { id: "Shell", label: "Shell", tone: "muted" },
];

export const message = (action, from) => {
  switch (action) {
    case "Init":
      return { from: "Shell", to: "HUD Pill", label: "mount empty slot" };
    case "tickStep1":
      return { from: "Learner", to: "HUD Pill", label: "tick s1 (flush prior)" };
    case "unlockBadgeForStep1":
      return { from: "Shell", to: "HUD Pill", label: "attach badge to s1" };
    case "requestRemoveResource":
      return { from: "Learner", to: "HUD Pill", label: "arm 5s DELETE" };
    case "undoHud":
      return { from: "Learner", to: "HUD Pill", label: "cancel + restore" };
    case "hudTimerExpire":
      return {
        from: "HUD Pill",
        to: from.pendingCommit === "armed" ? "Resource API" : "Shell",
        label: from.pendingCommit === "armed" ? "DELETE once" : "expire pill",
      };
    case "dismissHud":
      return { from: "Learner", to: "HUD Pill", label: "dismiss (flush)" };
    case "clearJust":
      return { from: "Shell", to: "HUD Pill", label: "clear justStep" };
    case "postNotice":
      return { from: "Shell", to: "HUD Pill", label: "replace with notice" };
    case "unmountShell":
      return { from: "Shell", to: "Resource API", label: "unmount flush" };
    case "deleteFailedRestore":
      return { from: "Resource API", to: "Shell", label: "error -> restore" };
    case "clearQueryCache":
      return { from: "Shell", to: "HUD Pill", label: "wipe pending map" };
    default:
      return { from: "HUD Pill", to: "HUD Pill", label: action };
  }
};

export const narrate = (action, from) => {
  switch (action) {
    case "Init":
      return "The session feedback HUD starts empty with the step resource present.";
    case "tickStep1":
      return from.pendingCommit === "armed"
        ? "Ticking step 1 replaced the resource Undo pill and flushed the armed DELETE once."
        : "Ticking step 1 opened the completion Undo HUD.";
    case "unlockBadgeForStep1":
      return "An unlocked badge was attached strictly to step 1 while its HUD was active.";
    case "requestRemoveResource":
      return "Removing the resource armed a 5s deferred DELETE inside the single HUD slot.";
    case "undoHud":
      return from.hudKind === "resource_undo"
        ? "Undo canceled the armed DELETE and restored the resource immediately."
        : "Undo cleared the step 1 completion HUD.";
    case "hudTimerExpire":
      return from.pendingCommit === "armed"
        ? "The 5s timer expired and committed the DELETE request exactly once."
        : "The HUD timer expired and cleared the pill.";
    case "dismissHud":
      return "Dismissing the pill cleared the HUD and flushed any armed commit without clearing step highlight.";
    case "clearJust":
      return "Cleared the highlighted step and attached badge cue.";
    case "postNotice":
      return "Posting a notice replaced the HUD slot after flushing any armed commit.";
    case "unmountShell":
      return "Unmounting the shell flushed any armed DELETE exactly once.";
    case "deleteFailedRestore":
      return "The DELETE API failed, so the resource was restored back to the cache.";
    case "clearQueryCache":
      return "Clearing the query cache wiped pending removal state.";
    default:
      return `${action} ran.`;
  }
};

export const explainDisabled = (action, v) => {
  if (action === "unlockBadgeForStep1" && v.justStep !== "s1") {
    return "Badges can only attach when step 1 is the active just-ticked step.";
  }
  if (action === "requestRemoveResource" && v.resourceState !== "present") {
    return "Resource is already pending removal or deleted.";
  }
  return undefined;
};

export const scenarios = [
  {
    name: "Remove resource then undo cancels DELETE",
    description: "Learner queues resource removal and hits Undo before 5s expires.",
    steps: ["requestRemoveResource", "undoHud"],
    expect: (v) =>
      v.pendingCommit === "cancelled" && v.resourceState === "present" && v.deleteCalls === 0,
  },
  {
    name: "Remove resource then timer expires commits once",
    description: "Letting the 5s HUD expire fires exactly one DELETE request.",
    steps: ["requestRemoveResource", "hudTimerExpire"],
    expect: (v) =>
      v.pendingCommit === "committed" && v.resourceState === "deleted" && v.deleteCalls === 1,
  },
  {
    name: "Tick step 1 unlocks aligned badge",
    description: "Badge cue matches justStep immediately after step 1 tick.",
    steps: ["tickStep1", "unlockBadgeForStep1"],
    expect: (v) => v.justStep === "s1" && v.badgeStep === "s1",
  },
];

export const preview = (v) => ({
  summary: state(v),
  badges: [
    { label: `hud: ${v.hudKind}`, tone: v.hudKind === "empty" ? "muted" : "accent" },
    { label: `DELETEs: ${v.deleteCalls}`, tone: v.deleteCalls > 1 ? "alarm" : "neutral" },
  ],
  cards: [
    {
      title: "HUD Slot",
      subtitle: String(v.hudKind),
      tone: v.hudKind === "empty" ? "muted" : "accent",
      fields: [
        { label: "pendingCommit", value: String(v.pendingCommit) },
        { label: "justStep", value: String(v.justStep) },
        { label: "badgeStep", value: String(v.badgeStep) },
      ],
      actions: [
        { label: "tickStep1", action: "tickStep1", tone: "accent" },
        { label: "undoHud", action: "undoHud", tone: "neutral" },
        { label: "hudTimerExpire", action: "hudTimerExpire", tone: "muted" },
      ],
    },
    {
      title: "Resource Removal",
      subtitle: String(v.resourceState),
      tone: v.resourceState === "deleted" ? "alarm" : "neutral",
      fields: [
        { label: "resourceState", value: String(v.resourceState) },
        { label: "deleteCalls", value: String(v.deleteCalls) },
      ],
      actions: [
        { label: "requestRemoveResource", action: "requestRemoveResource", tone: "alarm" },
        { label: "deleteFailedRestore", action: "deleteFailedRestore", tone: "neutral" },
      ],
    },
  ],
});
