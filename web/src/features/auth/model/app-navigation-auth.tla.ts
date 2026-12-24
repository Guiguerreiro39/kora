import {
  type ActivePathsStatus,
  type AppRoute,
  type AuthStatus,
  createInitialAppNavigationAuthState,
  type ErrorBannerStatus,
  type SessionCacheStatus,
  stepAppNavigationAuth,
} from "./app-navigation-auth.machine.ts";

const initial = createInitialAppNavigationAuthState();

let route: AppRoute = initial.route;
let authState: AuthStatus = initial.authState;
let sessionCache: SessionCacheStatus = initial.sessionCache;
let activePaths: ActivePathsStatus = initial.activePaths;
let errorBanner: ErrorBannerStatus = initial.errorBanner;
let darkForced: boolean = initial.darkForced;
let pathTabsVisible: boolean = initial.pathTabsVisible;

function apply(next: typeof initial): void {
  route = next.route;
  authState = next.authState;
  sessionCache = next.sessionCache;
  activePaths = next.activePaths;
  errorBanner = next.errorBanner;
  darkForced = next.darkForced;
  pathTabsVisible = next.pathTabsVisible;
}

export function openAuthPage(): void {
  if (authState === "authenticated" || route === "auth_page") return;
  apply(
    stepAppNavigationAuth(
      { route, authState, sessionCache, activePaths, errorBanner, darkForced, pathTabsVisible },
      { type: "openAuthPage" },
    ),
  );
}

export function signIn(): void {
  if (authState === "authenticated" || route !== "auth_page") return;
  apply(
    stepAppNavigationAuth(
      { route, authState, sessionCache, activePaths, errorBanner, darkForced, pathTabsVisible },
      { type: "signIn" },
    ),
  );
}

export function signInReturning(): void {
  if (authState === "authenticated" || route !== "auth_page") return;
  apply(
    stepAppNavigationAuth(
      { route, authState, sessionCache, activePaths, errorBanner, darkForced, pathTabsVisible },
      { type: "signInReturning" },
    ),
  );
}

export function signOut(): void {
  if (authState !== "authenticated") return;
  apply(
    stepAppNavigationAuth(
      { route, authState, sessionCache, activePaths, errorBanner, darkForced, pathTabsVisible },
      { type: "signOut" },
    ),
  );
}

export function visitRoot(): void {
  if (route === "root") return;
  apply(
    stepAppNavigationAuth(
      { route, authState, sessionCache, activePaths, errorBanner, darkForced, pathTabsVisible },
      { type: "visitRoot" },
    ),
  );
}

export function visitAppRoute(): void {
  if (route === "app_route") return;
  apply(
    stepAppNavigationAuth(
      { route, authState, sessionCache, activePaths, errorBanner, darkForced, pathTabsVisible },
      { type: "visitAppRoute" },
    ),
  );
}

export function createPath(): void {
  if (authState !== "authenticated" || sessionCache !== "valid" || activePaths === "has_paths") {
    return;
  }
  apply(
    stepAppNavigationAuth(
      { route, authState, sessionCache, activePaths, errorBanner, darkForced, pathTabsVisible },
      { type: "createPath" },
    ),
  );
}

export function openPath(): void {
  if (
    authState !== "authenticated" ||
    sessionCache !== "valid" ||
    activePaths !== "has_paths" ||
    route === "path_route"
  ) {
    return;
  }
  apply(
    stepAppNavigationAuth(
      { route, authState, sessionCache, activePaths, errorBanner, darkForced, pathTabsVisible },
      { type: "openPath" },
    ),
  );
}

export function openStep(): void {
  if (
    authState !== "authenticated" ||
    sessionCache !== "valid" ||
    route !== "path_route" ||
    activePaths !== "has_paths"
  ) {
    return;
  }
  apply(
    stepAppNavigationAuth(
      { route, authState, sessionCache, activePaths, errorBanner, darkForced, pathTabsVisible },
      { type: "openStep" },
    ),
  );
}

export function archiveLastPath(): void {
  if (
    authState !== "authenticated" ||
    sessionCache !== "valid" ||
    route !== "path_route" ||
    activePaths !== "has_paths"
  ) {
    return;
  }
  apply(
    stepAppNavigationAuth(
      { route, authState, sessionCache, activePaths, errorBanner, darkForced, pathTabsVisible },
      { type: "archiveLastPath" },
    ),
  );
}

export function receive401(): void {
  if (authState !== "authenticated" || sessionCache === "cleared_401") return;
  apply(
    stepAppNavigationAuth(
      { route, authState, sessionCache, activePaths, errorBanner, darkForced, pathTabsVisible },
      { type: "receive401" },
    ),
  );
}

export function receive403(): void {
  if (
    authState !== "authenticated" ||
    sessionCache !== "valid" ||
    (route !== "path_route" && route !== "step_route") ||
    errorBanner === "forbidden_403"
  ) {
    return;
  }
  apply(
    stepAppNavigationAuth(
      { route, authState, sessionCache, activePaths, errorBanner, darkForced, pathTabsVisible },
      { type: "receive403" },
    ),
  );
}

export function dismissError(): void {
  if (errorBanner !== "forbidden_403") return;
  apply(
    stepAppNavigationAuth(
      { route, authState, sessionCache, activePaths, errorBanner, darkForced, pathTabsVisible },
      { type: "dismissError" },
    ),
  );
}

export function ProtectedRoutesRequireAuth(): boolean {
  if (route === "app_route" || route === "path_route" || route === "step_route") {
    return authState === "authenticated";
  }
  return true;
}

export function AuthPageNeverWhileAuthenticated(): boolean {
  if (route === "auth_page") {
    return authState === "unauthenticated";
  }
  return true;
}

export function ForbiddenPreservesSession(): boolean {
  if (errorBanner === "forbidden_403") {
    return authState === "authenticated" && sessionCache === "valid";
  }
  return true;
}

export function DarkModeMatchesPublicSurface(): boolean {
  const isPublic = route === "auth_page" || (route === "root" && authState === "unauthenticated");
  return darkForced === isPublic;
}

export function StepRouteHidesPathTabs(): boolean {
  if (route === "step_route") {
    return !pathTabsVisible;
  }
  if (route === "path_route") {
    return pathTabsVisible;
  }
  return !pathTabsVisible;
}
