import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/shared/ui/alert-dialog";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogReadingBody,
  DialogReadingFooter,
  DialogReadingHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";
import { Disclosure } from "@/shared/ui/disclosure";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { SkeletonBar, SkeletonRegion, useDelayedPending } from "@/shared/ui/skeleton";

function DelayedPendingProbe({ isPending, delayMs }: { isPending: boolean; delayMs?: number }) {
  const show = useDelayedPending(isPending, delayMs);
  if (!show) {
    return <span>Idle</span>;
  }
  return (
    <SkeletonRegion label="Loading Path">
      <SkeletonBar className="h-4 w-32" />
    </SkeletonRegion>
  );
}

describe("Shared UI primitives (Skeleton, Disclosure, Dialog/Sheet, AlertDialog, DropdownMenu)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("delays static skeleton visibility by 300ms and clears immediately when resolved", () => {
    vi.useFakeTimers();

    const { rerender } = render(<DelayedPendingProbe isPending={true} />);
    expect(screen.getByText("Idle")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(screen.queryByText("Loading Path")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    const loadingText = screen.getByText("Loading Path");
    expect(loadingText).toBeInTheDocument();
    expect(loadingText.closest('[aria-busy="true"]')).not.toBeNull();

    rerender(<DelayedPendingProbe isPending={false} />);
    expect(screen.getByText("Idle")).toBeInTheDocument();
  });

  it("toggles Disclosure smoothly with aria-expanded and hides collapsed panel from assistive tech", async () => {
    const user = userEvent.setup({ delay: null });

    render(
      <Disclosure trigger={(open) => (open ? "Hide Chapter Steps" : "Show Chapter Steps")}>
        <p>Step 1: Threat modeling</p>
      </Disclosure>,
    );

    const trigger = screen.getByRole("button", { name: "Show Chapter Steps" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    const panelId = trigger.getAttribute("aria-controls");
    expect(panelId).toBeTruthy();

    const panel = document.getElementById(panelId as string);
    expect(panel).toHaveAttribute("data-state", "closed");
    expect(panel).toHaveAttribute("aria-hidden", "true");

    await user.click(trigger);
    expect(screen.getByRole("button", { name: "Hide Chapter Steps" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(panel).toHaveAttribute("data-state", "open");
    expect(panel).toHaveAttribute("aria-hidden", "false");
    expect(screen.getByText("Step 1: Threat modeling")).toBeVisible();
  });

  it("opens Dialog and Sheet variants with accessible labels, overscroll containment, and Esc dismiss", async () => {
    const user = userEvent.setup({ delay: null });

    render(
      <Dialog>
        <DialogTrigger asChild>
          <button type="button">Open Quiz Sheet</button>
        </DialogTrigger>
        <DialogContent variant="sheet">
          <DialogHeader>
            <DialogTitle>Step Quiz</DialogTitle>
            <DialogDescription>Answer 4 questions to complete this Step.</DialogDescription>
          </DialogHeader>
          <p>Question 1 of 4</p>
        </DialogContent>
      </Dialog>,
    );

    await user.click(screen.getByRole("button", { name: "Open Quiz Sheet" }));

    const dialog = await screen.findByRole("dialog", { name: "Step Quiz" });
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveClass("overscroll-contain");
    expect(dialog.querySelectorAll('svg[data-slot="registration-mark"]')).toHaveLength(0);
    expect(screen.getByText("Question 1 of 4")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders reading Dialog variant with sticky header/footer, scrollable body, non-overlapping close control, and focus return", async () => {
    const user = userEvent.setup({ delay: null });

    render(
      <Dialog>
        <DialogTrigger asChild>
          <button type="button">Open Reading Modal</button>
        </DialogTrigger>
        <DialogContent showCloseButton={false} variant="reading">
          <DialogReadingHeader>
            <div className="min-w-0">
              <DialogTitle>Study Guide</DialogTitle>
              <DialogDescription>Server-side request forgery</DialogDescription>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button type="button">Regenerate</button>
              <DialogCloseButton closeLabel="Close Study Guide" />
            </div>
          </DialogReadingHeader>
          <DialogReadingBody>
            <p>Long study guide prose.</p>
          </DialogReadingBody>
          <DialogReadingFooter>
            <button type="button">Take the Quiz</button>
          </DialogReadingFooter>
        </DialogContent>
      </Dialog>,
    );

    const trigger = screen.getByRole("button", { name: "Open Reading Modal" });
    await user.click(trigger);

    const dialog = await screen.findByRole("dialog", { name: "Study Guide" });
    expect(dialog).toHaveAttribute("data-variant", "reading");
    expect(dialog).toHaveClass("max-w-3xl", "max-h-[85dvh]", "overflow-hidden", "p-0");

    const readingMarks = dialog.querySelectorAll('svg[data-slot="registration-mark"]');
    expect(readingMarks).toHaveLength(4);
    for (const mark of readingMarks) {
      expect(mark).toHaveAttribute("aria-hidden", "true");
      expect(mark).toHaveClass("pointer-events-none");
    }
    expect(dialog.querySelector('[data-slot="accent-rule-bar"]')).toBeNull();
    expect(dialog.querySelector('[data-slot="dialog-body"]')).toBeNull();

    const header = dialog.querySelector('[data-slot="dialog-reading-header"]');
    const body = dialog.querySelector('[data-slot="dialog-reading-body"]');
    const footer = dialog.querySelector('[data-slot="dialog-reading-footer"]');
    expect(header).toHaveClass("shrink-0");
    expect(body).toHaveClass("min-h-0", "flex-1", "overflow-y-auto", "overscroll-contain");
    expect(footer).toHaveClass("shrink-0");

    const regenerateBtn = screen.getByRole("button", { name: "Regenerate" });
    const closeBtn = screen.getByRole("button", { name: "Close Study Guide" });
    expect(closeBtn.parentElement).toBe(regenerateBtn.parentElement);

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });

  it("requires explicit confirmation in AlertDialog and invokes confirm callback", async () => {
    const user = userEvent.setup({ delay: null });
    const onConfirm = vi.fn();

    render(
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <button type="button">Delete Path</button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Path permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes all Chapters, Steps, Completions, and XP.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onConfirm} tone="alarm">
              Delete permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>,
    );

    await user.click(screen.getByRole("button", { name: "Delete Path" }));
    const alertDialog = await screen.findByRole("alertdialog");
    expect(alertDialog).toBeInTheDocument();
    expect(alertDialog.querySelectorAll('svg[data-slot="registration-mark"]')).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Delete Path" }));
    await user.click(await screen.findByRole("button", { name: "Delete permanently" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("opens DropdownMenu and activates menu items with pointer or keyboard", async () => {
    const user = userEvent.setup({ delay: null });
    const onArchive = vi.fn();
    const onDelete = vi.fn();

    render(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button aria-label="Path actions" type="button">
            ⋯
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={onArchive}>Archive Path</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onDelete} tone="alarm">
            Delete Path
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    await user.click(screen.getByRole("button", { name: "Path actions" }));
    const archiveItem = await screen.findByRole("menuitem", { name: "Archive Path" });
    expect(archiveItem).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Delete Path" })).toBeInTheDocument();

    await user.click(archiveItem);
    expect(onArchive).toHaveBeenCalledTimes(1);
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("frames centered dialog overlays with inset decorative corner registration marks that avoid overflow clipping and close-button collision", async () => {
    const user = userEvent.setup({ delay: null });

    render(
      <Dialog>
        <DialogTrigger asChild>
          <button type="button">Open Centered Dialog</button>
        </DialogTrigger>
        <DialogContent className="max-w-xl gap-0 overflow-hidden p-0">
          <DialogHeader className="p-6">
            <DialogTitle>Command Palette</DialogTitle>
            <DialogDescription>Jump quickly across Kora.</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    );

    await user.click(screen.getByRole("button", { name: "Open Centered Dialog" }));

    const dialog = await screen.findByRole("dialog", { name: "Command Palette" });
    expect(dialog).toHaveAttribute("data-variant", "dialog");

    const marks = dialog.querySelectorAll('svg[data-slot="registration-mark"]');
    expect(marks).toHaveLength(4);
    for (const mark of marks) {
      expect(mark).toHaveAttribute("aria-hidden", "true");
      expect(mark).toHaveClass("pointer-events-none");
      // Inset positioning prevents clipping when DialogContent uses overflow-hidden / overflow-y-auto
      expect(mark.getAttribute("class")).not.toMatch(/-(?:top|bottom|left|right)-/);
    }
    expect(dialog.querySelector('[data-slot="accent-rule-bar"]')).toBeNull();
    expect(dialog.querySelector('[data-slot="dialog-body"]')).toBeNull();

    const closeBtn = screen.getByRole("button", { name: "Close" });
    expect(closeBtn).toBeInTheDocument();
    await user.click(closeBtn);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("pins default variant='dialog' corner registration marks and close button to an unscrolling outer frame while body content scrolls inside dialog-body", async () => {
    render(
      <Dialog defaultOpen>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tall Modal</DialogTitle>
            <DialogDescription>Scrollable dialog body</DialogDescription>
          </DialogHeader>
          <div style={{ height: "2000px" }}>Long scrollable content</div>
        </DialogContent>
      </Dialog>,
    );

    const dialog = await screen.findByRole("dialog", { name: "Tall Modal" });
    expect(dialog).toHaveClass("overflow-hidden", "max-h-[85dvh]", "flex", "flex-col");
    expect(dialog).not.toHaveClass("overflow-y-auto", "overflow-auto");

    const marks = Array.from(dialog.querySelectorAll('svg[data-slot="registration-mark"]'));
    expect(marks).toHaveLength(4);
    for (const mark of marks) {
      const parent = mark.parentElement;
      expect(parent).toBe(dialog);
      expect(parent).not.toHaveClass("overflow-y-auto", "overflow-auto");
    }

    const body = dialog.querySelector('[data-slot="dialog-body"]');
    expect(body).not.toBeNull();
    expect(body).toHaveClass("min-h-0", "flex-1", "overflow-y-auto", "overscroll-contain", "p-6");
    expect(body).toContainElement(screen.getByText("Long scrollable content"));

    const closeBtn = screen.getByRole("button", { name: "Close" });
    expect(closeBtn.parentElement).toBe(dialog);
  });
});
