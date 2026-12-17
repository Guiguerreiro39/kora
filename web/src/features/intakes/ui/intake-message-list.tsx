import * as React from "react";
import type { IntakeMessageData } from "@/features/intakes/api/intakes";
import { IntakeThinkingIndicator } from "@/features/intakes/ui/intake-loaders";
import { cn } from "@/shared/lib/utils";
import { MarkdownContent } from "@/shared/ui/markdown-content";

export interface IntakeMessageListProps {
  messages: readonly IntakeMessageData[];
  isStreaming?: boolean;
  streamingReply?: string | null;
  showTimestamps?: boolean;
  autoScroll?: boolean;
  scrollMode?: "contained" | "natural";
  className?: string;
}

const NEAR_BOTTOM_THRESHOLD_PX = 48;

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

function isElementNearBottom(el: HTMLElement): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM_THRESHOLD_PX;
}

function isElementScrollablePastThreshold(el: HTMLElement): boolean {
  return el.scrollHeight > el.clientHeight + NEAR_BOTTOM_THRESHOLD_PX;
}

function pinToBottom(el: HTMLElement): void {
  el.scrollTop = Math.max(0, el.scrollHeight - el.clientHeight);
}

export function IntakeMessageList({
  messages,
  isStreaming = false,
  streamingReply = null,
  showTimestamps = false,
  autoScroll = true,
  scrollMode = "contained",
  className,
}: IntakeMessageListProps) {
  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);
  const messageListRef = React.useRef<HTMLOListElement | null>(null);
  const messageCount = messages.length;
  const lastMessage = messageCount > 0 ? messages[messageCount - 1] : null;
  const lastMessageId = lastMessage?.id ?? null;
  const lastMessageRole = lastMessage?.role ?? null;
  const streamingLength = streamingReply?.length ?? 0;
  const isNatural = scrollMode === "natural";

  const isNearBottomRef = React.useRef(autoScroll);
  const prevLastMessageIdRef = React.useRef<string | null>(lastMessageId);
  const prevAutoScrollRef = React.useRef(autoScroll);
  const [showJumpToLatest, setShowJumpToLatest] = React.useState(false);

  if (prevAutoScrollRef.current !== autoScroll) {
    prevAutoScrollRef.current = autoScroll;
    isNearBottomRef.current = autoScroll;
  }

  const handleScroll = React.useCallback(() => {
    if (!autoScroll || isNatural) {
      return;
    }
    const el = scrollContainerRef.current;
    if (!el) {
      return;
    }
    const nearBottom = isElementNearBottom(el);
    isNearBottomRef.current = nearBottom;
    setShowJumpToLatest(!nearBottom && isElementScrollablePastThreshold(el));
  }, [autoScroll, isNatural]);

  const handleJumpToLatest = React.useCallback(() => {
    isNearBottomRef.current = true;
    setShowJumpToLatest(false);
    const el = scrollContainerRef.current;
    if (el) {
      pinToBottom(el);
    }
  }, []);

  React.useEffect(() => {
    const prevLastId = prevLastMessageIdRef.current;
    prevLastMessageIdRef.current = lastMessageId;

    if (!autoScroll || isNatural) {
      setShowJumpToLatest(false);
      return;
    }

    const el = scrollContainerRef.current;
    if (!el || (messageCount === 0 && !isStreaming && streamingLength === 0)) {
      return;
    }

    const isNewUserMessage = lastMessageId !== prevLastId && lastMessageRole === "user";
    if (isNewUserMessage || isNearBottomRef.current) {
      isNearBottomRef.current = true;
      pinToBottom(el);
      setShowJumpToLatest(false);
      return;
    }

    setShowJumpToLatest(!isElementNearBottom(el) && isElementScrollablePastThreshold(el));
  });

  React.useEffect(() => {
    if (!autoScroll || isNatural || typeof ResizeObserver === "undefined") {
      return;
    }

    const container = scrollContainerRef.current;
    if (!container) {
      return;
    }

    const observer = new ResizeObserver(() => {
      if (isNearBottomRef.current) {
        pinToBottom(container);
        setShowJumpToLatest(false);
        return;
      }
      setShowJumpToLatest(
        !isElementNearBottom(container) && isElementScrollablePastThreshold(container),
      );
    });

    observer.observe(container);
    if (messageListRef.current) {
      observer.observe(messageListRef.current);
    }

    return () => {
      observer.disconnect();
    };
  }, [autoScroll, isNatural]);

  const messageList = (
    <ol aria-live="polite" className="space-y-4" ref={messageListRef}>
      {messages.map((msg) => {
        const isAssistant = msg.role === "assistant";
        const timeLabel = showTimestamps ? formatMessageTime(msg.createdAt) : null;

        if (isAssistant) {
          return (
            <li className="min-w-0" key={msg.id}>
              <div className="border-rule bg-paper-2 rounded-md border px-3.5 py-2.5">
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
                <MarkdownContent className="mt-1.5 min-w-0 space-y-2.5" content={msg.content} />
              </div>
            </li>
          );
        }

        return (
          <li className="min-w-0" key={msg.id}>
            <div className="border-rule bg-paper rounded-md border px-3.5 py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-pencil text-xs font-medium">You</span>
                {timeLabel ? (
                  <time
                    className="text-pencil font-mono text-xs tabular-nums"
                    dateTime={msg.createdAt}
                  >
                    {timeLabel}
                  </time>
                ) : null}
              </div>
              <p className="text-ink mt-1 text-base leading-[22px] text-pretty whitespace-pre-wrap break-words">
                {msg.content}
              </p>
            </div>
          </li>
        );
      })}

      {isStreaming ? (
        <li className="min-w-0">
          <div className="border-rule bg-paper-2 rounded-md border px-3.5 py-2.5">
            <div className="text-accent text-xs font-medium">Kora</div>
            {streamingReply ? (
              <MarkdownContent className="mt-1.5 min-w-0 space-y-2.5" content={streamingReply} />
            ) : (
              <IntakeThinkingIndicator className="mt-1" />
            )}
          </div>
        </li>
      ) : null}
    </ol>
  );

  if (isNatural) {
    return (
      <div className={className} data-slot="intake-message-flow" ref={scrollContainerRef}>
        {messageList}
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain", className)}
        data-slot="intake-message-scroll"
        onScroll={handleScroll}
        ref={scrollContainerRef}
      >
        {messageList}
      </div>
      {showJumpToLatest ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
          <button
            className="border-rule-strong bg-paper text-ink hover:bg-paper-2 pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-[background-color,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100"
            onClick={handleJumpToLatest}
            type="button"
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
              <path d="M12 5v14M5 12l7 7 7-7" />
            </svg>
            <span>Jump to latest</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
