import { useCallback, useEffect, useRef, useState } from "react";
import type {
  BucketStatesResponse,
  FlowModelSnapshot,
  InvariantBucketStatus,
  QuotientEdge,
  QuotientNode,
} from "../../shared/snapshot.ts";
import type { FlowStudioApiClient } from "../lib/api-client.ts";
import { formatStateValue } from "../lib/format-value.ts";

export type SelectedInspection =
  { kind: "node"; node: QuotientNode } | { kind: "edge"; edge: QuotientEdge };

export interface BucketInspectorDrawerProps {
  snapshot: FlowModelSnapshot;
  selection: SelectedInspection;
  apiClient: FlowStudioApiClient;
  onClose: () => void;
  onInspectInvariant?: (invariantName: string) => void;
  onWalkShortestPath?: (bucketId: string) => void;
  onPlayFromState?: (stateId: string) => void;
}

const PAGE_SIZE = 20;

const STATUS_BADGE: Record<InvariantBucketStatus, { label: string; className: string }> = {
  holds: {
    label: "holds",
    className: "border-rule text-graphite bg-paper-2",
  },
  mayBreak: {
    label: "mayBreak",
    className: "border-accent-border text-accent bg-accent-wash",
  },
  breaks: {
    label: "breaks",
    className: "border-alarm text-alarm bg-alarm-wash",
  },
};

export function BucketInspectorDrawer({
  snapshot,
  selection,
  apiClient,
  onClose,
  onInspectInvariant,
  onWalkShortestPath,
  onPlayFromState,
}: BucketInspectorDrawerProps) {
  const [offset, setOffset] = useState(0);
  const [pageData, setPageData] = useState<BucketStatesResponse | null>(null);
  const [loadingStates, setLoadingStates] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const selectedNodeId = selection.kind === "node" ? selection.node.id : null;
  const requestSeqRef = useRef(0);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape") {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const loadConcreteStatesPage = useCallback(
    (modelId: string, bucketId: string, nextOffset: number) => {
      if (!apiClient.fetchBucketStates) {
        setPageData(null);
        setLoadingStates(false);
        setLoadError(null);
        return;
      }

      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      setLoadingStates(true);
      setLoadError(null);

      apiClient
        .fetchBucketStates(modelId, bucketId, {
          offset: nextOffset,
          limit: PAGE_SIZE,
        })
        .then((res) => {
          if (requestSeqRef.current === seq) {
            setPageData(res);
            setLoadingStates(false);
          }
        })
        .catch((err: unknown) => {
          if (requestSeqRef.current === seq) {
            setLoadError(err instanceof Error ? err.message : String(err));
            setLoadingStates(false);
          }
        });
    },
    [apiClient],
  );

  useEffect(() => {
    if (selectedNodeId === null) {
      return undefined;
    }
    setOffset(0);
    setPageData(null);
    loadConcreteStatesPage(snapshot.modelId, selectedNodeId, 0);
    return () => {
      requestSeqRef.current += 1;
    };
  }, [snapshot.modelId, selectedNodeId, loadConcreteStatesPage]);

  const brokenInvariantSet = new Set(
    snapshot.invariants
      .filter((inv) => inv.outcome === "broken" && inv.counterexample)
      .map((inv) => inv.name),
  );
  const invariantDescriptionByName = new Map(
    snapshot.invariants.map((inv) => [inv.name, inv.description]),
  );

  if (selection.kind === "edge") {
    const { edge } = selection;
    const sourceNode = snapshot.quotientNodes.find((n) => n.id === edge.source);
    const targetNode = snapshot.quotientNodes.find((n) => n.id === edge.target);

    return (
      <aside
        aria-label="Bucket and action inspector"
        data-slot="bucket-inspector-drawer"
        data-inspect-kind="edge"
        className="border-rule bg-paper flex h-full w-[340px] shrink-0 flex-col overflow-hidden border-l"
      >
        <div className="border-rule bg-paper-2 flex items-start justify-between gap-2 border-b px-4 py-3">
          <div className="min-w-0">
            <div className="text-pencil text-xs">Transition edge</div>
            <h2 className="text-ink mt-0.5 break-words text-sm font-semibold tracking-[-0.01em]">
              {edge.label}
            </h2>
            {edge.description ? (
              <p
                data-slot="inspector-edge-description"
                className="text-graphite mt-1.5 text-xs leading-relaxed"
              >
                {edge.description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="border-rule text-graphite hover:border-rule-strong hover:text-ink flex size-7 shrink-0 items-center justify-center rounded-md border transition-[border-color,color] duration-150"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              aria-hidden="true"
            >
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain">
          <section className="border-rule border-b px-4 py-3">
            <dl className="flex flex-col gap-2 text-xs">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-pencil shrink-0">From</dt>
                <dd className="text-ink text-right font-medium">
                  {sourceNode?.label ?? edge.source}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-pencil shrink-0">To</dt>
                <dd className="text-ink text-right font-medium">
                  {targetNode?.label ?? edge.target}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-pencil shrink-0">Transitions</dt>
                <dd className="text-ink font-mono tabular-nums">
                  {edge.transitionCount.toLocaleString()}
                </dd>
              </div>
            </dl>
          </section>

          <section className="border-rule border-b px-4 py-3">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-ink text-xs font-semibold">Collapsed actions</h3>
              <span className="text-pencil font-mono text-xs tabular-nums">
                {edge.actions.length}
              </span>
            </div>
            {edge.actions.length === 0 ? (
              <p className="text-pencil text-xs">No actions recorded.</p>
            ) : (
              <ul className="divide-rule border-rule divide-y rounded-md border">
                {edge.actions.map((action) => {
                  const actionDescription = edge.actionDescriptions?.[action];
                  return (
                    <li key={action} className="bg-paper-2 px-2.5 py-2">
                      <div className="text-ink font-mono text-xs">{action}</div>
                      {actionDescription ? (
                        <p
                          data-slot="inspector-action-description"
                          className="text-graphite mt-0.5 text-xs leading-snug"
                        >
                          {actionDescription}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {edge.onCounterexampleOf.length > 0 ? (
            <section className="px-4 py-3">
              <h3 className="text-alarm mb-2 text-xs font-semibold">Counterexample traces</h3>
              <ul className="flex flex-col gap-1.5">
                {edge.onCounterexampleOf.map((invName) => {
                  const canInspect = Boolean(onInspectInvariant && brokenInvariantSet.has(invName));
                  const invDescription = invariantDescriptionByName.get(invName);
                  return (
                    <li key={invName} className="flex flex-col gap-1">
                      {canInspect ? (
                        <button
                          type="button"
                          onClick={() => onInspectInvariant?.(invName)}
                          className="border-alarm bg-alarm-wash text-alarm hover:bg-alarm-wash/80 flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 font-mono text-xs transition-[background-color] duration-150"
                        >
                          <span className="truncate">{invName}</span>
                          <span className="font-sans text-xs">Trace</span>
                        </button>
                      ) : (
                        <div className="border-alarm bg-alarm-wash text-alarm rounded-md border px-2.5 py-1.5 font-mono text-xs">
                          {invName}
                        </div>
                      )}
                      {invDescription ? (
                        <p
                          data-slot="inspector-invariant-description"
                          className="text-graphite px-0.5 text-xs leading-snug"
                        >
                          {invDescription}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>
      </aside>
    );
  }

  const { node } = selection;
  const badge = STATUS_BADGE[node.invariantStatus];
  const group = node.groupId ? snapshot.groups.find((g) => g.id === node.groupId) : undefined;

  const total = pageData?.total ?? node.concreteStateCount;
  const pageStart = total === 0 ? 0 : offset + 1;
  const pageEnd = Math.min(total, offset + (pageData?.states.length ?? 0));
  const hasPrev = offset > 0;
  const hasNext = offset + PAGE_SIZE < total;

  return (
    <aside
      aria-label="Bucket and action inspector"
      data-slot="bucket-inspector-drawer"
      data-inspect-kind="node"
      className="border-rule bg-paper flex h-full w-[340px] shrink-0 flex-col overflow-hidden border-l"
    >
      <div className="border-rule bg-paper-2 flex items-start justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-1.5">
            {group ? (
              <span className="border-rule bg-paper text-graphite rounded-[3px] border px-1.5 py-0.5 text-xs">
                {group.label}
              </span>
            ) : null}
            {node.isInitial ? (
              <span className="bg-accent text-on-accent rounded-[3px] px-1.5 py-0.5 font-mono text-xs leading-none font-medium">
                INIT
              </span>
            ) : null}
            {node.isTerminal ? (
              <span className="border-rule-strong text-graphite rounded-[3px] border px-1.5 py-0.5 font-mono text-xs leading-none">
                END
              </span>
            ) : null}
            <span
              data-slot="inspector-soundness-badge"
              className={`rounded-[3px] border px-1.5 py-0.5 font-mono text-xs leading-none ${badge.className}`}
            >
              {badge.label}
            </span>
          </div>
          <h2 className="text-ink break-words text-sm font-semibold tracking-[-0.01em]">
            {node.label}
          </h2>
          {node.description ? (
            <p
              data-slot="inspector-node-description"
              className="text-graphite mt-1.5 text-xs leading-relaxed"
            >
              {node.description}
            </p>
          ) : null}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close inspector"
          className="border-rule text-graphite hover:border-rule-strong hover:text-ink flex size-7 shrink-0 items-center justify-center rounded-md border transition-[border-color,color] duration-150"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            aria-hidden="true"
          >
            <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
          </svg>
        </button>
      </div>

      <section className="border-rule shrink-0 border-b px-4 py-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-pencil">Concrete states</span>
          <span className="text-ink font-mono tabular-nums">
            {node.concreteStateCount.toLocaleString()}
          </span>
        </div>
        {onWalkShortestPath ? (
          <button
            type="button"
            onClick={() => onWalkShortestPath(node.id)}
            data-slot="walk-shortest-path-button"
            className="border-accent-border bg-accent-wash text-accent hover:border-accent mt-2 w-full rounded-md border px-2.5 py-1.5 text-xs font-medium transition-[border-color,background-color] duration-150"
          >
            Walk shortest path here
          </button>
        ) : null}
        {node.brokenConcreteStateCount > 0 ? (
          <div className="mt-1.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-alarm">Violating states</span>
              <span className="text-alarm font-mono tabular-nums">
                {node.brokenConcreteStateCount.toLocaleString()}/
                {node.concreteStateCount.toLocaleString()}
              </span>
            </div>
            {node.brokenInvariantNames.length > 0 ? (
              <ul className="flex flex-col gap-1.5">
                {node.brokenInvariantNames.map((invName) => {
                  const canInspect = Boolean(onInspectInvariant && brokenInvariantSet.has(invName));
                  const invDescription = invariantDescriptionByName.get(invName);
                  return (
                    <li key={invName} className="flex flex-col gap-0.5">
                      {canInspect ? (
                        <button
                          type="button"
                          onClick={() => onInspectInvariant?.(invName)}
                          className="border-alarm bg-alarm-wash text-alarm self-start rounded-[3px] border px-1.5 py-0.5 font-mono text-xs transition-[opacity] duration-150 hover:opacity-85"
                        >
                          {invName}
                        </button>
                      ) : (
                        <span className="border-alarm bg-alarm-wash text-alarm self-start rounded-[3px] border px-1.5 py-0.5 font-mono text-xs">
                          {invName}
                        </span>
                      )}
                      {invDescription ? (
                        <p
                          data-slot="inspector-invariant-description"
                          className="text-graphite text-xs leading-snug"
                        >
                          {invDescription}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        ) : null}
      </section>

      {node.selfLoopActions.length > 0 ? (
        <section className="border-rule max-h-[200px] shrink-0 overflow-y-auto border-b px-4 py-2.5">
          <div className="mb-1.5 flex items-center justify-between">
            <h3 className="text-ink text-xs font-semibold">Self-loop internal actions</h3>
            <span className="text-pencil font-mono text-xs tabular-nums">
              {node.selfLoopActions.length}
            </span>
          </div>
          <ul className="divide-rule divide-y text-xs">
            {node.selfLoopActions.map((loop) => (
              <li key={`${loop.action}-${loop.label}`} className="py-1.5 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-ink truncate font-mono">{loop.action}</div>
                    {loop.label !== loop.action ? (
                      <div className="text-pencil truncate">{loop.label}</div>
                    ) : null}
                  </div>
                  <span className="text-graphite shrink-0 font-mono tabular-nums">
                    {loop.transitionCount.toLocaleString()}
                  </span>
                </div>
                {loop.description ? (
                  <p
                    data-slot="inspector-self-loop-description"
                    className="text-graphite mt-1 text-xs leading-snug"
                  >
                    {loop.description}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="flex min-h-0 flex-1 flex-col">
        <div className="border-rule bg-paper-2 flex shrink-0 items-center justify-between border-b px-4 py-2 text-xs">
          <h3 className="text-ink font-semibold">Concrete states</h3>
          <span data-slot="concrete-states-range" className="text-pencil font-mono tabular-nums">
            {pageData
              ? total === 0
                ? "Showing 0 of 0"
                : `Showing ${pageStart.toLocaleString()}–${pageEnd.toLocaleString()} of ${total.toLocaleString()}`
              : `${node.concreteStateCount.toLocaleString()} total`}
          </span>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {loadingStates && !pageData ? (
            <div className="text-pencil px-4 py-4 text-xs">Loading concrete states…</div>
          ) : loadError ? (
            <div className="px-4 py-3 text-xs">
              <div
                role="alert"
                className="border-alarm bg-alarm-wash text-alarm rounded-md border p-2.5"
              >
                {loadError}
              </div>
              <button
                type="button"
                onClick={() => loadConcreteStatesPage(snapshot.modelId, node.id, offset)}
                className="border-rule-strong text-graphite hover:border-ink hover:text-ink mt-2 rounded-md border px-2.5 py-1 text-xs"
              >
                Retry
              </button>
            </div>
          ) : !pageData || pageData.states.length === 0 ? (
            <div className="text-pencil px-4 py-4 text-xs">No concrete states available.</div>
          ) : (
            <ul data-slot="concrete-states-list" className="divide-rule divide-y">
              {pageData.states.map((item, idx) => {
                const isBroken = item.brokenInvariants.length > 0;
                const entries = Object.entries(item.vars).sort(([a], [b]) =>
                  a < b ? -1 : a > b ? 1 : 0,
                );
                return (
                  <li
                    key={item.id}
                    data-slot="concrete-state-item"
                    data-broken={isBroken ? "true" : "false"}
                    className={`px-4 py-2.5 ${isBroken ? "bg-alarm-wash" : "bg-paper"}`}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="text-pencil font-mono tabular-nums">
                          #{offset + idx + 1}
                        </span>
                        {item.isInitial ? (
                          <span className="bg-accent text-on-accent rounded-[3px] px-1 py-0.5 font-mono text-xs leading-none">
                            INIT
                          </span>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {isBroken ? (
                          <span className="text-alarm truncate font-mono text-xs">
                            breaks {item.brokenInvariants.join(", ")}
                          </span>
                        ) : null}
                        {onPlayFromState ? (
                          <button
                            type="button"
                            onClick={() => onPlayFromState(item.id)}
                            data-slot="play-from-here-button"
                            className="border-rule-strong bg-paper text-graphite hover:border-accent hover:text-accent shrink-0 rounded-[3px] border px-1.5 py-0.5 font-sans text-xs transition-[border-color,color] duration-150"
                          >
                            Play from here
                          </button>
                        ) : null}
                      </div>
                    </div>
                    <dl className="flex flex-col gap-0.5 font-mono text-xs">
                      {entries.map(([key, value]) => (
                        <div key={key} className="flex items-baseline justify-between gap-2">
                          <dt className="text-pencil shrink-0">{key}</dt>
                          <dd className="text-ink break-all text-right">
                            {formatStateValue(value)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="border-rule bg-paper-2 flex shrink-0 items-center justify-between border-t px-4 py-2">
          <button
            type="button"
            onClick={() => {
              const nextOffset = Math.max(0, offset - PAGE_SIZE);
              setOffset(nextOffset);
              loadConcreteStatesPage(snapshot.modelId, node.id, nextOffset);
            }}
            disabled={!hasPrev || loadingStates}
            className="border-rule-strong text-graphite hover:border-ink hover:text-ink rounded-md border px-2.5 py-1 text-xs font-medium transition-[border-color,color] duration-150 disabled:opacity-45"
          >
            Prev
          </button>
          <span className="text-pencil font-mono text-xs tabular-nums">
            {total === 0
              ? "Page 0 / 0"
              : `Page ${Math.floor(offset / PAGE_SIZE) + 1} / ${Math.max(1, Math.ceil(total / PAGE_SIZE))}`}
          </span>
          <button
            type="button"
            onClick={() => {
              const nextOffset = offset + PAGE_SIZE;
              setOffset(nextOffset);
              loadConcreteStatesPage(snapshot.modelId, node.id, nextOffset);
            }}
            disabled={!hasNext || loadingStates}
            className="border-rule-strong text-graphite hover:border-ink hover:text-ink rounded-md border px-2.5 py-1 text-xs font-medium transition-[border-color,color] duration-150 disabled:opacity-45"
          >
            Next
          </button>
        </div>
      </section>
    </aside>
  );
}
