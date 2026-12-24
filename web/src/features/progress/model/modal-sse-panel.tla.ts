import { createInitialModalSsePanelState, stepModalSsePanel } from "./modal-sse-panel.machine.ts";

const initial = createInitialModalSsePanelState();

let dialogOpen: boolean = initial.dialogOpen;
let cached: boolean = initial.cached;
let lazyGetActive: boolean = initial.lazyGetActive;
let sseActive: boolean = initial.sseActive;
let streamError: boolean = initial.streamError;
let mounted: boolean = initial.mounted;

function apply(next: typeof initial): void {
  dialogOpen = next.dialogOpen;
  cached = next.cached;
  lazyGetActive = next.lazyGetActive;
  sseActive = next.sseActive;
  streamError = next.streamError;
  mounted = next.mounted;
}

export function openDialog(): void {
  if (!mounted || dialogOpen) return;
  apply(
    stepModalSsePanel(
      { dialogOpen, cached, lazyGetActive, sseActive, streamError, mounted },
      { type: "openDialog" },
    ),
  );
}

export function closeDialog(): void {
  if (!mounted || !dialogOpen) return;
  apply(
    stepModalSsePanel(
      { dialogOpen, cached, lazyGetActive, sseActive, streamError, mounted },
      { type: "closeDialog" },
    ),
  );
}

export function lazyGetDone(): void {
  if (!mounted || !lazyGetActive) return;
  apply(
    stepModalSsePanel(
      { dialogOpen, cached, lazyGetActive, sseActive, streamError, mounted },
      { type: "lazyGetDone" },
    ),
  );
}

export function startSseGenerate(): void {
  if (!mounted || !dialogOpen || sseActive) return;
  apply(
    stepModalSsePanel(
      { dialogOpen, cached, lazyGetActive, sseActive, streamError, mounted },
      { type: "startSseGenerate" },
    ),
  );
}

export function sseComplete(): void {
  if (!mounted || !sseActive) return;
  apply(
    stepModalSsePanel(
      { dialogOpen, cached, lazyGetActive, sseActive, streamError, mounted },
      { type: "sseComplete" },
    ),
  );
}

export function sseFail(): void {
  if (!mounted || !sseActive) return;
  apply(
    stepModalSsePanel(
      { dialogOpen, cached, lazyGetActive, sseActive, streamError, mounted },
      { type: "sseFail" },
    ),
  );
}

export function unmountPanel(): void {
  if (!mounted) return;
  apply(
    stepModalSsePanel(
      { dialogOpen, cached, lazyGetActive, sseActive, streamError, mounted },
      { type: "unmountPanel" },
    ),
  );
}

export function NoConcurrentGetAndSse(): boolean {
  return !(lazyGetActive && sseActive);
}

export function UnmountedHasNoActiveRequests(): boolean {
  if (!mounted) {
    return !lazyGetActive && !sseActive && !dialogOpen;
  }
  return true;
}

export function StreamingClearsError(): boolean {
  if (sseActive) {
    return !streamError;
  }
  return true;
}
