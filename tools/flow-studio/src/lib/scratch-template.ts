export const SCRATCH_ENTRY_PATH = "tools/flow-studio/models/scratch-flow.tla.ts";

export const SCRATCH_MODEL_ID = "__scratch__:scratch-flow.tla.ts";

export const SCRATCH_STARTER_SOURCE = `// Scratch Flow — edit states, transitions, or invariants to model-check live in memory.
type Phase = "draft" | "review" | "published";

let phase: Phase = "draft";
let revisions = 0;

export const submitForReview = () => {
  if (phase === "draft") {
    phase = "review";
  }
};

export const requestRevision = () => {
  if (phase === "review" && revisions < 2) {
    revisions += 1;
    phase = "draft";
  }
};

export const publish = () => {
  if (phase === "review") {
    phase = "published";
  }
};

export const BoundedRevisions = () => revisions <= 2;
`;
