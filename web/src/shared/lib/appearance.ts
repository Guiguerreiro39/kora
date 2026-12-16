import * as React from "react";

export type Appearance = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const APPEARANCE_STORAGE_KEY = "kora:appearance";
export const THEME_COLOR_LIGHT = "#ffffff";
export const THEME_COLOR_DARK = "#0a0a0a";

const DARK_MEDIA_QUERY = "(prefers-color-scheme: dark)";

/**
 * Synchronous inline script executed in <head> before first paint to prevent FOUC.
 * Keeps data-theme, meta[name="color-scheme"], and meta[name="theme-color"] in sync.
 */
export const APPEARANCE_INIT_SCRIPT = `(function(){try{var k="${APPEARANCE_STORAGE_KEY}",s=localStorage.getItem(k),m=s==="light"||s==="dark"||s==="system"?s:"dark",d=document,r=d.documentElement,p=window.matchMedia&&window.matchMedia("${DARK_MEDIA_QUERY}").matches,t=m==="system"?(p?"dark":"light"):m;if(m==="system"){delete r.dataset.theme;}else{r.dataset.theme=m;}var c=d.querySelector('meta[name="color-scheme"]');if(!c){c=d.createElement("meta");c.setAttribute("name","color-scheme");d.head.appendChild(c);}c.setAttribute("content",m==="system"?"light dark":m);var tc=d.querySelector('meta[name="theme-color"]');if(!tc){tc=d.createElement("meta");tc.setAttribute("name","theme-color");d.head.appendChild(tc);}tc.setAttribute("content",t==="dark"?"${THEME_COLOR_DARK}":"${THEME_COLOR_LIGHT}");}catch(_){}})();`;

const listeners = new Set<() => void>();
let inMemoryOverride: Appearance | null = null;

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

function isAppearance(value: string | null): value is Appearance {
  return value === "dark" || value === "light" || value === "system";
}

export function getStoredAppearance(): Appearance {
  if (typeof window === "undefined") {
    return "dark";
  }
  if (inMemoryOverride !== null) {
    return inMemoryOverride;
  }
  try {
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (isAppearance(raw)) {
      return raw;
    }
    return "dark";
  } catch {
    return "dark";
  }
}

export function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "light";
  }
  return window.matchMedia(DARK_MEDIA_QUERY).matches ? "dark" : "light";
}

export function resolveTheme(appearance: Appearance, prefersDark?: boolean): ResolvedTheme {
  if (appearance === "light" || appearance === "dark") {
    return appearance;
  }
  if (typeof prefersDark === "boolean") {
    return prefersDark ? "dark" : "light";
  }
  return getSystemTheme();
}

function ensureMeta(name: string): HTMLMetaElement | null {
  if (typeof document === "undefined") {
    return null;
  }
  const existing = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (existing) {
    return existing;
  }
  const meta = document.createElement("meta");
  meta.name = name;
  document.head.appendChild(meta);
  return meta;
}

export function applyAppearance(appearance: Appearance): ResolvedTheme {
  const resolved = resolveTheme(appearance);
  if (typeof document === "undefined") {
    return resolved;
  }

  const root = document.documentElement;
  if (appearance === "system") {
    delete root.dataset.theme;
  } else {
    root.dataset.theme = appearance;
  }

  const colorSchemeMeta = ensureMeta("color-scheme");
  if (colorSchemeMeta) {
    colorSchemeMeta.content = appearance === "system" ? "light dark" : appearance;
  }

  const themeColorMeta = ensureMeta("theme-color");
  if (themeColorMeta) {
    themeColorMeta.content = resolved === "dark" ? THEME_COLOR_DARK : THEME_COLOR_LIGHT;
  }

  return resolved;
}

export function setAppearance(appearance: Appearance): ResolvedTheme {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, appearance);
      inMemoryOverride = null;
    } catch {
      // Storage blocked or quota exceeded; fall back to in-memory state for this session.
      inMemoryOverride = appearance;
    }
  } else {
    inMemoryOverride = appearance;
  }
  const resolved = applyAppearance(appearance);
  notifyListeners();
  return resolved;
}

/** Reset in-memory fallback (primarily for test isolation). */
export function resetAppearanceMemoryState(): void {
  inMemoryOverride = null;
}

function subscribeAppearance(callback: () => void): () => void {
  listeners.add(callback);

  if (typeof window === "undefined") {
    return () => {
      listeners.delete(callback);
    };
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === APPEARANCE_STORAGE_KEY) {
      inMemoryOverride = null;
      applyAppearance(getStoredAppearance());
      callback();
    }
  };

  window.addEventListener("storage", handleStorage);

  const mediaQuery =
    typeof window.matchMedia === "function" ? window.matchMedia(DARK_MEDIA_QUERY) : null;
  const handleMediaChange = () => {
    const current = getStoredAppearance();
    if (current === "system") {
      applyAppearance(current);
    }
    callback();
  };

  mediaQuery?.addEventListener("change", handleMediaChange);

  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", handleStorage);
    mediaQuery?.removeEventListener("change", handleMediaChange);
  };
}

function getClientSnapshot(): string {
  const appearance = getStoredAppearance();
  const systemTheme = getSystemTheme();
  return `${appearance}:${systemTheme}`;
}

function getServerSnapshot(): string {
  return "dark:dark";
}

export interface UseAppearanceResult {
  appearance: Appearance;
  resolvedTheme: ResolvedTheme;
  systemTheme: ResolvedTheme;
  setAppearance: (next: Appearance) => void;
}

export function useAppearance(): UseAppearanceResult {
  const snapshot = React.useSyncExternalStore(
    subscribeAppearance,
    getClientSnapshot,
    getServerSnapshot,
  );
  const [rawAppearance, rawSystem] = snapshot.split(":") as [Appearance, ResolvedTheme];
  const resolvedTheme = resolveTheme(rawAppearance, rawSystem === "dark");

  const update = React.useCallback((next: Appearance) => {
    setAppearance(next);
  }, []);

  return React.useMemo(
    () => ({
      appearance: rawAppearance,
      resolvedTheme,
      systemTheme: rawSystem,
      setAppearance: update,
    }),
    [rawAppearance, resolvedTheme, rawSystem, update],
  );
}

/** Keeps DOM theme attributes and meta tags synced with stored preference and OS changes. */
export function useSyncAppearance(): void {
  const { appearance } = useAppearance();
  React.useEffect(() => {
    applyAppearance(appearance);
  }, [appearance]);
}
