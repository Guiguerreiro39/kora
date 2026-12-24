export type AppRoute = "root" | "auth_page" | "app_route" | "path_route" | "step_route";
export type AuthStatus = "unauthenticated" | "authenticated";
export type SessionCacheStatus = "empty" | "valid" | "cleared_401";
export type ActivePathsStatus = "none" | "has_paths";
export type ErrorBannerStatus = "none" | "unauthorized_401" | "forbidden_403";

export interface AppNavigationAuthState {
  readonly route: AppRoute;
  readonly authState: AuthStatus;
  readonly sessionCache: SessionCacheStatus;
  readonly activePaths: ActivePathsStatus;
  readonly errorBanner: ErrorBannerStatus;
  readonly darkForced: boolean;
  readonly pathTabsVisible: boolean;
}

export type AppNavigationAuthEvent =
  | { readonly type: "openAuthPage" }
  | { readonly type: "signIn" }
  | { readonly type: "signInReturning" }
  | { readonly type: "signOut" }
  | { readonly type: "visitRoot" }
  | { readonly type: "visitAppRoute" }
  | { readonly type: "createPath" }
  | { readonly type: "openPath" }
  | { readonly type: "openStep" }
  | { readonly type: "archiveLastPath" }
  | { readonly type: "receive401" }
  | { readonly type: "receive403" }
  | { readonly type: "dismissError" };

export function createInitialAppNavigationAuthState(): AppNavigationAuthState {
  return {
    route: "root",
    authState: "unauthenticated",
    sessionCache: "empty",
    activePaths: "none",
    errorBanner: "none",
    darkForced: true,
    pathTabsVisible: false,
  };
}

export function stepAppNavigationAuth(
  state: AppNavigationAuthState,
  event: AppNavigationAuthEvent,
): AppNavigationAuthState {
  switch (event.type) {
    case "openAuthPage": {
      if (state.authState === "authenticated") return state;
      if (state.route === "auth_page") return state;
      return {
        ...state,
        route: "auth_page",
        errorBanner: "none",
        darkForced: true,
        pathTabsVisible: false,
      };
    }

    case "signIn": {
      if (state.authState === "authenticated") return state;
      if (state.route !== "auth_page") return state;
      return {
        ...state,
        route: "root",
        authState: "authenticated",
        sessionCache: "valid",
        activePaths: "none",
        errorBanner: "none",
        darkForced: false,
        pathTabsVisible: false,
      };
    }

    case "signInReturning": {
      if (state.authState === "authenticated") return state;
      if (state.route !== "auth_page") return state;
      return {
        ...state,
        route: "root",
        authState: "authenticated",
        sessionCache: "valid",
        activePaths: "has_paths",
        errorBanner: "none",
        darkForced: false,
        pathTabsVisible: false,
      };
    }

    case "signOut": {
      if (state.authState !== "authenticated") return state;
      return {
        ...state,
        route: "auth_page",
        authState: "unauthenticated",
        sessionCache: "empty",
        activePaths: "none",
        errorBanner: "none",
        darkForced: true,
        pathTabsVisible: false,
      };
    }

    case "visitRoot": {
      if (state.route === "root") return state;
      if (state.authState === "authenticated" && state.sessionCache === "cleared_401") {
        return {
          ...state,
          route: "root",
          authState: "unauthenticated",
          errorBanner: "none",
          darkForced: true,
          pathTabsVisible: false,
        };
      }
      return {
        ...state,
        route: "root",
        errorBanner: "none",
        darkForced: state.authState === "unauthenticated",
        pathTabsVisible: false,
      };
    }

    case "visitAppRoute": {
      if (state.route === "app_route") return state;
      if (state.authState === "unauthenticated" || state.sessionCache === "cleared_401") {
        return {
          ...state,
          route: "auth_page",
          authState: "unauthenticated",
          errorBanner: "none",
          darkForced: true,
          pathTabsVisible: false,
        };
      }
      return {
        ...state,
        route: "app_route",
        errorBanner: "none",
        darkForced: false,
        pathTabsVisible: false,
      };
    }

    case "createPath": {
      if (state.authState !== "authenticated" || state.sessionCache !== "valid") return state;
      if (state.activePaths === "has_paths") return state;
      return {
        ...state,
        route: "path_route",
        activePaths: "has_paths",
        errorBanner: "none",
        darkForced: false,
        pathTabsVisible: true,
      };
    }

    case "openPath": {
      if (state.authState !== "authenticated" || state.sessionCache !== "valid") return state;
      if (state.activePaths !== "has_paths" || state.route === "path_route") return state;
      return {
        ...state,
        route: "path_route",
        errorBanner: "none",
        darkForced: false,
        pathTabsVisible: true,
      };
    }

    case "openStep": {
      if (state.authState !== "authenticated" || state.sessionCache !== "valid") return state;
      if (state.route !== "path_route" || state.activePaths !== "has_paths") return state;
      return {
        ...state,
        route: "step_route",
        errorBanner: "none",
        darkForced: false,
        pathTabsVisible: false,
      };
    }

    case "archiveLastPath": {
      if (state.authState !== "authenticated" || state.sessionCache !== "valid") return state;
      if (state.route !== "path_route" || state.activePaths !== "has_paths") return state;
      return {
        ...state,
        route: "root",
        activePaths: "none",
        errorBanner: "none",
        darkForced: false,
        pathTabsVisible: false,
      };
    }

    case "receive401": {
      if (state.authState !== "authenticated" || state.sessionCache === "cleared_401") {
        return state;
      }
      if (state.route === "root") {
        return {
          ...state,
          authState: "unauthenticated",
          sessionCache: "cleared_401",
          errorBanner: "none",
          darkForced: true,
          pathTabsVisible: false,
        };
      }
      return {
        ...state,
        sessionCache: "cleared_401",
        errorBanner: "unauthorized_401",
      };
    }

    case "receive403": {
      if (state.authState !== "authenticated" || state.sessionCache !== "valid") return state;
      if (state.route !== "path_route" && state.route !== "step_route") return state;
      if (state.errorBanner === "forbidden_403") return state;
      return {
        ...state,
        errorBanner: "forbidden_403",
      };
    }

    case "dismissError": {
      if (state.errorBanner !== "forbidden_403") return state;
      return {
        ...state,
        errorBanner: "none",
      };
    }
  }
}

export function shouldUseAuthenticatedLayoutForRoute(
  routeId: string,
  isAuthenticated: boolean,
): boolean {
  if (routeId === "/_app") {
    return true;
  }
  if (routeId === "/") {
    return isAuthenticated;
  }
  return false;
}

export function shouldForceDarkForRoute(routeId: string, isAuthenticated: boolean): boolean {
  if (routeId === "/login" || routeId === "/signup") {
    return true;
  }
  if (routeId === "/") {
    return !isAuthenticated;
  }
  return false;
}

export function shouldShowPathTabsForRoute(isStepRoute: boolean): boolean {
  return !isStepRoute;
}
