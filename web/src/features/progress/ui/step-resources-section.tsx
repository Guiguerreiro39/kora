import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Schema } from "effect";
import * as React from "react";
import {
  clearResourcePendingRemoval,
  isResourcePendingRemoval,
  markResourcePendingRemoval,
  usePendingRemovedResourceIds,
} from "@/features/progress/model/pending-resource-removals";
import type { NotifyInput } from "@/features/progress/model/session-feedback";
import { FetchError } from "@/shared/api/fetch";
import {
  deleteApiV1StepsStepIdResourcesResourceId,
  getGetApiV1PathsPathIdQueryKey,
  getGetApiV1PathsPathIdStepsStepIdQueryKey,
  postApiV1StepsStepIdResources,
} from "@/shared/api/generated/endpoints";
import type { ResourceView } from "@/shared/api/generated/models/resourceView";
import type { StepDetailView } from "@/shared/api/generated/models/stepDetailView";
import { formatResourceKind } from "@/shared/lib/resource-kind";
import { isSafeExternalUrl, isSafeHttpsUrl } from "@/shared/lib/url";
import { parseVideoEmbed } from "@/shared/lib/video-embed";
import { Button } from "@/shared/ui/button";
import { DisclosurePanel } from "@/shared/ui/disclosure";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  useAppForm,
} from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

function isValidHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

const AddResourceSchema = Schema.Struct({
  title: Schema.String.pipe(
    Schema.filter((val) => val.trim().length > 0, { message: () => "Title is required." }),
    Schema.filter((val) => val.trim().length <= 200, {
      message: () => "Title must be 200 characters or fewer.",
    }),
  ),
  url: Schema.String.pipe(
    Schema.filter((val) => isValidHttpsUrl(val), {
      message: () => "Enter a valid https:// URL.",
    }),
  ),
});

export interface StepResourcesSectionProps {
  pathId: string;
  stepId: string;
  resources: readonly ResourceView[];
  /** Unified HUD feedback channel for optimistic removal with a 5-second Undo window. */
  onNotify?: (input: NotifyInput) => void;
  /** Render inside a collapsible Disclosure trigger showing Resource count. */
  collapsible?: boolean;
  /** Default expanded state when collapsible is enabled. */
  defaultOpen?: boolean;
}

function ExternalArrowIcon({ className }: { className?: string }) {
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
      <path d="M9 5h10v10M19 5 6 18" />
    </svg>
  );
}

function PlayIcon({ className }: { className?: string }) {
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
      <path d="M8 6l10 6-10 6V6z" />
    </svg>
  );
}

const PLAY_BADGE_CLASSES =
  "border-rule-strong bg-paper text-ink group-hover:border-accent group-hover:text-accent flex size-12 min-h-[var(--hit)] min-w-[var(--hit)] items-center justify-center rounded-md border transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none";

interface StepResourceRowProps {
  resource: ResourceView;
  isRemoving: boolean;
  onRemove: (resource: ResourceView) => void;
}

function StepResourceRow({ resource, isRemoving, onRemove }: StepResourceRowProps) {
  const [failedImageUrls, setFailedImageUrls] = React.useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [playingEmbedUrl, setPlayingEmbedUrl] = React.useState<string | null>(null);

  const markFailedImage = React.useCallback((url: string) => {
    setFailedImageUrls((prev) => {
      if (prev.has(url)) {
        return prev;
      }
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }, []);

  const safeHref = isSafeExternalUrl(resource.url) ? resource.url.trim() : null;
  const videoEmbed = React.useMemo(
    () => parseVideoEmbed(resource.url, resource.ogImageUrl),
    [resource.ogImageUrl, resource.url],
  );
  const safeOgImageUrl = isSafeHttpsUrl(resource.ogImageUrl) ? resource.ogImageUrl?.trim() : null;
  const imgError = Boolean(safeOgImageUrl && failedImageUrls.has(safeOgImageUrl));
  const isVideo = resource.kind.trim().toLowerCase() === "video";
  const showPreview = Boolean(safeHref && safeOgImageUrl && !imgError && !isVideo && !videoEmbed);
  const kindLabel = formatResourceKind(resource.kind);

  const removeButton = (
    <Button
      aria-busy={isRemoving || undefined}
      aria-label={`Remove “${resource.title}”`}
      className="text-pencil hover:text-alarm shrink-0"
      disabled={isRemoving}
      onClick={() => {
        onRemove(resource);
      }}
      type="button"
      variant="text"
    >
      Remove
    </Button>
  );

  if (videoEmbed && safeHref) {
    const isPlaying = playingEmbedUrl === videoEmbed.embedUrl;
    const activePosterUrl =
      videoEmbed.posterUrl && !failedImageUrls.has(videoEmbed.posterUrl)
        ? videoEmbed.posterUrl
        : videoEmbed.fallbackPosterUrl && !failedImageUrls.has(videoEmbed.fallbackPosterUrl)
          ? videoEmbed.fallbackPosterUrl
          : null;

    return (
      <li className="py-3">
        <div className="border-rule overflow-hidden rounded-md border">
          <div className="bg-paper-2 relative aspect-video w-full overflow-hidden">
            {isPlaying ? (
              <iframe
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full border-0"
                referrerPolicy="strict-origin-when-cross-origin"
                src={videoEmbed.embedUrl}
                title={resource.title}
              />
            ) : (
              <button
                aria-label={`Play video: ${resource.title}`}
                className="group bg-paper-2 text-ink relative flex h-full w-full cursor-pointer items-center justify-center border-0 p-0 focus-visible:outline-offset-[-2px]"
                onClick={() => {
                  setPlayingEmbedUrl(videoEmbed.embedUrl);
                }}
                type="button"
              >
                {activePosterUrl ? (
                  <>
                    <img
                      alt=""
                      className="h-full w-full object-cover"
                      loading="lazy"
                      onError={() => {
                        markFailedImage(activePosterUrl);
                      }}
                      referrerPolicy="no-referrer"
                      src={activePosterUrl}
                    />
                    <span aria-hidden="true" className={`absolute ${PLAY_BADGE_CLASSES}`}>
                      <PlayIcon className="size-5 translate-x-[1px]" />
                    </span>
                  </>
                ) : (
                  <span className="flex flex-col items-center gap-2 px-4 text-center">
                    <span aria-hidden="true" className={PLAY_BADGE_CLASSES}>
                      <PlayIcon className="size-5 translate-x-[1px]" />
                    </span>
                    <span className="text-pencil text-xs font-medium">
                      {videoEmbed.provider === "youtube" ? "YouTube video" : "Vimeo video"}
                    </span>
                  </span>
                )}
              </button>
            )}
          </div>
          <div className="border-rule bg-paper flex min-h-[var(--hit)] items-center justify-between gap-3 border-t px-3 py-2">
            <a
              className="group hover:bg-paper-2 grid min-h-[var(--hit)] min-w-0 flex-1 grid-cols-[1fr_auto] grid-rows-[auto_auto] items-center gap-x-3 rounded-md px-1 py-1 no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
              href={safeHref}
              rel="noopener noreferrer"
              target="_blank"
            >
              <span className="text-ink decoration-rule-strong min-w-0 font-medium text-pretty underline-offset-[3px] group-hover:underline">
                {resource.title}
              </span>
              <span className="text-pencil col-start-1 flex min-w-0 items-baseline gap-2 text-sm">
                <span className="shrink-0">Video</span>
                <span className="truncate">{resource.domain}</span>
              </span>
              <ExternalArrowIcon className="text-pencil group-hover:text-ink col-start-2 row-span-2 row-start-1 size-[14px] shrink-0 transition-[color,transform] duration-[var(--t-press)] ease-out group-hover:translate-x-[1px] group-hover:-translate-y-[1px] group-active:translate-x-0 group-active:translate-y-0 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            {removeButton}
          </div>
        </div>
      </li>
    );
  }

  return (
    <li className="flex min-h-[var(--hit)] items-center justify-between gap-3">
      {safeHref && showPreview && safeOgImageUrl ? (
        <a
          className="group border-rule hover:bg-paper-2 my-2 flex min-h-[var(--hit)] min-w-0 flex-1 items-center gap-3 rounded-md border p-2 no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
          href={safeHref}
          rel="noopener noreferrer"
          target="_blank"
        >
          <span className="bg-paper-2 h-14 w-24 shrink-0 overflow-hidden rounded-md">
            <img
              alt=""
              className="h-full w-full object-cover"
              loading="lazy"
              onError={() => {
                markFailedImage(safeOgImageUrl);
              }}
              referrerPolicy="no-referrer"
              src={safeOgImageUrl}
            />
          </span>
          <span className="min-w-0 flex-1">
            <span className="text-ink decoration-rule-strong block min-w-0 font-medium text-pretty underline-offset-[3px] group-hover:underline">
              {resource.title}
            </span>
            <span className="text-pencil mt-0.5 flex min-w-0 items-baseline gap-2 text-sm">
              {kindLabel ? <span className="shrink-0">{kindLabel}</span> : null}
              <span className="truncate">{resource.domain}</span>
            </span>
          </span>
          <ExternalArrowIcon className="text-pencil group-hover:text-ink size-[14px] shrink-0 transition-[color,transform] duration-[var(--t-press)] ease-out group-hover:translate-x-[1px] group-hover:-translate-y-[1px] group-active:translate-x-0 group-active:translate-y-0 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : safeHref ? (
        <a
          className="group hover:bg-paper-2 grid min-h-[var(--hit)] min-w-0 flex-1 grid-cols-[1fr_auto] grid-rows-[auto_auto] items-center gap-x-3 px-1 py-2 no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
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
          <ExternalArrowIcon className="text-pencil group-hover:text-ink col-start-2 row-span-2 row-start-1 size-[14px] shrink-0 transition-[color,transform] duration-[var(--t-press)] ease-out group-hover:translate-x-[1px] group-hover:-translate-y-[1px] group-active:translate-x-0 group-active:translate-y-0 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : (
        <div className="grid min-h-[var(--hit)] min-w-0 flex-1 grid-cols-[1fr] grid-rows-[auto_auto] items-center py-2">
          <span className="text-ink min-w-0 font-medium text-pretty">{resource.title}</span>
          <span className="text-pencil flex min-w-0 items-baseline gap-2 text-sm">
            {kindLabel ? <span className="shrink-0">{kindLabel}</span> : null}
            <span className="truncate">{resource.domain}</span>
          </span>
        </div>
      )}
      {removeButton}
    </li>
  );
}

export function StepResourcesSection({
  pathId,
  stepId,
  resources,
  onNotify,
  collapsible = false,
  defaultOpen = true,
}: StepResourcesSectionProps) {
  const headingId = React.useId();
  const queryClient = useQueryClient();
  const [showAddForm, setShowAddForm] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [removingId, setRemovingId] = React.useState<string | null>(null);
  const [isOpen, setIsOpen] = React.useState(defaultOpen);
  const userToggledRef = React.useRef(false);
  const pendingRemovedIds = usePendingRemovedResourceIds(stepId);
  const mountedRef = React.useRef(true);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  React.useEffect(() => {
    if (collapsible && !userToggledRef.current && !showAddForm) {
      setIsOpen(defaultOpen);
    }
  }, [collapsible, defaultOpen, showAddForm]);

  const stepQueryKey = React.useMemo(
    () => getGetApiV1PathsPathIdStepsStepIdQueryKey(pathId, stepId),
    [pathId, stepId],
  );

  const invalidate = React.useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: stepQueryKey,
    });
    void queryClient.invalidateQueries({
      queryKey: getGetApiV1PathsPathIdQueryKey(pathId),
    });
  }, [pathId, queryClient, stepQueryKey]);

  const removeResourceFromCache = React.useCallback(
    (resourceId: string) => {
      queryClient.setQueryData<StepDetailView>(stepQueryKey, (current) => {
        if (!current) return current;
        return {
          ...current,
          step: {
            ...current.step,
            resources: current.step.resources.filter((entry) => entry.id !== resourceId),
          },
        };
      });
    },
    [queryClient, stepQueryKey],
  );

  const restoreResourceInCache = React.useCallback(
    (resource: ResourceView) => {
      queryClient.setQueryData<StepDetailView>(stepQueryKey, (current) => {
        if (!current) return current;
        if (current.step.resources.some((entry) => entry.id === resource.id)) {
          return current;
        }
        const nextResources = [...current.step.resources, resource].sort(
          (a, b) => a.orderIndex - b.orderIndex,
        );
        return {
          ...current,
          step: {
            ...current.step,
            resources: nextResources,
          },
        };
      });
    },
    [queryClient, stepQueryKey],
  );

  const addMutation = useMutation({
    mutationFn: (payload: { title: string; url: string }) =>
      postApiV1StepsStepIdResources(stepId, {
        title: payload.title.trim(),
        url: payload.url.trim(),
      }),
    onSuccess: () => {
      setSubmitError(null);
      setShowAddForm(false);
      invalidate();
    },
    onError: (err) => {
      if (err instanceof FetchError) {
        setSubmitError(err.message);
      } else {
        setSubmitError("Could not save Resource. Try again.");
      }
    },
  });

  const removeMutation = useMutation({
    mutationFn: (resourceId: string) =>
      deleteApiV1StepsStepIdResourcesResourceId(stepId, resourceId),
    onMutate: (resourceId) => {
      setRemovingId(resourceId);
      setSubmitError(null);
    },
    onSuccess: () => {
      invalidate();
    },
    onError: (err) => {
      if (err instanceof FetchError) {
        setSubmitError(err.message);
      } else {
        setSubmitError("Could not remove Resource. Try again.");
      }
    },
    onSettled: () => {
      setRemovingId(null);
    },
  });

  const handleRemoveResource = React.useCallback(
    (resource: ResourceView) => {
      if (!onNotify) {
        removeMutation.mutate(resource.id);
        return;
      }

      if (!markResourcePendingRemoval(queryClient, stepId, resource.id)) {
        return;
      }

      setSubmitError(null);
      void queryClient.cancelQueries({ queryKey: stepQueryKey });
      removeResourceFromCache(resource.id);

      onNotify({
        message: "Resource removed",
        onUndo: () => {
          clearResourcePendingRemoval(queryClient, stepId, resource.id);
          restoreResourceInCache(resource);
        },
        onCommit: () => {
          if (!isResourcePendingRemoval(queryClient, stepId, resource.id)) {
            return;
          }
          void deleteApiV1StepsStepIdResourcesResourceId(stepId, resource.id)
            .then(() => {
              removeResourceFromCache(resource.id);
              clearResourcePendingRemoval(queryClient, stepId, resource.id);
              invalidate();
            })
            .catch((err) => {
              clearResourcePendingRemoval(queryClient, stepId, resource.id);
              restoreResourceInCache(resource);
              if (mountedRef.current) {
                if (err instanceof FetchError) {
                  setSubmitError(err.message);
                } else {
                  setSubmitError("Could not remove Resource. Try again.");
                }
              }
            });
        },
      });
    },
    [
      invalidate,
      onNotify,
      queryClient,
      removeMutation,
      removeResourceFromCache,
      restoreResourceInCache,
      stepId,
      stepQueryKey,
    ],
  );

  const visibleResources = React.useMemo(
    () => resources.filter((resource) => !pendingRemovedIds.has(resource.id)),
    [pendingRemovedIds, resources],
  );

  const form = useAppForm({
    defaultValues: {
      title: "",
      url: "",
    },
    validators: {
      onSubmit: Schema.standardSchemaV1(AddResourceSchema),
    },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      await addMutation.mutateAsync({
        title: value.title.trim(),
        url: value.url.trim(),
      });
      form.reset();
    },
  });

  const innerContent = (
    <>
      {visibleResources.length > 0 ? (
        <ul className="border-rule divide-rule mt-3 list-none divide-y border-y p-0">
          {visibleResources.map((resource) => (
            <StepResourceRow
              isRemoving={removingId === resource.id}
              key={resource.id}
              onRemove={handleRemoveResource}
              resource={resource}
            />
          ))}
        </ul>
      ) : (
        <p className="text-pencil mt-3 text-sm">No Resources for this Step.</p>
      )}

      {showAddForm ? (
        <form
          className="border-rule bg-paper-2 content-reveal mt-3 space-y-3.5 rounded-md border p-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void form.handleSubmit();
          }}
        >
          <p className="text-ink text-sm font-semibold">Add a Resource</p>

          <form.Field name="title">
            {(field) => (
              <FormField field={field}>
                <FormItem>
                  <FormLabel>Title</FormLabel>
                  <FormControl>
                    <Input
                      autoComplete="off"
                      className="bg-paper"
                      name={field.name}
                      onBlur={field.handleBlur}
                      onChange={(event) => field.handleChange(event.target.value)}
                      placeholder="OWASP Cheat Sheet…"
                      value={field.state.value}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              </FormField>
            )}
          </form.Field>

          <form.Field name="url">
            {(field) => (
              <FormField field={field}>
                <FormItem>
                  <FormLabel>URL</FormLabel>
                  <FormControl>
                    <Input
                      autoComplete="off"
                      className="bg-paper"
                      name={field.name}
                      onBlur={field.handleBlur}
                      onChange={(event) => field.handleChange(event.target.value)}
                      placeholder="https://cheatsheetseries.owasp.org/…"
                      spellCheck={false}
                      type="url"
                      value={field.state.value}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              </FormField>
            )}
          </form.Field>

          {submitError ? (
            <p className="bg-alarm-wash text-alarm rounded-md px-3 py-2 text-sm" role="alert">
              {submitError}
            </p>
          ) : null}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center sm:justify-end">
            <Button
              className="max-sm:w-full"
              onClick={() => {
                form.reset();
                setSubmitError(null);
                setShowAddForm(false);
              }}
              type="button"
              variant="line"
            >
              Cancel
            </Button>
            <Button
              busy={addMutation.isPending}
              className="max-sm:w-full"
              disabled={addMutation.isPending}
              type="submit"
              variant="go"
            >
              Add Resource
            </Button>
          </div>
        </form>
      ) : (
        <div className="mt-3 space-y-3">
          {submitError ? (
            <p className="bg-alarm-wash text-alarm rounded-md px-3 py-2 text-sm" role="alert">
              {submitError}
            </p>
          ) : null}
          <Button
            aria-expanded={false}
            onClick={() => {
              setSubmitError(null);
              setShowAddForm(true);
            }}
            type="button"
            variant="line"
          >
            <svg
              aria-hidden="true"
              className="size-3.5 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.6}
              viewBox="0 0 24 24"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            Add Resource
          </Button>
        </div>
      )}
    </>
  );

  if (collapsible) {
    const panelId = `${headingId}-panel`;
    return (
      <section aria-labelledby={headingId} className="border-rule mt-8 border-t pt-5">
        <h2 className="m-0 text-base font-semibold tracking-[-0.01em]" id={headingId}>
          <button
            aria-controls={panelId}
            aria-expanded={isOpen}
            className="text-ink hover:text-graphite flex min-h-[var(--hit)] w-full cursor-pointer items-center justify-between gap-3 border-0 bg-transparent p-0 text-left transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
            onClick={() => {
              userToggledRef.current = true;
              setIsOpen((prev) => !prev);
            }}
            type="button"
          >
            <span className="inline-flex items-baseline gap-2">
              <span>Resources</span>
              <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
                ({visibleResources.length})
              </span>
            </span>
            <svg
              aria-hidden="true"
              className={
                isOpen
                  ? "text-graphite size-4 shrink-0 rotate-180 transition-transform duration-[var(--t-press)] ease-out motion-reduce:transition-none"
                  : "text-graphite size-4 shrink-0 transition-transform duration-[var(--t-press)] ease-out motion-reduce:transition-none"
              }
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.6}
              viewBox="0 0 24 24"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </h2>
        <DisclosurePanel id={panelId} open={isOpen}>
          {innerContent}
        </DisclosurePanel>
      </section>
    );
  }

  return (
    <section aria-labelledby={headingId} className="border-rule mt-8 border-t pt-5">
      <h2 className="text-ink text-base font-semibold tracking-[-0.01em]" id={headingId}>
        Resources
      </h2>
      {innerContent}
    </section>
  );
}
