export const title = "App Navigation, Auth & Theme";

export const stateDescriptions = {
  "Landing (Public)": "Unauthenticated visitor views the dark-only public landing page at root.",
  "Auth Page": "Visitor is on /login or /signup in dark-only mode before signing in.",
  "Learner Home": "Authenticated learner views the permanent home dashboard at root.",
  "App Route":
    "Authenticated learner is on an app route such as /new or /settings without path tabs.",
  "Path Workspace": "Authenticated learner is viewing a path workspace with path tabs visible.",
  "Step Workspace":
    "Authenticated learner is inside a focused step workspace with path tabs hidden.",
  "401 Banner (Stale App)":
    "An API call returned 401 on a protected route, clearing session cache until next navigation.",
  "403 Refusal (In Place)":
    "An API call returned 403 and displays an in-place refusal without clearing the session.",
};

export const actionDescriptions = {
  openAuthPage: "Navigates an unauthenticated visitor from landing to /login or /signup.",
  signIn:
    "Authenticates a learner with no active paths, populates the session cache, and opens Learner Home.",
  signInReturning:
    "Authenticates a returning learner who already has active paths, populates the session cache, and opens Learner Home.",
  signOut: "Clears session cache and active paths, returning the user to /login.",
  visitRoot: "Navigates to root; if a protected 401 cleared session cache, flips to dark Landing.",
  visitAppRoute:
    "Navigates to /new or /settings, redirecting to /login if unauthenticated or expired.",
  createPath: "Creates the learner's first active path and enters the path workspace.",
  openPath: "Opens an existing active path workspace with path tabs enabled.",
  openStep: "Opens a focused step workspace inside the current path, hiding path tabs.",
  archiveLastPath: "Archives the final active path and falls back cleanly to Learner Home.",
  receive401:
    "Simulates HTTP 401: root flips immediately to Landing; protected routes show an error banner.",
  receive403: "Simulates HTTP 403: shows an in-place refusal while preserving the valid session.",
  dismissError: "Clears the in-place 403 refusal banner and resumes the current workspace.",
};

export const invariantDescriptions = {
  ProtectedRoutesRequireAuth:
    "Protected app, path, and step routes are never rendered while unauthenticated.",
  AuthPageNeverWhileAuthenticated:
    "An authenticated learner never remains on the /login or /signup route.",
  ForbiddenPreservesSession:
    "A 403 refusal banner never clears authentication state or invalidates the session cache.",
  DarkModeMatchesPublicSurface:
    "Forced dark mode is active strictly on auth pages and the unauthenticated landing page.",
  StepRouteHidesPathTabs:
    "Path tabs are visible strictly on path routes and hidden on step workspaces and elsewhere.",
  Deadlock:
    "The navigation and auth lifecycle never gets stuck without a valid next user or system action.",
};

export const colors = {
  Public: "blue",
  Workspace: "teal",
  Path: "orange",
  Error: "pink",
};

export const state = (v) => {
  if (v.errorBanner === "unauthorized_401") {
    return "401 Banner (Stale App)";
  }
  if (v.errorBanner === "forbidden_403") {
    return "403 Refusal (In Place)";
  }
  if (v.route === "auth_page") {
    return "Auth Page";
  }
  if (v.route === "root") {
    return v.authState === "authenticated" ? "Learner Home" : "Landing (Public)";
  }
  if (v.route === "app_route") {
    return "App Route";
  }
  if (v.route === "path_route") {
    return "Path Workspace";
  }
  return "Step Workspace";
};

export const group = (v) => {
  if (v.errorBanner !== "none") {
    return "Error";
  }
  if (v.authState === "unauthenticated") {
    return "Public";
  }
  if (v.route === "path_route" || v.route === "step_route") {
    return "Path";
  }
  return "Workspace";
};

export const step = (action) => {
  switch (action) {
    case "openAuthPage":
      return "open login";
    case "signIn":
      return "sign in ok";
    case "signInReturning":
      return "sign in (returning)";
    case "signOut":
      return "sign out";
    case "visitRoot":
      return "go to root";
    case "visitAppRoute":
      return "go to app route";
    case "createPath":
      return "create first path";
    case "openPath":
      return "open path";
    case "openStep":
      return "open step";
    case "archiveLastPath":
      return "archive last path";
    case "receive401":
      return "HTTP 401";
    case "receive403":
      return "HTTP 403";
    case "dismissError":
      return "dismiss 403";
    default:
      return action;
  }
};

export const actors = [
  { id: "Learner", label: "Learner", tone: "neutral" },
  { id: "Router Guard", label: "Router Guard", tone: "accent" },
  { id: "Session Cache", label: "Session Cache", tone: "muted" },
  { id: "API", label: "API", tone: "accent" },
];

export const message = (action, from, _to, signature) => {
  switch (action) {
    case "Init":
      return { from: "Router Guard", to: "Session Cache", label: "cold start on /" };
    case "openAuthPage":
      return { from: "Learner", to: "Router Guard", label: "navigate /login" };
    case "signIn":
      return { from: "API", to: "Session Cache", label: "session valid -> /" };
    case "signInReturning":
      return { from: "API", to: "Session Cache", label: "session + existing paths -> /" };
    case "signOut":
      return { from: "Learner", to: "Session Cache", label: "clear session -> /login" };
    case "visitRoot":
      return { from: "Learner", to: "Router Guard", label: "navigate /" };
    case "visitAppRoute":
      return { from: "Learner", to: "Router Guard", label: "navigate /_app" };
    case "createPath":
      return { from: "Learner", to: "Router Guard", label: "create path" };
    case "openPath":
      return { from: "Learner", to: "Router Guard", label: "open path" };
    case "openStep":
      return { from: "Learner", to: "Router Guard", label: "open step (hide tabs)" };
    case "archiveLastPath":
      return { from: "Learner", to: "Router Guard", label: "archive last -> /" };
    case "receive401":
      return {
        from: "API",
        to: "Session Cache",
        label: from.route === "root" ? "401 -> Landing" : "401 -> stale banner",
      };
    case "receive403":
      return { from: "API", to: "Router Guard", label: "403 in-place refusal" };
    case "dismissError":
      return { from: "Learner", to: "Router Guard", label: "dismiss refusal" };
    default:
      return { from: "Router Guard", to: "Router Guard", label: String(signature ?? action) };
  }
};

export const narrate = (action, from, to) => {
  switch (action) {
    case "Init":
      return "An unauthenticated visitor opens the dark-only public Landing page.";
    case "openAuthPage":
      return "The visitor navigates to the dark-only login or signup page.";
    case "signIn":
      return "Sign-in populates the session cache and opens Learner Home in user theme mode.";
    case "signInReturning":
      return "Returning learner signed in with existing active paths and opened Learner Home.";
    case "signOut":
      return "Sign-out clears the session cache and sends the user back to /login.";
    case "visitRoot":
      return to.authState === "unauthenticated" && from.sessionCache === "cleared_401"
        ? "Because the session expired via 401, navigating to root flips to dark-only Landing."
        : "The user navigates back to root.";
    case "visitAppRoute":
      return to.route === "auth_page"
        ? "Router guard blocked the protected route and redirected to /login."
        : "The authenticated learner entered an app route without path tabs.";
    case "createPath":
      return "The learner created their first path and entered the Path Workspace with tabs visible.";
    case "openPath":
      return "The learner opened the active Path Workspace.";
    case "openStep":
      return "The learner entered a Step Workspace and PathTabs automatically hid.";
    case "archiveLastPath":
      return "Archiving the final path redirected safely back to Learner Home.";
    case "receive401":
      return from.route === "root"
        ? "A 401 on root cleared the session cache and flipped immediately to dark-only Landing."
        : "A 401 on a protected route cleared the session cache and kept an error banner until the next navigation.";
    case "receive403":
      return "A 403 rendered an in-place refusal while leaving the learner session intact.";
    case "dismissError":
      return "The learner dismissed the 403 refusal banner.";
    default:
      return `${action} ran.`;
  }
};

export const explainDisabled = (action, v) => {
  if (action === "openStep" && v.route !== "path_route") {
    return "You can only enter a step from inside an open path workspace.";
  }
  if ((action === "signIn" || action === "signInReturning") && v.route !== "auth_page") {
    return "Sign-in is only submitted from the /login or /signup page.";
  }
  if (action === "openPath") {
    if (v.authState !== "authenticated" || v.sessionCache !== "valid") {
      return "Opening an existing path requires a valid authenticated session.";
    }
    if (v.activePaths !== "has_paths") {
      return "No active paths exist yet; create a path or sign in as a returning learner first.";
    }
    if (v.route === "path_route") {
      return "Already inside an active path workspace.";
    }
  }
  if (action === "receive403" && v.sessionCache !== "valid") {
    return "A 403 refusal requires a valid authenticated session.";
  }
  return undefined;
};

export const scenarios = [
  {
    name: "Sign in, create path, enter step, sign out",
    description: "Happy-path navigation verifying tabs appear on path routes and hide on steps.",
    steps: ["openAuthPage", "signIn", "createPath", "openStep", "signOut"],
    expect: (v) =>
      v.route === "auth_page" && v.authState === "unauthenticated" && v.darkForced === true,
  },
  {
    name: "401 on protected route redirects to /login on next app navigation",
    description:
      "401 clears cache in place on a path route and redirects to /login on visitAppRoute.",
    steps: ["openAuthPage", "signIn", "createPath", "receive401", "visitAppRoute"],
    expect: (v) =>
      v.route === "auth_page" &&
      v.authState === "unauthenticated" &&
      v.sessionCache === "cleared_401",
  },
  {
    name: "403 refusal preserves valid session",
    description: "Forbidden error stays in place without logging out the learner.",
    steps: ["openAuthPage", "signIn", "createPath", "receive403", "dismissError"],
    expect: (v) =>
      v.route === "path_route" && v.sessionCache === "valid" && v.errorBanner === "none",
  },
  {
    name: "401 on root flips immediately to dark Landing",
    description: "When 401 occurs on Learner Home (/), it unmounts into public dark Landing.",
    steps: ["openAuthPage", "signIn", "receive401"],
    expect: (v) =>
      v.route === "root" &&
      v.authState === "unauthenticated" &&
      v.sessionCache === "cleared_401" &&
      v.darkForced === true,
  },
  {
    name: "Returning learner signs in and opens existing path",
    description:
      "A learner who already has active paths can open an existing path straight from Learner Home without creating a new one.",
    steps: ["openAuthPage", "signInReturning", "openPath", "openStep"],
    expect: (v) =>
      v.route === "step_route" &&
      v.authState === "authenticated" &&
      v.activePaths === "has_paths" &&
      v.pathTabsVisible === false,
  },
];

export const preview = (v) => ({
  summary: state(v),
  badges: [
    { label: v.authState, tone: v.authState === "authenticated" ? "accent" : "muted" },
    {
      label: v.darkForced ? "Dark forced" : "User theme",
      tone: v.darkForced ? "neutral" : "muted",
    },
  ],
  cards: [
    {
      title: "Route & Chrome",
      subtitle: String(v.route),
      tone: v.errorBanner === "none" ? "neutral" : "alarm",
      fields: [
        { label: "route", value: String(v.route) },
        { label: "pathTabsVisible", value: v.pathTabsVisible ? "true" : "false" },
        { label: "errorBanner", value: String(v.errorBanner) },
      ],
      actions: [
        { label: "visitRoot", action: "visitRoot", tone: "neutral" },
        { label: "openPath", action: "openPath", tone: "accent" },
        { label: "openStep", action: "openStep", tone: "accent" },
      ],
    },
    {
      title: "Session Guard",
      subtitle: String(v.sessionCache),
      tone: v.sessionCache === "valid" ? "accent" : "muted",
      fields: [
        { label: "authState", value: String(v.authState) },
        { label: "sessionCache", value: String(v.sessionCache) },
        { label: "activePaths", value: String(v.activePaths) },
      ],
      actions: [
        { label: "signIn", action: "signIn", tone: "accent" },
        { label: "signInReturning", action: "signInReturning", tone: "accent" },
        { label: "receive401", action: "receive401", tone: "alarm" },
        { label: "receive403", action: "receive403", tone: "alarm" },
      ],
    },
  ],
});
