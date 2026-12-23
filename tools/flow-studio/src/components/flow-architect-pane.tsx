import { useEffect } from "react";
import type { ArchitectController } from "../lib/use-architect-controller.ts";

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

export function FlowArchitectPane({ controller }: FlowArchitectPaneProps) {
  const {
    providersResp,
    selectedProviderId,
    tier,
    brief,
    promptText,
    streaming,
    error,
    permissions,
    thoughts,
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
                  className={`px-2.5 py-1 text-xs font-medium transition-[background-color,color] duration-150 ${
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
            className="border-rule-strong bg-paper text-graphite hover:border-ink hover:text-ink rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[background-color,border-color,color] duration-150 disabled:opacity-45"
          >
            New session
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3">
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

        {error ? (
          <div
            role="alert"
            className="border-alarm bg-alarm-wash text-alarm rounded-md border p-2.5 text-xs"
          >
            {error}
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

        {/* Editable Flow Brief Card */}
        <section
          aria-label="Flow Brief"
          data-slot="flow-brief-card"
          className="border-rule bg-paper-2 rounded-md border p-3"
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-ink text-xs font-semibold">Flow Brief</h2>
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
              className="bg-accent text-on-accent hover:bg-accent-hover rounded-md px-2.5 py-1 text-xs font-medium transition-[background-color] duration-150 disabled:opacity-45"
            >
              Generate draft now
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 text-xs">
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
                Anti-Vacuity Gate ({audit?.passed ? "Pass" : auditMissing ? "Missing" : "Warnings"})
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
              className="bg-accent text-on-accent hover:bg-accent-hover rounded-md px-3 py-1.5 text-xs font-medium transition-[background-color] duration-150 disabled:opacity-45"
            >
              Review &amp; Save Proposal
            </button>
          </div>
        ) : null}

        {/* Streaming Conversation & Permission Sandbox Activity */}
        {permissions.length > 0 ? (
          <div className="border-rule bg-paper-2 rounded-md border px-2.5 py-2 text-xs">
            <div className="text-pencil mb-1 font-medium">Sandbox permissions</div>
            <ul className="space-y-1 font-mono text-xs">
              {permissions.map((perm) => (
                <li key={perm.id} className="flex items-center justify-between gap-2">
                  <span className="text-ink truncate">{perm.toolName}</span>
                  <span className={perm.allowed ? "text-accent" : "text-alarm"}>
                    {perm.allowed ? "Auto-approved" : "Denied"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {thoughts.length > 0 ? (
          <div className="border-rule bg-paper-2 text-pencil rounded-md border px-2.5 py-2 font-mono text-xs">
            {thoughts[thoughts.length - 1]}
          </div>
        ) : null}

        {messages.length > 0 ? (
          <div data-slot="architect-messages" className="space-y-2">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-md border px-3 py-2 text-xs whitespace-pre-wrap ${
                  msg.role === "user"
                    ? "border-accent-border bg-accent-wash text-ink"
                    : "border-rule bg-paper-2 text-ink"
                }`}
              >
                <div className="text-pencil mb-0.5 font-mono text-xs">
                  {msg.role === "user" ? "You" : "Flow Architect"}
                </div>
                {msg.text || (streaming && msg.role === "assistant" ? "Thinking…" : "")}
              </div>
            ))}
          </div>
        ) : null}
      </div>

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
            className="bg-accent text-on-accent hover:bg-accent-hover rounded-md px-3 py-1.5 text-xs font-medium transition-[background-color] duration-150 disabled:opacity-45"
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
