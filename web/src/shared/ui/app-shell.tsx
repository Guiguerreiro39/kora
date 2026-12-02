import { Link } from "@tanstack/react-router";
import type * as React from "react";
import { useGetApiV1Progress } from "@/shared/api/generated/endpoints";
import { formatBadgeCount } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { Wordmark } from "@/shared/ui/wordmark";

export interface AppShellProps {
  children: React.ReactNode;
  className?: string;
}

interface IconProps {
  className?: string;
}

function HomeIcon({ className }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <path d="M4 11 12 4l8 7v9h-5v-5H9v5H4z" />
    </svg>
  );
}

function RoadmapIcon({ className }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <path d="M5 5h14M5 12h14M5 19h9" />
      <circle cx="19" cy="19" r="1.2" />
    </svg>
  );
}

function BadgesIcon({ className }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <circle cx="12" cy="12" r="8" />
      <path d="M12 4a8 8 0 0 1 8 8" />
    </svg>
  );
}

type NavRoute = "/" | "/roadmap" | "/badges";

interface NavDestination {
  label: string;
  to: NavRoute;
  icon: (props: IconProps) => React.ReactNode;
  count?: string;
}

export function AppShell({ children, className }: AppShellProps) {
  const { data: progress } = useGetApiV1Progress();

  const roadmapCount = progress ? `${progress.totals.done}/${progress.totals.total}` : undefined;
  const badgesCount = progress ? formatBadgeCount(progress.badges) : undefined;
  const xpLabel = progress ? `${progress.totals.xp} XP` : undefined;

  const navItems: NavDestination[] = [
    { label: "Home", to: "/", icon: HomeIcon },
    { label: "Roadmap", to: "/roadmap", icon: RoadmapIcon, count: roadmapCount },
    { label: "Badges", to: "/badges", icon: BadgesIcon, count: badgesCount },
  ];

  return (
    <div
      className={cn("bg-paper text-ink flex min-h-screen flex-col md:flex-row", className)}
      data-slot="app-shell"
    >
      <aside className="bg-paper border-rule md:bg-paper-2 sticky top-0 z-10 flex h-[52px] items-center justify-between border-b px-4 md:h-screen md:w-[var(--sidebar)] md:shrink-0 md:flex-col md:items-stretch md:justify-start md:gap-6 md:border-r md:border-b-0 md:px-3 md:py-5">
        <Wordmark />
        {xpLabel ? (
          <span className="font-mono text-sm font-medium tracking-normal tabular-nums md:hidden">
            {xpLabel}
          </span>
        ) : null}

        <nav
          aria-label="Primary"
          className="bg-paper border-rule fixed inset-x-0 bottom-0 z-20 grid h-[var(--tabbar)] grid-cols-3 border-t pb-[env(safe-area-inset-bottom)] md:static md:z-auto md:flex md:h-auto md:flex-col md:border-t-0 md:bg-transparent md:pb-0"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                activeOptions={{ exact: item.to === "/" }}
                activeProps={{ "aria-current": "page" }}
                className="text-pencil md:text-graphite md:hover:bg-rule md:hover:text-ink aria-[current=page]:text-ink md:aria-[current=page]:text-ink flex min-h-[var(--hit)] flex-col items-center justify-center gap-[3px] text-xs font-medium no-underline md:h-[34px] md:min-h-0 md:flex-row md:justify-start md:gap-3 md:rounded-md md:px-2 md:text-sm"
                to={item.to}
              >
                {({ isActive }) => (
                  <>
                    <Icon className={cn("size-5 shrink-0 md:size-4", isActive && "text-burp")} />
                    <span>{item.label}</span>
                    {item.count ? (
                      <span className="text-pencil hidden font-mono text-xs font-medium tracking-normal tabular-nums md:ml-auto md:inline">
                        {item.count}
                      </span>
                    ) : null}
                  </>
                )}
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className="min-w-0 flex-1 pb-[calc(var(--tabbar)+var(--s-10)+env(safe-area-inset-bottom))] md:pb-12">
        <div className="mx-auto flex max-w-[calc(var(--column)+var(--ledger)+48px+64px)] gap-12 px-4 pt-5 md:px-8 md:pt-10">
          {children}
        </div>
      </div>
    </div>
  );
}
