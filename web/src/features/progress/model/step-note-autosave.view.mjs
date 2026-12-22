export const title = "Step Note Autosave Machine";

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
        label: to.inFlight !== null && from.inFlight === null ? `flush → save(${to.inFlight})` : "flush",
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
