import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SessionFeedbackProvider,
  useSessionFeedback,
} from "@/features/progress/model/session-feedback";
import { CompletionHud } from "@/features/progress/ui/completion-hud";
import { createTestQueryClient } from "@/test/render";

const PATH_ID = "path-appsec";

function NotifyTrigger({ onUndo, onCommit }: { onUndo: () => void; onCommit: () => void }) {
  const { notify } = useSessionFeedback();
  return (
    <button
      onClick={() => {
        notify({
          message: "Resource removed",
          onUndo,
          onCommit,
        });
      }}
      type="button"
    >
      Remove
    </button>
  );
}

function ActionTrigger({ onAction }: { onAction: () => void }) {
  const { notify } = useSessionFeedback();
  return (
    <button
      onClick={() => {
        notify({
          message: "Draft Path ready: Kubernetes",
          actionLabel: "Review",
          onAction,
        });
      }}
      type="button"
    >
      Trigger ready
    </button>
  );
}

function setup() {
  return renderHook(() => useSessionFeedback(), { wrapper: SessionFeedbackProvider });
}

describe("session feedback", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts empty", () => {
    const { result } = setup();

    expect(result.current.justId).toBeNull();
    expect(result.current.gain).toBeNull();
    expect(result.current.hud).toBeNull();
    expect(result.current.failure).toBeNull();
    expect(result.current.unlockedBadgeIds).toEqual([]);
  });

  it("shows the +N for 3 seconds and keeps the just row", () => {
    const { result } = setup();

    act(() =>
      result.current.ticked({ pathId: PATH_ID, stepId: "apprentice-ssrf", stepNumber: 3, xp: 50 }),
    );

    expect(result.current.justId).toBe("apprentice-ssrf");
    expect(result.current.gain).toBe(50);
    expect(result.current.hud).toMatchObject({
      message: "Step 3 done",
      accent: "+50 XP",
      undo: { action: "untick", pathId: PATH_ID, stepId: "apprentice-ssrf" },
    });

    act(() => {
      vi.advanceTimersByTime(2999);
    });
    expect(result.current.gain).toBe(50);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.gain).toBeNull();
    expect(result.current.justId).toBe("apprentice-ssrf");
  });

  it("restarts the 3 seconds on the next tick and moves the just row", () => {
    const { result } = setup();

    act(() =>
      result.current.ticked({ pathId: PATH_ID, stepId: "apprentice-ssrf", stepNumber: 3, xp: 50 }),
    );
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    act(() =>
      result.current.ticked({ pathId: PATH_ID, stepId: "apprentice-xxe", stepNumber: 4, xp: 50 }),
    );
    act(() => {
      vi.advanceTimersByTime(2999);
    });

    expect(result.current.gain).toBe(50);
    expect(result.current.justId).toBe("apprentice-xxe");
    expect(result.current.hud?.message).toBe("Step 4 done");
  });

  it("an untick clears the just row and offers Undo with the previous completedAt", () => {
    const { result } = setup();
    act(() =>
      result.current.ticked({ pathId: PATH_ID, stepId: "apprentice-ssrf", stepNumber: 3, xp: 50 }),
    );

    act(() =>
      result.current.unticked({
        pathId: PATH_ID,
        stepId: "apprentice-ssrf",
        stepNumber: 3,
        previousCompletedAt: "2026-11-19T08:30:00.000Z",
      }),
    );

    expect(result.current.justId).toBeNull();
    expect(result.current.gain).toBeNull();
    expect(result.current.hud).toMatchObject({
      message: "Step 3 unticked",
      undo: {
        action: "tick",
        pathId: PATH_ID,
        stepId: "apprentice-ssrf",
        completedAt: "2026-11-19T08:30:00.000Z",
      },
    });
  });

  it("dismisses the HUD on demand", () => {
    const { result } = setup();
    act(() =>
      result.current.ticked({ pathId: PATH_ID, stepId: "apprentice-ssrf", stepNumber: 3, xp: 50 }),
    );

    act(() => result.current.dismissHud());

    expect(result.current.hud).toBeNull();
  });

  it("a failure drops the HUD, the +N and the just row, and can be cleared", () => {
    const { result } = setup();
    act(() =>
      result.current.ticked({ pathId: PATH_ID, stepId: "apprentice-ssrf", stepNumber: 3, xp: 50 }),
    );

    act(() =>
      result.current.failed({ action: "tick", pathId: PATH_ID, stepId: "apprentice-ssrf" }),
    );

    expect(result.current.failure).toEqual({
      action: "tick",
      pathId: PATH_ID,
      stepId: "apprentice-ssrf",
    });
    expect(result.current.hud).toBeNull();
    expect(result.current.gain).toBeNull();
    expect(result.current.justId).toBeNull();

    act(() => result.current.clearFailure());
    expect(result.current.failure).toBeNull();
  });

  it("puts the new Streak count on the HUD when the Streak changed", () => {
    const { result } = setup();

    act(() =>
      result.current.ticked({
        pathId: PATH_ID,
        stepId: "apprentice-ssrf",
        stepNumber: 3,
        xp: 50,
        streakCurrent: 5,
      }),
    );

    expect(result.current.hud).toMatchObject({
      message: "Step 3 done",
      accent: "+50 XP",
      streakCurrent: 5,
    });
  });

  describe("Badge-unlock band", () => {
    const tick = (result: ReturnType<typeof setup>["result"], stepId = "apprentice-ssrf") =>
      act(() => result.current.ticked({ pathId: PATH_ID, stepId, stepNumber: 3, xp: 50 }));

    it("opens with the Badges the tick unlocked, in the order given", () => {
      const { result } = setup();
      tick(result);

      act(() =>
        result.current.badgesUnlocked({
          stepId: "apprentice-ssrf",
          badgeIds: ["chapter-ch-prove-it", "path-complete"],
        }),
      );

      expect(result.current.unlockedBadgeIds).toEqual(["chapter-ch-prove-it", "path-complete"]);
    });

    it("ignores an unlock for a Step that is no longer the latest tick", () => {
      const { result } = setup();
      tick(result, "apprentice-ssrf");
      tick(result, "apprentice-xxe");

      act(() =>
        result.current.badgesUnlocked({ stepId: "apprentice-ssrf", badgeIds: ["first-step"] }),
      );

      expect(result.current.unlockedBadgeIds).toEqual([]);
    });

    it("ignores an unlock that arrives after Undo or leaving Home", () => {
      const { result } = setup();
      tick(result);
      act(() => result.current.clearJust());

      act(() =>
        result.current.badgesUnlocked({ stepId: "apprentice-ssrf", badgeIds: ["first-step"] }),
      );

      expect(result.current.unlockedBadgeIds).toEqual([]);
    });

    it("stays open when the HUD times out", () => {
      const { result } = setup();
      tick(result);
      act(() =>
        result.current.badgesUnlocked({ stepId: "apprentice-ssrf", badgeIds: ["first-step"] }),
      );

      act(() => result.current.dismissHud());

      expect(result.current.hud).toBeNull();
      expect(result.current.unlockedBadgeIds).toEqual(["first-step"]);
    });

    it.each([
      [
        "ticking another Step",
        (r: ReturnType<typeof setup>["result"]) => tick(r, "apprentice-xxe"),
      ],
      [
        "unticking a Step",
        (r: ReturnType<typeof setup>["result"]) =>
          act(() =>
            r.current.unticked({
              pathId: PATH_ID,
              stepId: "apprentice-ssrf",
              stepNumber: 3,
              previousCompletedAt: "2026-11-20T10:00:00.000Z",
            }),
          ),
      ],
      [
        "Undo or leaving Home",
        (r: ReturnType<typeof setup>["result"]) => act(() => r.current.clearJust()),
      ],
      [
        "a failed save",
        (r: ReturnType<typeof setup>["result"]) =>
          act(() =>
            r.current.failed({ action: "tick", pathId: PATH_ID, stepId: "apprentice-ssrf" }),
          ),
      ],
    ])("closes on %s", (_name, close) => {
      const { result } = setup();
      tick(result);
      act(() =>
        result.current.badgesUnlocked({ stepId: "apprentice-ssrf", badgeIds: ["first-step"] }),
      );

      close(result);

      expect(result.current.unlockedBadgeIds).toEqual([]);
    });
  });

  describe("generalized notices (notify)", () => {
    it("shows a transient confirmation notice without Undo", () => {
      const { result } = setup();

      act(() => {
        result.current.notify({ message: "Timezone saved" });
      });

      expect(result.current.hud).toMatchObject({
        message: "Timezone saved",
      });
      expect(result.current.hud?.undo).toBeUndefined();
    });

    it("supports reversible notice with custom onUndo that skips onCommit", () => {
      const onUndo = vi.fn();
      const onCommit = vi.fn();
      const { result } = setup();

      act(() => {
        result.current.notify({
          message: "Resource removed",
          onUndo,
          onCommit,
        });
      });

      expect(result.current.hud?.message).toBe("Resource removed");
      expect(result.current.hud?.undo?.action).toBe("custom");

      act(() => {
        result.current.undoHud();
      });

      expect(onUndo).toHaveBeenCalledTimes(1);
      expect(onCommit).not.toHaveBeenCalled();
      expect(result.current.hud).toBeNull();
    });

    it("fires onCommit once when dismissed without Undo", () => {
      const onUndo = vi.fn();
      const onCommit = vi.fn();
      const { result } = setup();

      act(() => {
        result.current.notify({
          message: "Resource removed",
          onUndo,
          onCommit,
        });
      });

      act(() => {
        result.current.dismissHud();
      });

      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(onUndo).not.toHaveBeenCalled();
      expect(result.current.hud).toBeNull();

      // Calling dismissHud again is a no-op
      act(() => {
        result.current.dismissHud();
      });
      expect(onCommit).toHaveBeenCalledTimes(1);
    });

    it("flushes pending onCommit when replaced by another notice or on unmount", () => {
      const firstCommit = vi.fn();
      const secondCommit = vi.fn();
      const { result, unmount } = setup();

      act(() => {
        result.current.notify({
          message: "Resource 1 removed",
          onUndo: vi.fn(),
          onCommit: firstCommit,
        });
      });

      act(() => {
        result.current.notify({
          message: "Resource 2 removed",
          onUndo: vi.fn(),
          onCommit: secondCommit,
        });
      });

      expect(firstCommit).toHaveBeenCalledTimes(1);
      expect(secondCommit).not.toHaveBeenCalled();

      unmount();
      expect(secondCommit).toHaveBeenCalledTimes(1);
    });

    it("wires custom Undo and 5s commit expiry through CompletionHud", () => {
      const onUndo = vi.fn();
      const onCommit = vi.fn();
      const queryClient = createTestQueryClient();

      render(
        <QueryClientProvider client={queryClient}>
          <SessionFeedbackProvider>
            <NotifyTrigger onCommit={onCommit} onUndo={onUndo} />
            <CompletionHud />
          </SessionFeedbackProvider>
        </QueryClientProvider>,
      );

      fireEvent.click(screen.getByRole("button", { name: "Remove" }));
      expect(screen.getByRole("status")).toHaveTextContent("Resource removed");
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
      expect(onUndo).toHaveBeenCalledTimes(1);
      expect(onCommit).not.toHaveBeenCalled();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Remove" }));
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("wires notify actionLabel/onAction through CompletionHud and dismisses on click", () => {
      const onAction = vi.fn();
      const queryClient = createTestQueryClient();

      render(
        <QueryClientProvider client={queryClient}>
          <SessionFeedbackProvider>
            <ActionTrigger onAction={onAction} />
            <CompletionHud />
          </SessionFeedbackProvider>
        </QueryClientProvider>,
      );

      fireEvent.click(screen.getByRole("button", { name: "Trigger ready" }));
      expect(screen.getByRole("status")).toHaveTextContent("Draft Path ready: Kubernetes");
      fireEvent.click(screen.getByRole("button", { name: "Review" }));
      expect(onAction).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });
  });
});
