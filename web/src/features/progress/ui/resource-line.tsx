import type { ResourceView } from "@/shared/api/generated/models/resourceView";
import { formatResourceKind } from "@/shared/lib/resource-kind";
import { isSafeExternalUrl } from "@/shared/lib/url";

export interface ResourceLineProps {
  resource: ResourceView;
}

export function ResourceLine({ resource }: ResourceLineProps) {
  const safeHref = isSafeExternalUrl(resource.url) ? resource.url.trim() : null;
  const kindLabel = formatResourceKind(resource.kind);

  return (
    <li className="border-rule border-t last:border-b">
      {safeHref ? (
        <a
          className="group hover:bg-paper-2 grid min-h-[var(--hit)] grid-cols-[1fr_auto] grid-rows-[auto_auto] items-center gap-x-3 px-1 py-2 no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
          href={safeHref}
          rel="noopener noreferrer"
          target="_blank"
        >
          <span className="text-ink decoration-rule-strong min-w-0 font-medium text-pretty underline-offset-[3px] group-hover:underline">
            {resource.title}
          </span>
          <span className="text-pencil col-start-1 flex min-w-0 items-baseline gap-2 text-sm">
            {kindLabel ? <span className="shrink-0">{kindLabel}</span> : null}
            <span className="truncate">{resource.domain}</span>
          </span>
          <svg
            aria-hidden="true"
            className="text-pencil group-hover:text-ink col-start-2 row-span-2 row-start-1 size-[14px] shrink-0 transition-[color,transform] duration-[var(--t-press)] ease-out group-hover:translate-x-[1px] group-hover:-translate-y-[1px] group-active:translate-x-0 group-active:translate-y-0 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.6}
            viewBox="0 0 24 24"
          >
            <path d="M9 5h10v10M19 5 6 18" />
          </svg>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : (
        <div className="grid min-h-[var(--hit)] grid-cols-[1fr] grid-rows-[auto_auto] items-center py-2">
          <span className="text-ink min-w-0 font-medium">{resource.title}</span>
          <span className="text-pencil flex min-w-0 items-baseline gap-2 text-sm">
            {kindLabel ? <span className="shrink-0">{kindLabel}</span> : null}
            <span className="truncate">{resource.domain}</span>
          </span>
        </div>
      )}
    </li>
  );
}
