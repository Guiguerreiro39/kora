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

    // happy-dom invokes Animation `onfinish` without binding `this` to the Animation
    // instance (unlike the WAAPI spec), which breaks motion-dom@15's `onNativeFinish`.
    if (typeof Animation !== "undefined") {
      let proto: object | null = Animation.prototype;
      let onFinishDesc: PropertyDescriptor | undefined;
      while (proto && !onFinishDesc) {
        onFinishDesc = Object.getOwnPropertyDescriptor(proto, "onfinish");
        if (!onFinishDesc) {
          proto = Object.getPrototypeOf(proto) as object | null;
        }
      }
      if (proto && onFinishDesc?.get && onFinishDesc.set) {
        Object.defineProperty(proto, "onfinish", {
          configurable: true,
          get() {
            return onFinishDesc.get?.call(this) ?? null;
          },
          set(fn: ((this: Animation, ev: AnimationPlaybackEvent) => unknown) | null) {
            onFinishDesc.set?.call(this, typeof fn === "function" ? fn.bind(this) : fn);
          },
        });
      }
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
