import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import type { AppRuntime } from "@/app/runtime";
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
        title: "Security Path",
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss || "/src/styles/index.css",
      },
    ],
  }),

  component: RootDocument,
});

function RootDocument() {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body className="bg-paper text-ink min-h-screen font-sans antialiased">
        <Outlet />
        <Scripts />
      </body>
    </html>
  );
}
