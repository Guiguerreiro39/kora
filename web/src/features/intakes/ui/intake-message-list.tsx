import * as React from "react";
import type { IntakeMessageData } from "@/features/intakes/api/intakes";
import { IntakeThinkingIndicator } from "@/features/intakes/ui/intake-loaders";
import { cn } from "@/shared/lib/utils";

export interface IntakeMessageListProps {
  messages: readonly IntakeMessageData[];
  isStreaming?: boolean;
  streamingReply?: string | null;
  contextMessageId?: string | null;
  showTimestamps?: boolean;
  autoScroll?: boolean;
  scrollMode?: "contained" | "natural";
  className?: string;
}

const TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

function formatMessageTime(isoDate: string): string | null {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return TIME_FORMATTER.format(parsed);
}

export function IntakeMessageList({
  messages,
  isStreaming = false,
  streamingReply = null,
  contextMessageId = null,
  showTimestamps = false,
  autoScroll = true,
  scrollMode = "contained",
  className,
}: IntakeMessageListProps) {
  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);
  const messageCount = messages.length;
  const streamingLength = streamingReply?.length ?? 0;
  const isNatural = scrollMode === "natural";

  React.useEffect(() => {
    if (!autoScroll || isNatural) {
      return;
    }
    const el = scrollContainerRef.current;
    if (!el || (messageCount === 0 && !isStreaming && streamingLength === 0)) {
      return;
    }
    el.scrollTop = el.scrollHeight;
  }, [autoScroll, isNatural, messageCount, isStreaming, streamingLength]);

  return (
    <div
      className={cn(!isNatural && "min-h-0 flex-1 overflow-y-auto overscroll-contain", className)}
      data-slot={isNatural ? "intake-message-flow" : "intake-message-scroll"}
      ref={scrollContainerRef}
    >
      <ol aria-live="polite" className="space-y-4">
        {messages.map((msg) => {
          const isAssistant = msg.role === "assistant";
          const isContextMsg = contextMessageId !== null && msg.id === contextMessageId;
          const timeLabel = showTimestamps ? formatMessageTime(msg.createdAt) : null;

          if (isAssistant) {
            return (
              <li className="min-w-0 pr-2" key={msg.id}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-accent text-xs font-medium">Kora</span>
                  {timeLabel ? (
                    <time
                      className="text-pencil font-mono text-xs tabular-nums"
                      dateTime={msg.createdAt}
                    >
                      {timeLabel}
                    </time>
                  ) : null}
                </div>
                <p className="text-ink mt-1.5 text-base leading-[22px] text-pretty whitespace-pre-wrap">
                  {msg.content}
                </p>
              </li>
            );
          }

          return (
            <li className="min-w-0" key={msg.id}>
              <div className="border-rule bg-paper-2 rounded-md border px-3.5 py-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-graphite text-xs font-medium">You</span>
                    {isContextMsg ? (
                      <span className="border-rule bg-paper text-pencil rounded-md border px-1.5 py-0.5 text-xs">
                        Step 1 preferences
                      </span>
                    ) : null}
                  </div>
                  {timeLabel ? (
                    <time
                      className="text-pencil font-mono text-xs tabular-nums"
                      dateTime={msg.createdAt}
                    >
                      {timeLabel}
                    </time>
                  ) : null}
                </div>
                <p className="text-ink mt-1 text-base leading-[22px] text-pretty whitespace-pre-wrap">
                  {msg.content}
                </p>
              </div>
            </li>
          );
        })}

        {isStreaming ? (
          <li className="min-w-0 pr-2">
            <div className="text-accent text-xs font-medium">Kora</div>
            {streamingReply ? (
              <p className="text-ink mt-1.5 text-base leading-[22px] text-pretty whitespace-pre-wrap">
                {streamingReply}
              </p>
            ) : (
              <IntakeThinkingIndicator className="mt-1" />
            )}
          </li>
        ) : null}
      </ol>
    </div>
  );
}
