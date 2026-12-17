import { type QueryClient, useQuery } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  Scripts,
  useMatches,
} from "@tanstack/react-router";
import { domMax, LazyMotion, MotionConfig } from "motion/react";
import { AuthenticatedLayout } from "@/app/authenticated-layout";
import type { AppRuntime } from "@/app/runtime";
import { authSessionQueryOptions } from "@/features/auth/api/session";
import {
  APPEARANCE_INIT_SCRIPT,
  THEME_COLOR_DARK,
  useForceDarkDocument,
  useSyncAppearance,
} from "@/shared/lib/appearance";
import appCss from "@/styles/index.css?url";

export interface RouterAppContext {
  queryClient: QueryClient;
  runtime: AppRuntime;
}

const DEFAULT_DESCRIPTION =
  "Turn any topic into a structured AI learning Path with Study Guides, Tutor coaching, Quizzes, and weekly Streaks.";
const DEFAULT_OG_TITLE = "Kora — Structured AI learning Paths";

export const Route = createRootRouteWithContext<RouterAppContext>()({
  head: () => ({
    meta: [
      {
        charSet: "utf-8",
      },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      {
        name: "color-scheme",
        content: "dark",
      },
      {
        name: "theme-color",
        content: THEME_COLOR_DARK,
      },
      {
        title: "Kora",
      },
      {
        name: "description",
        content: DEFAULT_DESCRIPTION,
      },
      {
        property: "og:type",
        content: "website",
      },
      {
        property: "og:site_name",
        content: "Kora",
      },
      {
        property: "og:title",
        content: DEFAULT_OG_TITLE,
      },
      {
        property: "og:description",
        content: DEFAULT_DESCRIPTION,
      },
      {
        property: "og:image",
        content: "/og-image.png",
      },
      {
        property: "og:image:width",
        content: "1200",
      },
      {
        property: "og:image:height",
        content: "630",
      },
      {
        name: "twitter:card",
        content: "summary_large_image",
      },
      {
        name: "twitter:title",
        content: DEFAULT_OG_TITLE,
      },
      {
        name: "twitter:description",
        content: DEFAULT_DESCRIPTION,
      },
      {
        name: "twitter:image",
        content: "/og-image.png",
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss || "/src/styles/index.css",
      },
      {
        rel: "icon",
        href: "/favicon.svg",
        type: "image/svg+xml",
      },
      {
        rel: "icon",
        href: "/favicon.ico",
        sizes: "any",
      },
      {
        rel: "apple-touch-icon",
        href: "/apple-touch-icon.png",
      },
      {
        rel: "manifest",
        href: "/site.webmanifest",
      },
    ],
    scripts: [
      {
        children: APPEARANCE_INIT_SCRIPT,
      },
    ],
  }),

  component: RootDocument,
});

function RootDocument() {
  const matches = useMatches();
  const { data: sessionData } = useQuery({
    ...authSessionQueryOptions,
    enabled: false,
  });
  const shouldUseAuthenticatedLayout = matches.some((match) => {
    if (match.routeId === "/_app") {
      return true;
    }
    if (match.routeId === "/") {
      const routeAuthenticated = Boolean(
        (match.context as { isAuthenticated?: boolean } | undefined)?.isAuthenticated,
      );
      return sessionData !== undefined ? Boolean(sessionData?.user) : routeAuthenticated;
    }
    return false;
  });
  const isDarkOnlyRoute = matches.some((match) => {
    if (match.routeId === "/login" || match.routeId === "/signup") {
      return true;
    }
    if (match.routeId === "/") {
      const routeAuthenticated = Boolean(
        (match.context as { isAuthenticated?: boolean } | undefined)?.isAuthenticated,
      );
      const isAuthenticated =
        sessionData !== undefined ? Boolean(sessionData?.user) : routeAuthenticated;
      return !isAuthenticated;
    }
    return false;
  });

  useForceDarkDocument(isDarkOnlyRoute);
  useSyncAppearance();

  return (
    <html
      data-dark-only={isDarkOnlyRoute ? "true" : undefined}
      data-theme="dark"
      lang="en"
      suppressHydrationWarning
    >
      <head>
        <HeadContent />
      </head>
      <body className="bg-paper text-ink min-h-dvh font-sans antialiased">
        <MotionConfig reducedMotion="user">
          <LazyMotion features={domMax} strict>
            {shouldUseAuthenticatedLayout ? (
              <AuthenticatedLayout>
                <Outlet />
              </AuthenticatedLayout>
            ) : (
              <Outlet />
            )}
          </LazyMotion>
        </MotionConfig>
        <Scripts />
      </body>
    </html>
  );
}
