import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  APPEARANCE_INIT_SCRIPT,
  APPEARANCE_STORAGE_KEY,
  applyAppearance,
  getStoredAppearance,
  setAppearance,
  THEME_COLOR_DARK,
  THEME_COLOR_LIGHT,
  useAppearance,
} from "@/shared/lib/appearance";

function createMatchMediaStub(initialMatches: boolean) {
  let matches = initialMatches;
  const listeners = new Set<(event: MediaQueryListEvent) => void>();

  const mql = {
    get matches() {
      return matches;
    },
    media: "(prefers-color-scheme: dark)",
    onchange: null,
    addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
      listeners.add(listener);
    },
    removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
      listeners.delete(listener);
    },
    dispatchEvent: () => true,
  } as unknown as MediaQueryList;

  return {
    mql,
    setMatches(next: boolean) {
      matches = next;
      const event = { matches: next, media: mql.media } as MediaQueryListEvent;
      for (const listener of listeners) {
        listener(event);
      }
    },
  };
}

describe("appearance controller & FOUC prevention script", () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    document.head
      .querySelectorAll('meta[name="theme-color"], meta[name="color-scheme"]')
      .forEach((el) => {
        el.remove();
      });
    const colorSchemeMeta = document.createElement("meta");
    colorSchemeMeta.name = "color-scheme";
    colorSchemeMeta.content = "light dark";
    document.head.appendChild(colorSchemeMeta);

    const themeColorMeta = document.createElement("meta");
    themeColorMeta.name = "theme-color";
    themeColorMeta.content = THEME_COLOR_LIGHT;
    document.head.appendChild(themeColorMeta);
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  it("defaults to system when nothing is stored", () => {
    expect(getStoredAppearance()).toBe("system");
  });

  it("persists dark and light overrides and clears storage when returning to system", () => {
    const stub = createMatchMediaStub(false);
    window.matchMedia = vi.fn(() => stub.mql);

    expect(setAppearance("dark")).toBe("dark");
    expect(localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "dark",
    );

    expect(setAppearance("light")).toBe("light");
    expect(localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_LIGHT,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "light",
    );

    expect(setAppearance("system")).toBe("light");
    expect(localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBeNull();
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "light dark",
    );
  });

  it("applies system dark theme-color when OS prefers dark and mode is system", () => {
    const stub = createMatchMediaStub(true);
    window.matchMedia = vi.fn(() => stub.mql);

    expect(applyAppearance("system")).toBe("dark");
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );
  });

  it("executes APPEARANCE_INIT_SCRIPT synchronously before paint without flash", () => {
    const stub = createMatchMediaStub(false);
    window.matchMedia = vi.fn(() => stub.mql);

    localStorage.setItem(APPEARANCE_STORAGE_KEY, "dark");
    // Evaluate the inline FOUC script as the browser does in <head>
    new Function(APPEARANCE_INIT_SCRIPT)();

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "dark",
    );
  });

  it("handles OS dark preference in APPEARANCE_INIT_SCRIPT when no override is stored", () => {
    const stub = createMatchMediaStub(true);
    window.matchMedia = vi.fn(() => stub.mql);

    new Function(APPEARANCE_INIT_SCRIPT)();

    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "light dark",
    );
  });

  it("still applies theme gracefully when localStorage throws", () => {
    const stub = createMatchMediaStub(false);
    window.matchMedia = vi.fn(() => stub.mql);
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });

    try {
      expect(setAppearance("dark")).toBe("dark");
      expect(document.documentElement.dataset.theme).toBe("dark");
    } finally {
      setItemSpy.mockRestore();
    }
  });

  it("reacts to OS prefers-color-scheme changes and cross-tab storage events in useAppearance", () => {
    const stub = createMatchMediaStub(false);
    window.matchMedia = vi.fn(() => stub.mql);

    const { result } = renderHook(() => useAppearance());
    expect(result.current.appearance).toBe("system");
    expect(result.current.resolvedTheme).toBe("light");

    act(() => {
      stub.setMatches(true);
    });
    expect(result.current.resolvedTheme).toBe("dark");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );

    act(() => {
      localStorage.setItem(APPEARANCE_STORAGE_KEY, "light");
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: APPEARANCE_STORAGE_KEY,
          newValue: "light",
        }),
      );
    });
    expect(result.current.appearance).toBe("light");
    expect(result.current.resolvedTheme).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");
  });
});
