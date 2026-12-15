import type { IntakeBriefData } from "@/features/intakes/api/intakes";
import { cn } from "@/shared/lib/utils";

export interface IntakeBriefPanelProps {
  brief: IntakeBriefData | null | undefined;
  emptyLabel?: string;
  className?: string;
}

const NUMERIC_PACE_PATTERN =
  /^\d+(?:\s*[–-]\s*\d+)?\+?\s*h(?:rs?|ours?)?(?:\s*\/\s*(?:wk|week))?$/i;

function isNumericPace(pace: string | null | undefined): boolean {
  if (!pace) {
    return false;
  }
  const trimmed = pace.trim();
  return (
    trimmed === "2–4h" ||
    trimmed === "5–8h" ||
    trimmed === "10h+" ||
    NUMERIC_PACE_PATTERN.test(trimmed)
  );
}

function hasPopulatedBrief(brief: IntakeBriefData | null | undefined): brief is IntakeBriefData {
  if (!brief) {
    return false;
  }
  return Boolean(
    brief.experience ||
      brief.pace ||
      brief.focus ||
      brief.horizon ||
      brief.depth ||
      brief.structurePreference ||
      brief.goal ||
      brief.currentBaseline ||
      brief.inScope.length > 0 ||
      brief.outOfScope.length > 0 ||
      brief.constraints.length > 0 ||
      brief.preferredFormats.length > 0 ||
      brief.readyToGenerate,
  );
}

interface BriefListBlockProps {
  label: string;
  items: readonly string[];
}

function BriefListBlock({ label, items }: BriefListBlockProps) {
  if (items.length === 0) {
    return null;
  }
  return (
    <div className="border-rule border-b py-2.5">
      <dt className="text-pencil text-xs">{label}</dt>
      <dd className="mt-1.5 flex flex-wrap gap-1.5">
        {items.map((item) => (
          <span
            className="border-rule bg-paper-2 text-ink rounded-md border px-2 py-0.5 text-xs"
            key={item}
          >
            {item}
          </span>
        ))}
      </dd>
    </div>
  );
}

interface BriefScalarRowProps {
  label: string;
  value: string | null | undefined;
  mono?: boolean;
}

function BriefScalarRow({ label, value, mono = false }: BriefScalarRowProps) {
  if (!value) {
    return null;
  }
  return (
    <div className="border-rule flex items-baseline justify-between gap-3 border-b py-[9px]">
      <dt className="text-graphite text-sm">{label}</dt>
      <dd
        className={cn(
          "text-ink text-right text-sm font-medium",
          mono && "font-mono tracking-normal tabular-nums",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

interface BriefProseBlockProps {
  label: string;
  value: string | null | undefined;
}

function BriefProseBlock({ label, value }: BriefProseBlockProps) {
  if (!value) {
    return null;
  }
  return (
    <div className="border-rule border-b py-2.5">
      <dt className="text-pencil text-xs">{label}</dt>
      <dd className="text-ink mt-1 text-sm text-pretty">{value}</dd>
    </div>
  );
}

export function IntakeBriefPanel({ brief, emptyLabel, className }: IntakeBriefPanelProps) {
  const populated = hasPopulatedBrief(brief);

  if (!populated) {
    if (!emptyLabel) {
      return null;
    }
    return (
      <section aria-label="Intake Brief" className={cn("border-rule border-b py-3", className)}>
        <h2 className="text-ink text-sm font-semibold tracking-[-0.01em]">Intake Brief</h2>
        <p className="text-graphite mt-1 text-xs text-pretty">{emptyLabel}</p>
      </section>
    );
  }

  const structureLabel =
    brief.structurePreference === "branching"
      ? "Branching"
      : brief.structurePreference === "linear"
        ? "Linear"
        : null;

  return (
    <section aria-label="Intake Brief" className={className}>
      <div className="border-rule flex items-baseline justify-between gap-2 border-b pb-2">
        <h2 className="text-ink text-sm font-semibold tracking-[-0.01em]">Intake Brief</h2>
        {brief.readyToGenerate ? (
          <span className="border-accent bg-accent-wash text-accent rounded-md border px-2 py-0.5 text-xs font-medium">
            Ready
          </span>
        ) : null}
      </div>

      <dl>
        <BriefScalarRow label="Experience" value={brief.experience} />
        <BriefScalarRow label="Weekly pace" mono={isNumericPace(brief.pace)} value={brief.pace} />
        <BriefScalarRow label="Learning focus" value={brief.focus} />
        <BriefScalarRow label="Horizon" value={brief.horizon} />
        <BriefScalarRow label="Depth" value={brief.depth} />
        <BriefScalarRow label="Structure" value={structureLabel} />
        <BriefProseBlock label="Goal" value={brief.goal} />
        <BriefProseBlock label="Baseline" value={brief.currentBaseline} />
        <BriefListBlock items={brief.inScope} label="In scope" />
        <BriefListBlock items={brief.outOfScope} label="Out of scope" />
        <BriefListBlock items={brief.constraints} label="Constraints" />
        <BriefListBlock items={brief.preferredFormats} label="Preferred formats" />
      </dl>
    </section>
  );
}
