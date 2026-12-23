export interface ModelRunSummary {
  status: "idle" | "checking" | "pass" | "fail" | "error";
  distinctStates?: number;
  brokenCount?: number;
}

export function shortPathForModel(entryPath: string): string {
  return entryPath.split("/").slice(-2).join("/");
}

export function groupLabelForModel(entryPath: string): string {
  const normalized = entryPath.replace(/^\/+/, "");
  if (normalized.startsWith("api/")) {
    return "api/";
  }
  if (normalized.startsWith("web/")) {
    return "web/";
  }
  if (normalized.startsWith(".agents/skills/")) {
    return "skills";
  }
  if (normalized.startsWith("tools/flow-studio/")) {
    return "studio";
  }
  const slashIdx = normalized.indexOf("/");
  if (slashIdx > 0) {
    return `${normalized.slice(0, slashIdx)}/`;
  }
  return "other";
}

export function ModelStatusDot({ status }: { status: ModelRunSummary["status"] }) {
  if (status === "pass") {
    return (
      <span
        role="img"
        aria-label="All invariants hold"
        title="All invariants hold"
        className="bg-accent inline-block size-2 shrink-0 rounded-[1px]"
      />
    );
  }
  if (status === "fail" || status === "error") {
    return (
      <span
        role="img"
        aria-label="Violations or error"
        title="Violations or error"
        className="bg-alarm inline-block size-2 shrink-0 rounded-[1px]"
      />
    );
  }
  if (status === "checking") {
    return (
      <span
        role="img"
        aria-label="Checking"
        title="Checking"
        className="border-accent inline-block size-2 shrink-0 rounded-[1px] border"
      />
    );
  }
  return (
    <span
      role="img"
      aria-label="Not checked"
      title="Not checked"
      className="bg-rule-strong inline-block size-2 shrink-0 rounded-[1px]"
    />
  );
}
