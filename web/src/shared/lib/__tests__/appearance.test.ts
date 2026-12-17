import { act, renderHook } from "@testing-library/react";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  APPEARANCE_INIT_SCRIPT,
  APPEARANCE_STORAGE_KEY,
  applyAppearance,
  getStoredAppearance,
  resetAppearanceMemoryState,
  setAppearance,
  THEME_COLOR_DARK,
  THEME_COLOR_LIGHT,
  useAppearance,
} from "@/shared/lib/appearance";

function AppearanceServerProbe() {
  const { appearance, resolvedTheme } = useAppearance();
  return React.createElement("span", null, `${appearance}:${resolvedTheme}`);
}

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
    resetAppearanceMemoryState();
    document.documentElement.dataset.theme = "dark";
    document.head
      .querySelectorAll('meta[name="theme-color"], meta[name="color-scheme"]')
      .forEach((el) => {
        el.remove();
      });
    const colorSchemeMeta = document.createElement("meta");
    colorSchemeMeta.name = "color-scheme";
    colorSchemeMeta.content = "dark";
    document.head.appendChild(colorSchemeMeta);

    const themeColorMeta = document.createElement("meta");
    themeColorMeta.name = "theme-color";
    themeColorMeta.content = THEME_COLOR_DARK;
    document.head.appendChild(themeColorMeta);
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    localStorage.clear();
    resetAppearanceMemoryState();
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.darkOnly;
    window.history.replaceState({}, "", "/");
  });

  it("defaults to dark when storage is unset or contains an unrecognized value", () => {
    expect(getStoredAppearance()).toBe("dark");

    localStorage.setItem(APPEARANCE_STORAGE_KEY, "sepia");
    expect(getStoredAppearance()).toBe("dark");
  });

  it("renders dark appearance in the SSR server snapshot", () => {
    expect(renderToStaticMarkup(React.createElement(AppearanceServerProbe))).toBe(
      "<span>dark:dark</span>",
    );
  });

  it("explicitly persists dark, light, and system in localStorage and updates DOM and meta tags", () => {
    const stub = createMatchMediaStub(false);
    window.matchMedia = vi.fn(() => stub.mql);

    expect(setAppearance("light")).toBe("light");
    expect(localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("light");
    expect(getStoredAppearance()).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_LIGHT,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "light",
    );

    expect(setAppearance("system")).toBe("light");
    expect(localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("system");
    expect(getStoredAppearance()).toBe("system");
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_LIGHT,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "light dark",
    );

    expect(setAppearance("dark")).toBe("dark");
    expect(localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("dark");
    expect(getStoredAppearance()).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "dark",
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

  it("defaults unset or invalid storage to dark in APPEARANCE_INIT_SCRIPT even on light-mode OS", () => {
    const stub = createMatchMediaStub(false);
    window.matchMedia = vi.fn(() => stub.mql);
    delete document.documentElement.dataset.theme;

    new Function(APPEARANCE_INIT_SCRIPT)();

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "dark",
    );

    localStorage.setItem(APPEARANCE_STORAGE_KEY, "invalid-value");
    delete document.documentElement.dataset.theme;
    new Function(APPEARANCE_INIT_SCRIPT)();

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "dark",
    );
  });

  it("overrides SSR dark defaults synchronously in APPEARANCE_INIT_SCRIPT when light is saved", () => {
    const stub = createMatchMediaStub(true);
    window.matchMedia = vi.fn(() => stub.mql);

    localStorage.setItem(APPEARANCE_STORAGE_KEY, "light");
    new Function(APPEARANCE_INIT_SCRIPT)();

    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_LIGHT,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "light",
    );
  });

  it("follows OS preference in APPEARANCE_INIT_SCRIPT when system is explicitly saved", () => {
    const stub = createMatchMediaStub(false);
    window.matchMedia = vi.fn(() => stub.mql);

    localStorage.setItem(APPEARANCE_STORAGE_KEY, "system");
    new Function(APPEARANCE_INIT_SCRIPT)();

    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_LIGHT,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "light dark",
    );

    stub.setMatches(true);
    document.documentElement.dataset.theme = "dark";
    new Function(APPEARANCE_INIT_SCRIPT)();

    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "light dark",
    );
  });

  it("preserves existing saved light or dark preferences without overwriting them", () => {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, "light");
    expect(getStoredAppearance()).toBe("light");
    expect(localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("light");

    localStorage.setItem(APPEARANCE_STORAGE_KEY, "dark");
    expect(getStoredAppearance()).toBe("dark");
    expect(localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("dark");
  });

  it("still applies theme gracefully when localStorage throws", () => {
    const stub = createMatchMediaStub(false);
    window.matchMedia = vi.fn(() => stub.mql);
    localStorage.setItem(APPEARANCE_STORAGE_KEY, "light");

    const setItemSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });

    try {
      expect(setAppearance("system")).toBe("light");
      expect(getStoredAppearance()).toBe("system");
      expect(document.documentElement.dataset.theme).toBeUndefined();

      expect(setAppearance("dark")).toBe("dark");
      expect(getStoredAppearance()).toBe("dark");
      expect(document.documentElement.dataset.theme).toBe("dark");
    } finally {
      setItemSpy.mockRestore();
    }
  });

  it("follows OS prefers-color-scheme only when system is active and syncs cross-tab storage events", () => {
    const stub = createMatchMediaStub(false);
    window.matchMedia = vi.fn(() => stub.mql);

    const { result } = renderHook(() => useAppearance());
    // Unset storage defaults to dark regardless of light OS
    expect(result.current.appearance).toBe("dark");
    expect(result.current.resolvedTheme).toBe("dark");

    // OS changes while pinned to default dark do not alter resolvedTheme or meta theme-color
    act(() => {
      stub.setMatches(true);
    });
    expect(result.current.appearance).toBe("dark");
    expect(result.current.resolvedTheme).toBe("dark");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );

    // Switching to system reacts live to OS prefers-color-scheme changes
    act(() => {
      result.current.setAppearance("system");
    });
    expect(result.current.appearance).toBe("system");
    expect(result.current.resolvedTheme).toBe("dark");
    expect(localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("system");

    act(() => {
      stub.setMatches(false);
    });
    expect(result.current.appearance).toBe("system");
    expect(result.current.resolvedTheme).toBe("light");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_LIGHT,
    );

    // Cross-tab storage event updates appearance and DOM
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

    // Clearing storage in another tab falls back to dark default
    act(() => {
      localStorage.removeItem(APPEARANCE_STORAGE_KEY);
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: APPEARANCE_STORAGE_KEY,
          newValue: null,
        }),
      );
    });
    expect(result.current.appearance).toBe("dark");
    expect(result.current.resolvedTheme).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("applies dark fallback in APPEARANCE_INIT_SCRIPT when localStorage throws SecurityError", () => {
    delete document.documentElement.dataset.theme;
    document.head
      .querySelectorAll('meta[name="theme-color"], meta[name="color-scheme"]')
      .forEach((el) => {
        el.remove();
      });

    const originalDesc = Object.getOwnPropertyDescriptor(window, "localStorage");
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("Storage access denied", "SecurityError");
      },
    });

    try {
      new Function(APPEARANCE_INIT_SCRIPT)();
    } finally {
      if (originalDesc) {
        Object.defineProperty(window, "localStorage", originalDesc);
      }
    }

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "dark",
    );
  });

  it("applies saved light mode and falls back to dark for system mode in APPEARANCE_INIT_SCRIPT when window.matchMedia throws", () => {
    window.matchMedia = vi.fn(() => {
      throw new Error("matchMedia unavailable");
    });

    localStorage.setItem(APPEARANCE_STORAGE_KEY, "light");
    document.documentElement.dataset.theme = "dark";
    document.head
      .querySelectorAll('meta[name="theme-color"], meta[name="color-scheme"]')
      .forEach((el) => {
        el.remove();
      });

    new Function(APPEARANCE_INIT_SCRIPT)();

    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_LIGHT,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "light",
    );

    localStorage.setItem(APPEARANCE_STORAGE_KEY, "system");
    document.documentElement.dataset.theme = "light";
    new Function(APPEARANCE_INIT_SCRIPT)();

    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "light dark",
    );
  });

  it("ignores sessionStorage storage events so inMemoryOverride is preserved when localStorage writes are blocked", () => {
    const stub = createMatchMediaStub(false);
    window.matchMedia = vi.fn(() => stub.mql);

    const setItemSpy = vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("QuotaExceededError", "QuotaExceededError");
    });

    try {
      const { result } = renderHook(() => useAppearance());
      act(() => {
        setAppearance("light");
      });
      expect(result.current.appearance).toBe("light");
      expect(document.documentElement.dataset.theme).toBe("light");

      act(() => {
        window.dispatchEvent(
          new StorageEvent("storage", {
            key: null,
            storageArea: window.sessionStorage,
          }),
        );
      });

      expect(result.current.appearance).toBe("light");
      expect(document.documentElement.dataset.theme).toBe("light");
    } finally {
      setItemSpy.mockRestore();
    }
  });

  it("keeps dark-only public routes (/login, /signup, and SSR dark-only /) dark in APPEARANCE_INIT_SCRIPT without altering saved Light preference", () => {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, "light");

    // Cold load on /login
    window.history.replaceState({}, "", "/login");
    document.documentElement.dataset.theme = "light";
    new Function(APPEARANCE_INIT_SCRIPT)();
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "dark",
    );
    expect(localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("light");

    // Cold load on /signup
    window.history.replaceState({}, "", "/signup");
    document.documentElement.dataset.theme = "light";
    new Function(APPEARANCE_INIT_SCRIPT)();
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "dark",
    );
    expect(localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("light");

    // Cold load on SSR signed-out Landing (/) flagged with data-dark-only="true"
    window.history.replaceState({}, "", "/");
    document.documentElement.dataset.darkOnly = "true";
    document.documentElement.dataset.theme = "light";
    new Function(APPEARANCE_INIT_SCRIPT)();
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "dark",
    );
    expect(localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("light");

    // Cold load on signed-in Learner Home (/) without data-dark-only still applies saved Light before first paint
    delete document.documentElement.dataset.darkOnly;
    document.documentElement.dataset.theme = "dark";
    new Function(APPEARANCE_INIT_SCRIPT)();
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_LIGHT,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "light",
    );
  });
});
