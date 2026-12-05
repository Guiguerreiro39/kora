import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll } from "vitest";
import { APPEARANCE_STORAGE_KEY, resetAppearanceMemoryState } from "@/shared/lib/appearance";
import { server } from "./msw-server";

beforeAll(() => {
  const win =
    typeof window !== "undefined"
      ? (window as unknown as { happyDOM?: { settings: Record<string, boolean> } })
      : undefined;
  if (win?.happyDOM) {
    win.happyDOM.settings.disableCSSFileLoading = true;
    win.happyDOM.settings.handleDisabledFileLoadingAsSuccess = true;
  }
  server.listen({ onUnhandledRequest: "error" });

  if (typeof Element !== "undefined") {
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.setPointerCapture ??= () => {};
    Element.prototype.releasePointerCapture ??= () => {};
    Element.prototype.scrollIntoView ??= () => {};

    // happy-dom eagerly constructs an Animation.finished promise and rejects it
    // on cancel() even when callers (e.g. motion-dom) never read .finished.
    if (typeof Element.prototype.animate === "function") {
      const originalAnimate = Element.prototype.animate;
      Element.prototype.animate = function animateWithHandledFinished(...args) {
        const animation = originalAnimate.apply(this, args);
        void animation.finished?.catch(() => undefined);
        return animation;
      };
    }
  }
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(APPEARANCE_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  if (typeof document !== "undefined") {
    delete document.documentElement.dataset.theme;
  }
  resetAppearanceMemoryState();
});

afterAll(() => {
  server.close();
});
