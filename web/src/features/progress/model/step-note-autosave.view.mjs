export const title = "Step Note Autosave Machine";

export const stateDescriptions = {
  "Idle (clean)":
    "The note editor matches the last saved text with no save request or debounce timer active.",
  "Dirty (debounce pending)":
    "The Learner edited the note and a debounce timer is waiting to send the update automatically.",
  "Saving (queued)":
    "Autosave is in saving status while a follow-up update is queued rather than actively in flight.",
  "Saving in flight":
    "A save request is currently running to persist the latest draft to the server.",
  Saved:
    "The latest draft was confirmed saved by the server and no further changes are pending.",
  "Save error":
    "The last save request failed and the editor is waiting for the Learner to retry or edit again.",
  "Error (retry scheduled)":
    "A save failed while a newer draft existed, so an automatic retry timer is already scheduled.",
  Unmounted:
    "The note editor component unmounted with no active save request or timer left behind.",
  "Unmounted (in-flight save)":
    "The note editor unmounted after clearing its timer while a final save request is still finishing.",
};

export const actionDescriptions = {
  edit:
    "Updates the Learner's draft text and schedules a debounce timer (or clears it if reverted to the last saved text).",
  timerFire:
    "Runs when the debounce delay expires, starting a save request if unsaved changes remain.",
  flush:
    "Cancels any waiting debounce timer and immediately dispatches a save when unsaved text exists.",
  retry:
    "Manually retries saving the current draft after a previous save failure.",
  saveSucceeded:
    "Marks the in-flight note version saved and schedules another save if newer edits arrived meanwhile.",
  saveFailed:
    "Records a save failure, clears the in-flight request, and surfaces error status (keeping any newer edit timer).",
  unmount:
    "Cleans up the debounce timer when the editor closes and flushes unsaved text if no save is already in flight.",
};

export const invariantDescriptions = {
  SavingStatusExplained:
    "Whenever the editor reports saving status, there is a concrete reason (an active request, pending timer, or unmount flush).",
  SavedMatchesDraft:
    "Whenever the editor reports Saved, the visible draft exactly matches the last saved text and no request is in flight.",
  IdleNoInFlight:
    "While mounted with a save request in flight, the editor status accurately reports saving.",
  NoTimerWhileUnmounted:
    "Once the editor component unmounts, no pending debounce timer is ever left running.",
  Deadlock:
    "The autosave flow never gets stuck in an unintended dead end where no valid next step exists.",
};

export const colors = {
  Idle: "blue",
  Active: "orange",
  Saved: "teal",
  Error: "pink",
};

export const state = (v) => {
  if (v.unmounted) {
    return v.inFlight !== null ? "Unmounted (in-flight save)" : "Unmounted";
  }
  if (v.status === "error") {
    return v.timerPending ? "Error (retry scheduled)" : "Save error";
  }
  if (v.status === "saving") {
    return v.inFlight !== null ? "Saving in flight" : "Saving (queued)";
  }
  if (v.status === "saved") {
    return "Saved";
  }
  return v.timerPending ? "Dirty (debounce pending)" : "Idle (clean)";
};

export const group = (v) => {
  if (v.status === "error") {
    return "Error";
  }
  if (v.status === "saving" || v.timerPending) {
    return "Active";
  }
  if (v.status === "saved" || v.unmounted) {
    return "Saved";
  }
  return "Idle";
};

export const step = (action, from, to) => {
  switch (action) {
    case "edit":
      return to.draft === to.lastSaved
        ? "edit reverts to saved text"
        : `edit draft (${from.draft} → ${to.draft})`;
    case "timerFire":
      return to.inFlight !== null ? "debounce fires save" : "debounce fires (no-op)";
    case "flush":
      return to.inFlight !== null && from.inFlight === null
        ? "flush starts save"
        : "flush requested";
    case "retry":
      return to.inFlight !== null ? "retry starts save" : "retry (no-op)";
    case "saveSucceeded":
      return to.timerPending ? "save ok (newer edit queued)" : "save confirmed";
    case "saveFailed":
      return to.timerPending ? "save failed (retry scheduled)" : "save failed";
    case "unmount":
      return "component unmounts";
    default:
      return action;
  }
};

export const actors = [
  { id: "Learner", label: "Learner", tone: "neutral" },
  { id: "Autosave Machine", label: "Autosave Machine", tone: "accent" },
  { id: "Debounce Timer", label: "Debounce Timer", tone: "muted" },
  { id: "Save API", label: "Save API", tone: "accent" },
  { id: "Component", label: "Component", tone: "neutral" },
];

export const message = (action, from, to, signature) => {
  switch (action) {
    case "Init":
      return { from: "Component", to: "Autosave Machine", label: "mount with initial note" };
    case "edit":
      return {
        from: "Learner",
        to: "Autosave Machine",
        label: `edit(${to.draft})`,
      };
    case "timerFire":
      return {
        from: "Debounce Timer",
        to: "Save API",
        label: to.inFlight !== null ? `startSave(${to.inFlight})` : "timerFire (idle)",
      };
    case "flush":
      return {
        from: "Component",
        to: to.inFlight !== null && from.inFlight === null ? "Save API" : "Autosave Machine",
        label:
          to.inFlight !== null && from.inFlight === null ? `flush → save(${to.inFlight})` : "flush",
      };
    case "retry":
      return {
        from: "Learner",
        to: "Save API",
        label: to.inFlight !== null ? `retry(${to.inFlight})` : "retry (clean)",
      };
    case "saveSucceeded":
      return {
        from: "Save API",
        to: "Autosave Machine",
        label: `200 OK (${to.lastSaved})`,
      };
    case "saveFailed":
      return {
        from: "Save API",
        to: "Autosave Machine",
        label: "save failed",
      };
    case "unmount":
      return {
        from: "Component",
        to: "Autosave Machine",
        label: "unmount cleanup",
      };
    default:
      return {
        from: "Autosave Machine",
        to: "Autosave Machine",
        label: String(signature ?? action),
      };
  }
};

export const narrate = (action, from, to, signature) => {
  switch (action) {
    case "Init":
      return `The note editor mounted cleanly with draft and lastSaved set to ${JSON.stringify(to.draft)}.`;
    case "edit":
      if (to.draft === to.lastSaved && from.draft !== to.lastSaved) {
        return `The Learner reverted the draft back to ${JSON.stringify(to.draft)}, clearing the pending debounce timer.`;
      }
      if (to.inFlight !== null) {
        return `The Learner edited the draft to ${JSON.stringify(to.draft)} while ${JSON.stringify(to.inFlight)} was still saving.`;
      }
      return `The Learner updated the draft from ${JSON.stringify(from.draft)} to ${JSON.stringify(to.draft)} and scheduled the debounce timer.`;
    case "timerFire":
      return to.inFlight !== null
        ? `The debounce timer fired and dispatched a save request for ${JSON.stringify(to.inFlight)}.`
        : "The debounce timer fired with nothing new to save.";
    case "flush":
      if (from.inFlight === null && to.inFlight !== null) {
        return `Flush cancelled the debounce timer and immediately saved ${JSON.stringify(to.inFlight)}.`;
      }
      if (from.inFlight !== null) {
        return `Flush ran while ${JSON.stringify(from.inFlight)} was already in flight, keeping the latest draft queued.`;
      }
      return "Flush ran with no unsaved draft changes.";
    case "retry":
      return to.inFlight !== null
        ? `The Learner retried saving ${JSON.stringify(to.inFlight)}.`
        : "Retry ran with draft already matching lastSaved.";
    case "saveSucceeded":
      if (to.unmounted) {
        return `The in-flight save succeeded after unmount (lastSaved is now ${JSON.stringify(to.lastSaved)}).`;
      }
      return to.timerPending
        ? `Save of ${JSON.stringify(to.lastSaved)} succeeded, and a newer draft (${JSON.stringify(to.draft)}) scheduled the next save.`
        : `Save confirmed ${JSON.stringify(to.lastSaved)} and transitioned status to saved.`;
    case "saveFailed":
      if (to.unmounted) {
        return "The in-flight save failed after unmount and cleared inFlight.";
      }
      return to.timerPending
        ? "The save failed while a newer draft was waiting, so status became error with a retry timer scheduled."
        : "The save failed and transitioned status to error so the Learner can retry.";
    case "unmount":
      return to.inFlight !== null
        ? "The editor unmounted, cleared the timer, and left the in-flight request to settle."
        : "The editor unmounted and flushed any unsaved changes directly.";
    default:
      return `${action} executed (${signature ?? action}).`;
  }
};

export const scenarios = [
  {
    name: "Edit, debounce fire, and save succeeds",
    description: "Learner edits a note, the debounce timer fires, and the server confirms save.",
    steps: ['edit("v1")', "timerFire", "saveSucceeded"],
    expect: (v) => v.status === "saved" && v.draft === v.lastSaved && v.inFlight === null,
  },
  {
    name: "Save failure and retry recovery",
    description: "An in-flight save fails into error status and Learner retries until saved.",
    steps: ['edit("v1")', "timerFire", "saveFailed", "retry", "saveSucceeded"],
    expect: (v) => v.status === "saved" && v.lastSaved === "v1" && v.inFlight === null,
  },
  {
    name: "Unmount while dirty clears pending timer",
    description: "Unmounting mid-debounce cancels the pending timer cleanly.",
    reach: (v) => v.unmounted === true && v.timerPending === false,
  },
];

export const preview = (v) => {
  const phase = group(v);
  const label = state(v);
  const saveTone =
    v.status === "error"
      ? "alarm"
      : v.status === "saving" || v.timerPending
        ? "accent"
        : v.status === "saved"
          ? "muted"
          : "neutral";
  const dirty = v.draft !== v.lastSaved;

  const badges = [{ label: `${phase}: ${String(v.status ?? "idle")}`, tone: saveTone }];
  if (dirty) {
    badges.push({ label: "Unsaved changes", tone: "accent" });
  }
  if (v.unmounted) {
    badges.push({ label: "Unmounted", tone: "muted" });
  }

  return {
    summary: label,
    badges,
    cards: [
      {
        title: "Note Editor",
        subtitle: dirty ? "dirty" : "clean",
        tone: v.unmounted ? "muted" : dirty ? "accent" : "neutral",
        fields: [
          { label: "draft", value: String(v.draft ?? "") },
          { label: "lastSaved", value: String(v.lastSaved ?? "") },
          {
            label: "unmounted",
            value: v.unmounted ? "true" : "false",
            tone: v.unmounted ? "muted" : "neutral",
          },
        ],
        actions: [
          { label: 'edit("v1")', action: "edit", signature: 'edit("v1")', tone: "accent" },
          { label: "unmount", action: "unmount", tone: "muted" },
        ],
      },
      {
        title: "Autosave Sync",
        subtitle: String(v.status ?? "idle"),
        tone: saveTone,
        fields: [
          {
            label: "status",
            value: String(v.status ?? "idle"),
            tone: saveTone,
          },
          {
            label: "inFlight",
            value: v.inFlight === null || v.inFlight === undefined ? "none" : String(v.inFlight),
            tone: v.inFlight !== null && v.inFlight !== undefined ? "accent" : "muted",
          },
          {
            label: "timerPending",
            value: v.timerPending ? "true" : "false",
            tone: v.timerPending ? "accent" : "muted",
          },
        ],
        actions: [
          { label: "timerFire", action: "timerFire", tone: "neutral" },
          { label: "flush", action: "flush", tone: "accent" },
          { label: "retry", action: "retry", tone: "accent" },
          { label: "saveSucceeded", action: "saveSucceeded", tone: "muted" },
          { label: "saveFailed", action: "saveFailed", tone: "alarm" },
        ],
      },
    ],
  };
};
