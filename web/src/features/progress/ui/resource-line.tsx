import type { ResourceView } from "@/shared/api/generated/models/resourceView";
import { isSafeExternalUrl } from "@/shared/lib/url";

export interface ResourceLineProps {
  resource: ResourceView;
}

export function ResourceLine({ resource }: ResourceLineProps) {
  const safeHref = isSafeExternalUrl(resource.url) ? resource.url.trim() : null;

  return (
    <li className="border-rule border-t last:border-b">
      {safeHref ? (
        <a
          className="group grid min-h-[var(--hit)] grid-cols-[1fr_auto] grid-rows-[auto_auto] items-center gap-x-3 py-2 no-underline"
          href={safeHref}
          rel="noopener noreferrer"
          target="_blank"
        >
          <span className="text-ink decoration-rule-strong min-w-0 font-medium underline-offset-[3px] group-hover:underline">
            {resource.title}
          </span>
          <span className="text-pencil col-start-1 text-sm">{resource.domain}</span>
          <svg
            aria-hidden="true"
            className="text-pencil col-start-2 row-span-2 row-start-1 size-[14px] shrink-0"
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
          <span className="text-pencil text-sm">{resource.domain}</span>
        </div>
      )}
    </li>
  );
}
