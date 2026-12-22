import type {
  ConcreteActionTransition,
  DomainPreviewDescriptor,
  PhaseTone,
  PreviewAction,
} from "../../shared/snapshot.ts";

export interface DomainPreviewCardProps {
  descriptor: DomainPreviewDescriptor;
  source?: "view" | "fallback";
  warning?: string;
  compact?: boolean;
  enabledActions?: Map<string, ConcreteActionTransition>;
  onFireAction?: (action: PreviewAction, matched?: ConcreteActionTransition) => void;
}

const BADGE_TONE_CLASSES: Record<PhaseTone, string> = {
  neutral: "border-rule bg-paper-2 text-graphite",
  accent: "border-accent-border bg-accent-wash text-accent",
  alarm: "border-alarm bg-alarm-wash text-alarm",
  muted: "border-rule bg-paper text-pencil",
};

const CARD_TONE_CLASSES: Record<PhaseTone, string> = {
  neutral: "border-rule bg-paper-2",
  accent: "border-accent-border bg-accent-wash",
  alarm: "border-alarm bg-alarm-wash",
  muted: "border-rule bg-paper",
};

const FIELD_VALUE_TONE_CLASSES: Record<PhaseTone, string> = {
  neutral: "text-ink",
  accent: "text-accent font-medium",
  alarm: "text-alarm font-medium",
  muted: "text-pencil",
};

const ENABLED_BUTTON_TONE_CLASSES: Record<PhaseTone, string> = {
  neutral: "border-rule-strong bg-paper text-ink hover:border-accent hover:bg-accent-wash",
  accent: "border-accent-border bg-accent-wash text-accent hover:border-accent",
  alarm: "border-alarm bg-alarm-wash text-alarm hover:border-alarm",
  muted: "border-rule-strong bg-paper-2 text-graphite hover:border-ink hover:text-ink",
};

function resolveMatchingTransition(
  action: PreviewAction,
  enabledActions?: Map<string, ConcreteActionTransition>,
): ConcreteActionTransition | undefined {
  if (!enabledActions) {
    return undefined;
  }
  if (action.signature) {
    return enabledActions.get(action.signature);
  }
  return enabledActions.get(action.action);
}

export function DomainPreviewCard({
  descriptor,
  source,
  warning,
  compact = false,
  enabledActions,
  onFireAction,
}: DomainPreviewCardProps) {
  const badges = descriptor.badges ?? [];
  const interactive = Boolean(onFireAction && enabledActions);

  return (
    <div
      data-slot="domain-preview-card"
      data-preview-source={source ?? "view"}
      className={compact ? "flex flex-col gap-2" : "flex flex-col gap-2.5"}
    >
      <div className="flex flex-col gap-1.5">
        <p data-slot="domain-preview-summary" className="text-ink text-xs leading-snug font-medium">
          {descriptor.summary}
        </p>

        {badges.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1" data-slot="domain-preview-badges">
            {badges.map((badge) => (
              <span
                key={`${badge.tone}-${badge.label}`}
                data-slot="domain-preview-badge"
                data-tone={badge.tone}
                className={`rounded-[3px] border px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium ${BADGE_TONE_CLASSES[badge.tone]}`}
              >
                {badge.label}
              </span>
            ))}
          </div>
        ) : null}

        {warning ? (
          <p
            role="status"
            data-slot="domain-preview-warning"
            className="border-alarm bg-alarm-wash text-alarm rounded-md border px-2 py-1 text-[11px] leading-snug"
          >
            {warning}
          </p>
        ) : null}
      </div>

      {descriptor.cards.length > 0 ? (
        <div
          className={
            compact
              ? "grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3"
              : "flex flex-col gap-2"
          }
        >
          {descriptor.cards.map((card) => {
            const cardTone = card.tone ?? "neutral";
            const actions = card.actions ?? [];
            return (
              <div
                key={`${card.title}-${card.subtitle ?? ""}`}
                data-slot="domain-preview-subcard"
                data-tone={cardTone}
                className={`rounded-md border px-2.5 py-2 ${CARD_TONE_CLASSES[cardTone]}`}
              >
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <h4 className="text-ink truncate text-xs font-semibold">{card.title}</h4>
                  {card.subtitle ? (
                    <span className="text-pencil shrink-0 truncate font-mono text-[11px]">
                      {card.subtitle}
                    </span>
                  ) : null}
                </div>

                {card.fields.length > 0 ? (
                  <dl className="flex flex-col gap-1 font-mono text-[11px]">
                    {card.fields.map((field) => {
                      const valTone = field.tone ?? "neutral";
                      return (
                        <div
                          key={field.label}
                          className="flex items-baseline justify-between gap-2"
                        >
                          <dt className="text-pencil shrink-0">{field.label}</dt>
                          <dd
                            className={`break-all text-right ${FIELD_VALUE_TONE_CLASSES[valTone]}`}
                          >
                            {field.value}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                ) : null}

                {interactive && actions.length > 0 ? (
                  <div
                    data-slot="domain-preview-actions"
                    className="border-rule mt-2 flex flex-wrap gap-1 border-t pt-1.5"
                  >
                    {actions.map((action) => {
                      const matched = resolveMatchingTransition(action, enabledActions);
                      const isEnabled = Boolean(matched);
                      const tone = action.tone ?? "neutral";
                      return (
                        <button
                          key={`${action.action}-${action.signature ?? ""}-${action.label}`}
                          type="button"
                          data-slot="preview-action-button"
                          data-action={action.action}
                          data-signature={action.signature ?? ""}
                          data-enabled={isEnabled ? "true" : "false"}
                          aria-disabled={!isEnabled}
                          title={
                            isEnabled
                              ? `Fire ${matched?.signature ?? action.label}`
                              : "Blocked — click to inspect guard"
                          }
                          onClick={() => onFireAction?.(action, matched)}
                          className={`rounded-[3px] border px-1.5 py-0.5 font-mono text-[11px] leading-tight transition-[border-color,background-color,color] duration-150 ${
                            isEnabled
                              ? ENABLED_BUTTON_TONE_CLASSES[tone]
                              : "border-rule bg-paper text-pencil border-dashed hover:border-rule-strong hover:text-graphite"
                          }`}
                        >
                          {action.label}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
