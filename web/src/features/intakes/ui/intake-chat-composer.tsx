import * as React from "react";
import { IntakeSpinner } from "@/features/intakes/ui/intake-loaders";
import { cn } from "@/shared/lib/utils";

const MAX_COMPOSER_HEIGHT_PX = 168;

export interface IntakeChatComposerProps {
  id?: string;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  placeholder: string;
  disabled?: boolean;
  isSending?: boolean;
  footerLeft?: React.ReactNode;
  className?: string;
}

export function IntakeChatComposer({
  id,
  inputRef,
  value,
  onChange,
  onSubmit,
  placeholder,
  disabled = false,
  isSending = false,
  footerLeft,
  className,
}: IntakeChatComposerProps) {
  const generatedId = React.useId();
  const inputId = id ?? generatedId;
  const internalRef = React.useRef<HTMLTextAreaElement | null>(null);
  const textareaRef = inputRef ?? internalRef;

  const canSend = !disabled && !isSending && value.trim().length > 0;

  // Auto-resize textarea cleanly up to max height, then scroll internally
  React.useEffect(() => {
    const el = textareaRef.current;
    if (!el) {
      return;
    }
    el.style.height = "auto";
    if (value.length > 0 && el.scrollHeight > 0) {
      const nextHeight = Math.min(el.scrollHeight, MAX_COMPOSER_HEIGHT_PX);
      el.style.height = `${nextHeight}px`;
    }
  }, [textareaRef, value]);

  return (
    <form className={cn("min-w-0", className)} onSubmit={onSubmit}>
      <div className="border-rule-strong bg-paper focus-within:border-accent focus-within:outline-accent rounded-md border transition-colors duration-[var(--t-press)] ease-out focus-within:outline-2 focus-within:outline-offset-2 motion-reduce:transition-none">
        <label className="sr-only" htmlFor={inputId}>
          Your reply
        </label>
        <textarea
          autoComplete="off"
          className="text-ink placeholder:text-pencil block max-h-[168px] min-h-[52px] w-full resize-none overflow-y-auto border-0 bg-transparent px-3.5 pt-3 pb-2 text-[16px] leading-[22px] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 md:text-base"
          disabled={disabled}
          id={inputId}
          maxLength={4000}
          name="reply"
          onChange={(e) => {
            onChange(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (canSend) {
                e.currentTarget.form?.requestSubmit();
              }
            }
          }}
          placeholder={placeholder}
          ref={textareaRef}
          rows={2}
          value={value}
        />

        <div className="border-rule flex items-center justify-between gap-2 border-t px-2.5 py-2">
          <div className="min-w-0 flex-1">
            {footerLeft ?? (
              <p className="text-pencil truncate text-xs">Enter to send, Shift+Enter for newline</p>
            )}
          </div>

          <button
            aria-busy={isSending || undefined}
            aria-label="Send"
            className={cn(
              "inline-flex min-h-[36px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-3 text-sm font-medium transition-[color,background-color,border-color,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] disabled:cursor-not-allowed motion-reduce:transition-none motion-reduce:active:scale-100",
              canSend
                ? "border-accent bg-accent text-on-accent hover:border-accent-hover hover:bg-accent-hover"
                : "border-rule bg-paper-2 text-pencil opacity-65",
            )}
            disabled={!canSend}
            type="submit"
          >
            {isSending ? (
              <IntakeSpinner className="text-current" size="sm" />
            ) : (
              <svg
                aria-hidden="true"
                className="size-3.5 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.8}
                viewBox="0 0 24 24"
              >
                <path d="M12 19V5M5 12l7-7 7 7" />
              </svg>
            )}
            <span>Send</span>
          </button>
        </div>
      </div>
    </form>
  );
}
