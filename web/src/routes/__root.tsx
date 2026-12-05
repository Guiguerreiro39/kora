import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { domAnimation, LazyMotion, MotionConfig } from "motion/react";
import type { AppRuntime } from "@/app/runtime";
import {
  APPEARANCE_INIT_SCRIPT,
  THEME_COLOR_LIGHT,
  useSyncAppearance,
} from "@/shared/lib/appearance";
import appCss from "@/styles/index.css?url";

export interface RouterAppContext {
  queryClient: QueryClient;
  runtime: AppRuntime;
}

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
        content: "light dark",
      },
      {
        name: "theme-color",
        content: THEME_COLOR_LIGHT,
      },
      {
        title: "Kora",
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss || "/src/styles/index.css",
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
  useSyncAppearance();

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="bg-paper text-ink min-h-screen font-sans antialiased">
        <MotionConfig reducedMotion="user">
          <LazyMotion features={domAnimation}>
            <Outlet />
          </LazyMotion>
        </MotionConfig>
        <Scripts />
      </body>
    </html>
  );
}
