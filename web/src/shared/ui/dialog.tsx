import { Dialog as DialogPrimitive } from "radix-ui";
import type * as React from "react";
import { cn } from "@/shared/lib/utils";
import { RegistrationMark } from "@/shared/ui/drafting-frame";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogPortal = DialogPrimitive.Portal;
export const DialogClose = DialogPrimitive.Close;

export interface DialogOverlayProps extends React.ComponentProps<typeof DialogPrimitive.Overlay> {}

export function DialogOverlay({ className, ...props }: DialogOverlayProps) {
  return (
    <DialogPrimitive.Overlay
      className={cn(
        "overlay-backdrop bg-ink/35 fixed inset-0 z-40 overflow-hidden overscroll-contain",
        className,
      )}
      data-slot="dialog-overlay"
      {...props}
    />
  );
}

export interface DialogCloseButtonProps extends React.ComponentProps<typeof DialogPrimitive.Close> {
  closeLabel?: string;
}

export function DialogCloseButton({
  className,
  closeLabel = "Close",
  ...props
}: DialogCloseButtonProps) {
  return (
    <DialogPrimitive.Close
      aria-label={closeLabel}
      className={cn(
        "text-graphite hover:bg-paper-2 hover:text-ink grid size-[var(--hit)] shrink-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:size-9",
        className,
      )}
      data-slot="dialog-close"
      type="button"
      {...props}
    >
      <svg
        aria-hidden="true"
        className="size-4"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.6}
        viewBox="0 0 24 24"
      >
        <path d="M18 6 6 18M6 6l12 12" />
      </svg>
    </DialogPrimitive.Close>
  );
}

export interface DialogContentProps extends React.ComponentProps<typeof DialogPrimitive.Content> {
  variant?: "dialog" | "sheet" | "reading";
  showCloseButton?: boolean;
  closeLabel?: string;
  flush?: boolean;
  bodyClassName?: string;
}

const DIALOG_VARIANT_CLASSES: Record<NonNullable<DialogContentProps["variant"]>, string> = {
  dialog:
    "overlay-surface top-1/2 left-1/2 flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-md border p-0",
  sheet:
    "sheet-surface inset-y-0 right-0 flex h-dvh w-full max-w-2xl flex-col overflow-y-auto overscroll-contain border-l p-5 md:p-8",
  reading:
    "overlay-surface top-1/2 left-1/2 flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-md border p-0",
};

const DIALOG_CORNER_MARKS = [
  "absolute top-1 left-1 z-10 size-[9px]",
  "absolute top-1 right-1 z-10 size-[9px]",
  "absolute bottom-1 left-1 z-10 size-[9px]",
  "absolute right-1 bottom-1 z-10 size-[9px]",
] as const;

export function DialogContent({
  className,
  children,
  variant = "dialog",
  showCloseButton = true,
  closeLabel = "Close",
  flush,
  bodyClassName,
  ...props
}: DialogContentProps) {
  const showRegistrationMarks = variant === "dialog" || variant === "reading";
  const isFlushDialog =
    variant === "dialog" && (flush ?? (typeof className === "string" && /\bp-0\b/.test(className)));
  const wrapDialogBody = variant === "dialog" && !isFlushDialog;

  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        className={cn(
          "bg-paper text-ink border-rule-strong fixed z-50",
          DIALOG_VARIANT_CLASSES[variant],
          className,
        )}
        data-slot="dialog-content"
        data-variant={variant}
        {...props}
      >
        {showRegistrationMarks
          ? DIALOG_CORNER_MARKS.map((position) => (
              <RegistrationMark key={position} className={position} />
            ))
          : null}
        {wrapDialogBody ? (
          <div
            className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain p-6", bodyClassName)}
            data-slot="dialog-body"
          >
            {children}
          </div>
        ) : (
          children
        )}
        {showCloseButton ? (
          <DialogCloseButton
            className={cn(
              "absolute z-10",
              showRegistrationMarks ? "top-3.5 right-3.5" : "top-3 right-3",
            )}
            closeLabel={closeLabel}
          />
        ) : null}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

export function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-col gap-1.5 pr-12 text-left md:pr-10", className)}
      data-slot="dialog-header"
      {...props}
    />
  );
}

export function DialogReadingHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "border-rule bg-paper flex shrink-0 items-start justify-between gap-3 border-b px-5 py-4 md:px-6",
        className,
      )}
      data-slot="dialog-reading-header"
      {...props}
    />
  );
}

export function DialogReadingBody({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 md:px-6",
        className,
      )}
      data-slot="dialog-reading-body"
      {...props}
    />
  );
}

export function DialogReadingFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("border-rule bg-paper shrink-0 border-t px-5 py-3.5 md:px-6", className)}
      data-slot="dialog-reading-footer"
      {...props}
    />
  );
}

export function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      className={cn("text-ink text-lg font-semibold tracking-[-0.01em] text-balance", className)}
      data-slot="dialog-title"
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn("text-graphite text-sm text-pretty", className)}
      data-slot="dialog-description"
      {...props}
    />
  );
}

export function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)}
      data-slot="dialog-footer"
      {...props}
    />
  );
}
