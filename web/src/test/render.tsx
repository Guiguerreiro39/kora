import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, type RenderOptions, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type React from "react";
import { type AppRuntime, createAppRuntime } from "@/app/runtime";
import type { RouterAppContext } from "@/routes/__root";
import { routeTree } from "@/routeTree.gen";
import type { ObservabilityService } from "@/shared/observability";
import { mockAuthSession, type TestAuthUser } from "./msw-server";
import { createSpyObservability } from "./spy-observability";

export function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: Number.POSITIVE_INFINITY,
        staleTime: 0,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export interface RenderAppOptions extends Omit<RenderOptions, "wrapper"> {
  initialEntries?: string[];
  user?: TestAuthUser | null;
  queryClient?: QueryClient;
  runtime?: AppRuntime;
  observability?: ObservabilityService;
}

let documentRootEventsBound = false;

export async function renderAppRoutes(options: RenderAppOptions = {}) {
  const observability = options.observability ?? createSpyObservability();
  const {
    initialEntries = ["/"],
    user = null,
    queryClient = createTestQueryClient(),
    runtime = createAppRuntime(undefined, { observability }),
    ...renderOptions
  } = options;

  mockAuthSession(user);

  const history = createMemoryHistory({ initialEntries });
  const router = createRouter({
    routeTree,
    history,
    context: { queryClient, runtime },
    defaultPendingMinMs: 0,
    defaultPreloadStaleTime: 0,
  });

  observability.initRouter?.(router);

  await router.load();

  if (!renderOptions.container) {
    cleanup();
    // React 19's listenToAllSupportedEvents(div) marks ownerDocument[_reactListening*] = true
    // after binding only `selectionchange`. Clear that marker once before the first document-root
    // render so React attaches full delegated events to `document` (matching TanStack Start).
    if (!documentRootEventsBound) {
      for (const key of Object.keys(document)) {
        if (key.startsWith("_reactListening")) {
          delete (document as unknown as Record<string, unknown>)[key];
        }
      }
      documentRootEventsBound = true;
    }
  }

  const userActor = userEvent.setup({ delay: null });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
    {
      container: document as unknown as HTMLElement,
      baseElement: document.documentElement,
      ...renderOptions,
    },
  );

  return {
    ...view,
    user: userActor,
    router,
    queryClient,
    runtime,
    observability,
  };
}

export async function renderWithProviders(ui: React.ReactElement, options: RenderAppOptions = {}) {
  const observability = options.observability ?? createSpyObservability();
  const {
    initialEntries = ["/"],
    user = null,
    queryClient = createTestQueryClient(),
    runtime = createAppRuntime(undefined, { observability }),
    ...renderOptions
  } = options;

  mockAuthSession(user);

  const rootRoute = createRootRouteWithContext<RouterAppContext>()({
    component: () => ui,
  });
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "$",
    component: () => ui,
  });
  const testRouteTree = rootRoute.addChildren([indexRoute]);

  const history = createMemoryHistory({ initialEntries });
  const router = createRouter({
    routeTree: testRouteTree,
    history,
    context: { queryClient, runtime },
    defaultPendingMinMs: 0,
  });

  observability.initRouter?.(router);

  await router.load();

  const userActor = userEvent.setup({ delay: null });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
    renderOptions,
  );

  return {
    ...view,
    user: userActor,
    router,
    queryClient,
    runtime,
    observability,
  };
}
