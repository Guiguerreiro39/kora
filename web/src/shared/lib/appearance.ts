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
export const APPEARANCE_INIT_SCRIPT = `(function(){var k="${APPEARANCE_STORAGE_KEY}",d=document,r=d.documentElement,m="dark",f=false;try{f=r.dataset.darkOnly==="true"||(typeof location!=="undefined"&&/^\\/(?:login|signup)(?:\\/|$)/.test(location.pathname));}catch(_){}if(!f){try{var s=window.localStorage.getItem(k);if(s==="light"||s==="dark"||s==="system"){m=s;}}catch(_){m="dark";}}var t=m;if(m==="system"){var p=true;try{p=!window.matchMedia||window.matchMedia("${DARK_MEDIA_QUERY}").matches;}catch(_){p=true;}t=p?"dark":"light";}try{if(m==="system"){delete r.dataset.theme;}else{r.dataset.theme=m;}var c=d.querySelector('meta[name="color-scheme"]');if(!c){c=d.createElement("meta");c.setAttribute("name","color-scheme");d.head.appendChild(c);}c.setAttribute("content",m==="system"?"light dark":m);var tc=d.querySelector('meta[name="theme-color"]');if(!tc){tc=d.createElement("meta");tc.setAttribute("name","theme-color");d.head.appendChild(tc);}tc.setAttribute("content",t==="dark"?"${THEME_COLOR_DARK}":"${THEME_COLOR_LIGHT}");}catch(_){}})();`;

const listeners = new Set<() => void>();
let inMemoryOverride: Appearance | null = null;
let forceDarkDocumentCount = 0;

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
  try {
    return window.matchMedia(DARK_MEDIA_QUERY).matches ? "dark" : "light";
  } catch {
    return "dark";
  }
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
  const effectiveAppearance: Appearance = forceDarkDocumentCount > 0 ? "dark" : appearance;
  const resolved = resolveTheme(effectiveAppearance);
  if (typeof document === "undefined") {
    return resolved;
  }

  const root = document.documentElement;
  if (effectiveAppearance === "system") {
    delete root.dataset.theme;
  } else {
    root.dataset.theme = effectiveAppearance;
  }

  const colorSchemeMeta = ensureMeta("color-scheme");
  if (colorSchemeMeta) {
    colorSchemeMeta.content = effectiveAppearance === "system" ? "light dark" : effectiveAppearance;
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
  forceDarkDocumentCount = 0;
}

function subscribeAppearance(callback: () => void): () => void {
  listeners.add(callback);

  if (typeof window === "undefined") {
    return () => {
      listeners.delete(callback);
    };
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.storageArea != null) {
      let local: Storage;
      try {
        local = window.localStorage;
      } catch {
        return;
      }
      if (event.storageArea !== local) {
        return;
      }
    }
    if (event.key === null || event.key === APPEARANCE_STORAGE_KEY) {
      inMemoryOverride = null;
      applyAppearance(getStoredAppearance());
      callback();
    }
  };

  window.addEventListener("storage", handleStorage);

  let mediaQuery: MediaQueryList | null = null;
  try {
    mediaQuery =
      typeof window.matchMedia === "function" ? window.matchMedia(DARK_MEDIA_QUERY) : null;
  } catch {
    mediaQuery = null;
  }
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

/**
 * Pins root <html> theme and browser chrome <meta> tags to dark while a dark-only
 * public surface (Landing or Auth) is mounted, without mutating saved Appearance.
 * Restores the Learner's active Appearance immediately when unmounted.
 */
export function useForceDarkDocument(active = true): void {
  React.useEffect(() => {
    if (!active) {
      return;
    }
    forceDarkDocumentCount += 1;
    applyAppearance(getStoredAppearance());
    return () => {
      forceDarkDocumentCount = Math.max(0, forceDarkDocumentCount - 1);
      applyAppearance(getStoredAppearance());
    };
  }, [active]);
}

/** Keeps DOM theme attributes and meta tags synced with stored preference and OS changes. */
export function useSyncAppearance(): void {
  const { appearance } = useAppearance();
  React.useEffect(() => {
    applyAppearance(appearance);
  }, [appearance]);
}
