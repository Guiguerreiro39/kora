import { useEffect, useRef, useState } from "react";
import type { ArchitectToolEvent } from "../../shared/snapshot.ts";
import type {
  ArchitectController,
  ArchitectTurnPermission,
} from "../lib/use-architect-controller.ts";
import { MarkdownContent } from "./markdown-content.tsx";

export interface FlowArchitectPaneProps {
  controller: ArchitectController;
}

function splitList(raw: string): string[] {
  return raw
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function formatList(items: string[] | undefined): string {
  return (items ?? []).join(", ");
}

function formatBriefCounts(actors: string[], states: string[], invariants: string[]): string {
  const parts: string[] = [];
  if (actors.length > 0) {
    parts.push(`${actors.length} ${actors.length === 1 ? "actor" : "actors"}`);
  }
  if (states.length > 0) {
    parts.push(`${states.length} ${states.length === 1 ? "state" : "states"}`);
  }
  if (invariants.length > 0) {
    parts.push(`${invariants.length} ${invariants.length === 1 ? "invariant" : "invariants"}`);
  }
  return parts.join(", ");
}

function ChevronIcon({ expanded }: { expanded: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 transition-transform duration-[var(--t-press)] ease-[var(--ease-out)] motion-reduce:transition-none ${
        expanded ? "rotate-90" : ""
      }`}
    >
      <path d="M4.5 2.5 8 6l-3.5 3.5" />
    </svg>
  );
}

function toolStatusClass(status: ArchitectToolEvent["status"]): string {
  switch (status) {
    case "denied":
    case "error":
      return "border-alarm bg-alarm-wash text-alarm";
    case "approved":
    case "completed":
      return "border-accent-border bg-accent-wash text-accent";
    case "running":
      return "border-rule-strong bg-paper text-ink";
  }
}

interface TurnActivityCardProps {
  turnId: string;
  thoughts: string[];
  toolEvents: ArchitectToolEvent[];
  permissions: ArchitectTurnPermission[];
  active: boolean;
  expanded: boolean;
  onToggle: () => void;
}

function TurnActivityCard({
  turnId,
  thoughts,
  toolEvents,
  permissions,
  active,
  expanded,
  onToggle,
}: TurnActivityCardProps) {
  const totalUpdates = thoughts.length + toolEvents.length + permissions.length;
  if (totalUpdates === 0) {
    return null;
  }
  const panelId = `architect-turn-activity-${turnId}`;
  const updateLabel = `${totalUpdates} ${totalUpdates === 1 ? "update" : "updates"}`;

  return (
    <div
      data-slot="architect-turn-activity"
      data-active={active ? "true" : "false"}
      className="border-rule bg-paper mt-2 overflow-hidden rounded-md border text-xs"
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={onToggle}
        className="text-graphite hover:bg-paper-2 hover:text-ink flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left transition-[background-color,color] duration-[var(--t-press)] ease-[var(--ease-out)] motion-reduce:transition-none"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <ChevronIcon expanded={expanded} />
          {active ? (
            <span
              aria-hidden="true"
              className="bg-accent inline-block size-1.5 shrink-0 animate-pulse rounded-full motion-reduce:animate-none"
            />
          ) : null}
          <span className="text-ink font-medium">Thinking</span>
          <span className="text-pencil font-mono tabular-nums">({updateLabel})</span>
        </span>
        <span className="text-pencil shrink-0 font-mono text-xs">{expanded ? "Hide" : "Show"}</span>
      </button>

      {expanded ? (
        <div id={panelId} className="border-rule divide-rule divide-y border-t px-2.5 py-2 text-xs">
          {thoughts.length > 0 ? (
            <div className="space-y-1 pb-2 last:pb-0">
              <div className="text-pencil font-medium">Thoughts</div>
              <ul className="space-y-1 font-mono text-xs">
                {thoughts.map((thought, idx) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: append-only thought stream per turn
                  <li key={`${turnId}-thought-${idx}`} className="text-graphite leading-[18px]">
                    {thought}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {toolEvents.length > 0 ? (
            <div className="space-y-1 py-2 first:pt-0 last:pb-0">
              <div className="text-pencil font-medium">Tool calls</div>
              <ul className="space-y-1 text-xs">
                {toolEvents.map((tool, idx) => (
                  <li
                    // biome-ignore lint/suspicious/noArrayIndexKey: append-only tool transition log per turn
                    key={`${turnId}-tool-${idx}`}
                    className="flex flex-col gap-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-ink truncate font-mono">{tool.toolName}</span>
                      <span
                        className={`shrink-0 rounded-[4px] border px-1.5 py-0.5 font-mono text-xs leading-none ${toolStatusClass(tool.status)}`}
                      >
                        {tool.status}
                      </span>
                    </div>
                    {tool.detail ? (
                      <span className="text-graphite leading-[18px]">{tool.detail}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {permissions.length > 0 ? (
            <div className="space-y-1 pt-2 first:pt-0">
              <div className="text-pencil font-medium">Sandbox permissions</div>
              <ul className="space-y-1 text-xs">
                {permissions.map((perm) => (
                  <li key={perm.id} className="flex flex-col gap-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-ink truncate font-mono">{perm.toolName}</span>
                      <span
                        className={`shrink-0 font-mono ${perm.allowed ? "text-accent" : "text-alarm"}`}
                      >
                        {perm.allowed ? "Auto-approved" : "Denied"}
                      </span>
                    </div>
                    {perm.reason ? (
                      <span className="text-pencil leading-[18px]">{perm.reason}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function FlowArchitectPane({ controller }: FlowArchitectPaneProps) {
  const {
    providersResp,
    selectedProviderId,
    tier,
    brief,
    promptText,
    streaming,
    error,
    messages,
    audit,
    proposal,
    overrideVacuity,
    diffModalOpen,
    writing,
    writeMessage,
    writeError,
    setPromptText,
    setSelectedProviderId,
    setOverrideVacuity,
    setDiffModalOpen,
    setWriteError,
    syncBriefPatch,
    runTurn,
    cancelTurn,
    startNewSession,
    approveWrite,
  } = controller;

  useEffect(() => {
    if (!diffModalOpen) {
      return undefined;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDiffModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [diffModalOpen, setDiffModalOpen]);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isPinnedToBottomRef = useRef(true);
  const [isScrolledUp, setIsScrolledUp] = useState(false);
  const prevMessageCountRef = useRef(messages.length);

  const lastMessage = messages[messages.length - 1];
  const scrollVersion = lastMessage
    ? `${messages.length}:${lastMessage.id}:${lastMessage.text.length}:${lastMessage.thoughts.length}:${lastMessage.toolEvents.length}:${lastMessage.permissions.length}:${streaming ? 1 : 0}`
    : `${messages.length}:${streaming ? 1 : 0}`;
  const lastScrolledVersionRef = useRef<string | null>(null);

  useEffect(() => {
    const grew = messages.length > prevMessageCountRef.current;
    prevMessageCountRef.current = messages.length;
    if (grew && streaming) {
      isPinnedToBottomRef.current = true;
      setIsScrolledUp(false);
    }
    if (scrollVersion === lastScrolledVersionRef.current && !grew) {
      return;
    }
    const isInitialMount = lastScrolledVersionRef.current === null;
    lastScrolledVersionRef.current = scrollVersion;
    if (isInitialMount && messages.length === 0) {
      return;
    }
    if (!isPinnedToBottomRef.current) {
      return;
    }
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [scrollVersion, messages.length, streaming]);

  const handleThreadScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) {
      return;
    }
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const pinned = distanceFromBottom <= 48;
    isPinnedToBottomRef.current = pinned;
    setIsScrolledUp(!pinned);
  };

  const handleJumpToLatest = () => {
    const el = scrollContainerRef.current;
    isPinnedToBottomRef.current = true;
    setIsScrolledUp(false);
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  };

  const lastAssistantId = [...messages].reverse().find((m) => m.role === "assistant")?.id ?? null;
  const activeTurnId = streaming ? lastAssistantId : null;
  const [manualActivityExpanded, setManualActivityExpanded] = useState<Record<string, boolean>>({});
  const prevActiveTurnIdRef = useRef<string | null>(null);

  useEffect(() => {
    const prev = prevActiveTurnIdRef.current;
    if (prev && prev !== activeTurnId) {
      setManualActivityExpanded((current) => {
        if (!(prev in current)) {
          return current;
        }
        const next = { ...current };
        delete next[prev];
        return next;
      });
    }
    prevActiveTurnIdRef.current = activeTurnId;
  }, [activeTurnId]);

  const [briefExpanded, setBriefExpanded] = useState(() => messages.length === 0);
  const prevBriefMsgCountRef = useRef(messages.length);

  useEffect(() => {
    const prev = prevBriefMsgCountRef.current;
    prevBriefMsgCountRef.current = messages.length;
    if (prev === 0 && messages.length > 0) {
      setBriefExpanded(false);
    } else if (prev > 0 && messages.length === 0) {
      setBriefExpanded(true);
    }
  }, [messages.length]);

  const briefCounts = formatBriefCounts(brief.actors, brief.states, brief.invariants);

  const hasAvailableProvider = providersResp?.hasAvailableProvider ?? false;
  const auditMissing = proposal !== null && audit === null;
  const hasVacuityWarning = (audit !== null && !audit.passed) || auditMissing;
  const canOpenDiff = Boolean(proposal) && (!hasVacuityWarning || overrideVacuity);

  return (
    <section
      aria-label="Flow Architect"
      data-slot="flow-architect-pane"
      className="bg-paper flex h-full min-h-0 flex-col overflow-hidden"
    >
      {/* Header: ACP Provider selector + Tier A / Tier B + New session */}
      <div className="border-rule bg-paper-2 flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-xs">
        <label className="text-graphite flex min-w-0 items-center gap-1.5">
          <span className="shrink-0 font-medium">ACP</span>
          <select
            aria-label="ACP provider"
            data-slot="acp-provider-select"
            value={selectedProviderId}
            disabled={!providersResp || providersResp.providers.length === 0 || streaming}
            onChange={(event) => setSelectedProviderId(event.target.value)}
            className="border-rule-strong bg-paper text-ink min-w-0 rounded-md border px-2 py-1 font-mono text-xs disabled:opacity-50"
          >
            {providersResp?.providers.map((provider) => (
              <option key={provider.id} value={provider.id} disabled={!provider.available}>
                {provider.label}
                {provider.available ? "" : " (unavailable)"}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-center gap-2">
          <fieldset
            aria-label="Target authoring tier"
            data-slot="architect-tier-selector"
            className="border-rule-strong bg-paper m-0 inline-flex overflow-hidden rounded-md border p-0"
          >
            {(["A", "B"] as const).map((option) => {
              const active = tier === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={active}
                  onClick={() => void syncBriefPatch({ tier: option })}
                  className={`px-2.5 py-1 text-xs font-medium transition-[background-color,color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none ${
                    active ? "bg-accent text-on-accent" : "text-graphite hover:text-ink"
                  }`}
                >
                  Tier {option}
                </button>
              );
            })}
          </fieldset>

          <button
            type="button"
            disabled={streaming}
            onClick={startNewSession}
            data-slot="architect-new-session-button"
            className="border-rule-strong bg-paper text-graphite hover:border-ink hover:text-ink rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[background-color,border-color,color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none disabled:opacity-45"
          >
            New session
          </button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div
          ref={scrollContainerRef}
          onScroll={handleThreadScroll}
          data-slot="architect-thread"
          className="h-full space-y-3 overflow-y-auto overscroll-contain p-3"
        >
          {/* Graceful No-ACP degradation */}
          {providersResp && !hasAvailableProvider ? (
            <div
              data-slot="no-acp-banner"
              className="border-rule-strong bg-paper-2 rounded-md border px-3 py-2.5 text-xs"
            >
              <div className="text-ink font-semibold">No local ACP CLI detected</div>
              <p className="text-graphite mt-1 leading-relaxed">{providersResp.setupHint}</p>
            </div>
          ) : null}

          {writeMessage ? (
            <div
              data-slot="architect-write-success"
              className="border-accent-border bg-accent-wash text-accent rounded-md border p-2.5 text-xs"
            >
              {writeMessage}
            </div>
          ) : null}

          {/* Collapsible Flow Brief Card */}
          <section
            aria-label="Flow Brief"
            data-slot="flow-brief-card"
            className="border-rule bg-paper-2 rounded-md border"
          >
            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <button
                type="button"
                aria-expanded={briefExpanded}
                aria-controls="flow-brief-fields"
                onClick={() => setBriefExpanded((prev) => !prev)}
                data-slot="flow-brief-toggle"
                className="text-graphite hover:text-ink flex min-w-0 flex-1 items-center gap-2 text-left text-xs transition-colors duration-[var(--t-press)] ease-[var(--ease-out)] motion-reduce:transition-none"
              >
                <ChevronIcon expanded={briefExpanded} />
                <span className="text-ink shrink-0 font-semibold">
                  Flow Brief{!briefExpanded ? ":" : ""}
                </span>
                {!briefExpanded ? (
                  <>
                    <span className="text-ink truncate font-medium">
                      {brief.title.trim() || "Untitled Flow"}
                    </span>
                    {briefCounts ? (
                      <span className="text-pencil hidden truncate font-mono text-xs sm:inline">
                        ({briefCounts})
                      </span>
                    ) : null}
                  </>
                ) : null}
                <span className="text-pencil ml-auto shrink-0 font-mono text-xs">
                  {briefExpanded ? "Collapse" : "Edit"}
                </span>
              </button>
              <button
                type="button"
                disabled={!hasAvailableProvider || streaming}
                onClick={() =>
                  void runTurn(
                    promptText.trim() ||
                      `Generate a verified Tier ${tier} draft for "${brief.title}".`,
                    "generate_draft",
                  )
                }
                data-slot="generate-draft-now-button"
                className="bg-accent text-on-accent hover:bg-accent-hover shrink-0 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[background-color] duration-[var(--t-press)] ease-[var(--ease-out)] motion-reduce:transition-none disabled:opacity-45"
              >
                Generate draft now
              </button>
            </div>

            {briefExpanded ? (
              <div
                id="flow-brief-fields"
                className="border-rule grid grid-cols-1 gap-2 border-t p-3 text-xs"
              >
                <label className="flex flex-col gap-1">
                  <span className="text-pencil">Title</span>
                  <input
                    type="text"
                    aria-label="Brief title"
                    value={brief.title}
                    onChange={(e) => void syncBriefPatch({ title: e.target.value })}
                    className="border-rule-strong bg-paper text-ink rounded-md border px-2 py-1 text-xs"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-pencil">Actors (comma-separated)</span>
                  <input
                    type="text"
                    aria-label="Brief actors"
                    value={formatList(brief.actors)}
                    onChange={(e) => void syncBriefPatch({ actors: splitList(e.target.value) })}
                    className="border-rule-strong bg-paper text-ink rounded-md border px-2 py-1 font-mono text-xs"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-pencil">States</span>
                  <input
                    type="text"
                    aria-label="Brief states"
                    value={formatList(brief.states)}
                    onChange={(e) => void syncBriefPatch({ states: splitList(e.target.value) })}
                    className="border-rule-strong bg-paper text-ink rounded-md border px-2 py-1 font-mono text-xs"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-pencil">Invariants</span>
                  <input
                    type="text"
                    aria-label="Brief invariants"
                    value={formatList(brief.invariants)}
                    onChange={(e) => void syncBriefPatch({ invariants: splitList(e.target.value) })}
                    className="border-rule-strong bg-paper text-ink rounded-md border px-2 py-1 font-mono text-xs"
                  />
                </label>
              </div>
            ) : null}
          </section>

          {/* Plain-English Contract Card */}
          {proposal && proposal.contracts.length > 0 ? (
            <section
              aria-label="Plain-English Contract Card"
              data-slot="contract-card"
              className="border-rule bg-paper rounded-md border p-3"
            >
              <h2 className="text-ink mb-2 text-xs font-semibold">Plain-English Contract Card</h2>
              <ul className="divide-rule divide-y text-xs">
                {proposal.contracts.map((item) => (
                  <li key={`${item.kind}-${item.name}`} className="py-1.5 first:pt-0 last:pb-0">
                    <div className="flex items-center gap-1.5">
                      <span className="border-rule bg-paper-2 text-graphite rounded-md border px-1 py-0.5 font-mono text-xs">
                        {item.kind}
                      </span>
                      <span className="text-ink font-mono font-medium">{item.name}</span>
                    </div>
                    <p className="text-graphite mt-0.5">{item.claim}</p>
                    {item.expression ? (
                      <code className="text-pencil mt-0.5 block font-mono text-xs">
                        {item.expression}
                      </code>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {/* 5-Layer Anti-Vacuity Gate */}
          {audit || auditMissing ? (
            <section
              aria-label="Anti-vacuity audit gate"
              data-slot="anti-vacuity-gate"
              className={`rounded-md border p-3 text-xs ${
                hasVacuityWarning
                  ? "border-alarm bg-alarm-wash"
                  : "border-accent-border bg-accent-wash"
              }`}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className={`font-semibold ${hasVacuityWarning ? "text-alarm" : "text-accent"}`}>
                  Anti-Vacuity Gate (
                  {audit?.passed ? "Pass" : auditMissing ? "Missing" : "Warnings"})
                </h2>
                {audit ? (
                  <span className="text-graphite font-mono">
                    {audit.layers.filter((l) => l.status === "pass").length}/{audit.layers.length}{" "}
                    pass
                  </span>
                ) : null}
              </div>
              {audit ? (
                <ul className="space-y-1">
                  {audit.layers.map((layer) => (
                    <li key={layer.layer} className="flex items-start justify-between gap-2">
                      <span className="text-ink font-medium">{layer.summary}</span>
                      <span
                        className={`shrink-0 rounded-md border px-1 py-0.5 font-mono text-xs ${
                          layer.status === "pass"
                            ? "border-accent-border bg-paper text-accent"
                            : "border-alarm bg-paper text-alarm"
                        }`}
                      >
                        {layer.status}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-alarm">
                  No anti-vacuity audit ran for this proposal yet. Ask the Flow Architect to run
                  audit_draft_vacuity before saving.
                </p>
              )}

              {hasVacuityWarning ? (
                <div className="border-alarm/40 mt-2.5 border-t pt-2">
                  <p className="text-alarm font-medium">
                    Unresolved anti-vacuity warnings detected. Review carefully before saving.
                  </p>
                  <label className="text-ink mt-1.5 flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={overrideVacuity}
                      onChange={(e) => setOverrideVacuity(e.target.checked)}
                      data-slot="vacuity-override-checkbox"
                    />
                    <span>Override &amp; Save Anyway</span>
                  </label>
                </div>
              ) : null}
            </section>
          ) : null}

          {/* Proposal Action Bar */}
          {proposal ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-graphite text-xs">
                {proposal.files.length} proposed file(s) ready
              </span>
              <button
                type="button"
                disabled={!canOpenDiff}
                onClick={() => {
                  setWriteError(null);
                  setDiffModalOpen(true);
                }}
                data-slot="review-proposal-button"
                className="bg-accent text-on-accent hover:bg-accent-hover rounded-md px-3 py-1.5 text-xs font-medium transition-[background-color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none disabled:opacity-45"
              >
                Review &amp; Save Proposal
              </button>
            </div>
          ) : null}

          {/* Streaming Conversation with Per-Turn Bottom Activity */}
          {messages.length > 0 ? (
            <section aria-label="Conversation" data-slot="architect-messages" className="space-y-2">
              {messages.map((msg) => {
                const isTurnActive = msg.role === "assistant" && msg.id === activeTurnId;
                const isActivityExpanded = manualActivityExpanded[msg.id] ?? isTurnActive;
                const hasActivity =
                  msg.thoughts.length + msg.toolEvents.length + msg.permissions.length > 0;
                return (
                  <div
                    key={msg.id}
                    className={`rounded-md border px-3 py-2 text-xs ${
                      msg.role === "user"
                        ? "border-accent-border bg-accent-wash text-ink whitespace-pre-wrap"
                        : "border-rule bg-paper-2 text-ink"
                    }`}
                  >
                    <div className="text-pencil mb-1 font-mono text-xs">
                      {msg.role === "user" ? "You" : "Flow Architect"}
                    </div>
                    {msg.role === "assistant" ? (
                      <>
                        {msg.text ? (
                          <MarkdownContent content={msg.text} />
                        ) : isTurnActive && !hasActivity ? (
                          <span className="text-graphite">Thinking…</span>
                        ) : null}
                        {hasActivity ? (
                          <TurnActivityCard
                            turnId={msg.id}
                            thoughts={msg.thoughts}
                            toolEvents={msg.toolEvents}
                            permissions={msg.permissions}
                            active={isTurnActive}
                            expanded={isActivityExpanded}
                            onToggle={() =>
                              setManualActivityExpanded((prev) => ({
                                ...prev,
                                [msg.id]: !(prev[msg.id] ?? isTurnActive),
                              }))
                            }
                          />
                        ) : null}
                      </>
                    ) : (
                      msg.text
                    )}
                  </div>
                );
              })}
            </section>
          ) : null}
        </div>

        {isScrolledUp && messages.length > 0 ? (
          <button
            type="button"
            onClick={handleJumpToLatest}
            data-slot="architect-jump-latest"
            className="border-rule-strong bg-paper text-ink hover:bg-paper-2 absolute right-3 bottom-3 rounded-md border px-2.5 py-1 text-xs font-medium transition-[background-color,border-color] duration-[var(--t-press)] ease-[var(--ease-out)] motion-reduce:transition-none"
          >
            Jump to latest
          </button>
        ) : null}
      </div>

      {error ? (
        <div
          role="alert"
          className="border-alarm bg-alarm-wash text-alarm mx-2.5 mt-2 shrink-0 rounded-md border p-2.5 text-xs"
        >
          {error}
        </div>
      ) : null}

      {/* Prompt Composer */}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = promptText.trim();
          if (!trimmed || !hasAvailableProvider || streaming) {
            return;
          }
          void runTurn(trimmed, "chat");
        }}
        className="border-rule bg-paper-2 flex shrink-0 items-end gap-2 border-t p-2.5"
      >
        <textarea
          aria-label="Describe your flow"
          placeholder={
            hasAvailableProvider
              ? "Describe a flow, edge cases, or invariants…"
              : "Install a local ACP CLI to chat with Flow Architect"
          }
          rows={2}
          disabled={!hasAvailableProvider || streaming}
          value={promptText}
          onChange={(e) => setPromptText(e.target.value)}
          className="border-rule-strong bg-paper text-ink min-w-0 flex-1 resize-none rounded-md border px-2.5 py-1.5 text-xs disabled:opacity-50"
        />
        {streaming ? (
          <button
            type="button"
            onClick={cancelTurn}
            className="border-alarm bg-alarm-wash text-alarm rounded-md border px-3 py-1.5 text-xs font-medium"
          >
            Cancel
          </button>
        ) : (
          <button
            type="submit"
            disabled={!hasAvailableProvider || !promptText.trim()}
            className="bg-accent text-on-accent hover:bg-accent-hover rounded-md px-3 py-1.5 text-xs font-medium transition-[background-color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none disabled:opacity-45"
          >
            Send
          </button>
        )}
      </form>

      {/* Unified Approve/Deny Diff Modal */}
      {diffModalOpen && proposal ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Review proposed model and TDD kit diffs"
          data-slot="architect-diff-modal"
          className="bg-ink/35 fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div className="border-rule-strong bg-paper flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-md border">
            <div className="border-rule bg-paper-2 flex items-center justify-between border-b px-4 py-3">
              <div>
                <h3 className="text-ink text-sm font-semibold">Approve Proposed Files</h3>
                <p className="text-pencil text-xs">
                  Tier {proposal.tier}, non-overwrite creation (create: true)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDiffModalOpen(false)}
                className="border-rule text-graphite hover:text-ink rounded-md border px-2 py-1 text-xs"
              >
                Close
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-xs">
              {writeError ? (
                <div
                  role="alert"
                  className="border-alarm bg-alarm-wash text-alarm rounded-md border p-2.5"
                >
                  {writeError}
                </div>
              ) : null}

              {proposal.files.map((file) => (
                <div key={file.path} className="border-rule overflow-hidden rounded-md border">
                  <div className="border-rule bg-paper-2 flex items-center justify-between border-b px-3 py-1.5">
                    <span className="text-ink font-mono">{file.path}</span>
                    <span className="text-pencil font-mono text-xs">
                      {file.exportOnly ? "EXPORT-ONLY" : file.writable ? "WRITABLE" : "READ-ONLY"}
                    </span>
                  </div>
                  <pre className="bg-paper text-ink overflow-x-auto p-2.5 font-mono text-xs leading-relaxed">
                    {file.diff || file.content}
                  </pre>
                </div>
              ))}
            </div>

            <div className="border-rule bg-paper-2 flex items-center justify-end gap-2 border-t px-4 py-3">
              <button
                type="button"
                disabled={writing}
                onClick={() => setDiffModalOpen(false)}
                data-slot="architect-diff-deny"
                className="border-rule-strong bg-paper text-graphite hover:border-ink hover:text-ink rounded-md border px-3 py-1.5 text-xs font-medium"
              >
                Deny / Cancel
              </button>
              <button
                type="button"
                disabled={writing}
                onClick={() => void approveWrite()}
                data-slot="architect-diff-approve"
                className="bg-accent text-on-accent hover:bg-accent-hover rounded-md px-3 py-1.5 text-xs font-medium disabled:opacity-45"
              >
                {writing ? "Writing…" : "Approve & Write Files"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
