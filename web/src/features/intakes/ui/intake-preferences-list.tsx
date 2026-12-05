import type { ParsedIntakeContext } from "@/features/intakes/model/intake-presets";
import { cn } from "@/shared/lib/utils";

export interface IntakePreferencesListProps {
  context: ParsedIntakeContext;
  ariaLabel?: string;
  className?: string;
}

export function IntakePreferencesList({
  context,
  ariaLabel,
  className,
}: IntakePreferencesListProps) {
  const items: Array<{ label: string; value: string; mono?: boolean }> = [];
  if (context.experience) {
    items.push({ label: "Experience", value: context.experience });
  }
  if (context.pace) {
    items.push({ label: "Weekly pace", value: context.pace, mono: true });
  }
  if (context.focus) {
    items.push({ label: "Learning focus", value: context.focus });
  }

  if (items.length === 0) {
    return null;
  }

  return (
    <ul aria-label={ariaLabel} className={cn("flex flex-wrap gap-1.5", className)}>
      {items.map((item) => (
        <li
          className="border-rule bg-paper-2 inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs"
          key={item.label}
        >
          <span className="text-pencil">{item.label}</span>
          <span
            className={cn(
              "text-ink font-medium",
              item.mono && "font-mono tracking-normal tabular-nums",
            )}
          >
            {item.value}
          </span>
        </li>
      ))}
    </ul>
  );
}
