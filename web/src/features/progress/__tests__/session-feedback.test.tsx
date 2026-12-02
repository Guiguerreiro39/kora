import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SessionFeedbackProvider,
  useSessionFeedback,
} from "@/features/progress/model/session-feedback";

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
  });

  it("shows the +N for 3 seconds and keeps the just row", () => {
    const { result } = setup();

    act(() => result.current.ticked({ stepId: "apprentice-ssrf", stepNumber: 9, xp: 50 }));

    expect(result.current.justId).toBe("apprentice-ssrf");
    expect(result.current.gain).toBe(50);
    expect(result.current.hud).toMatchObject({
      message: "Step 9 done",
      accent: "+50 XP",
      undo: { action: "untick", stepId: "apprentice-ssrf" },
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

    act(() => result.current.ticked({ stepId: "apprentice-ssrf", stepNumber: 9, xp: 50 }));
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    act(() => result.current.ticked({ stepId: "apprentice-xxe", stepNumber: 10, xp: 50 }));
    act(() => {
      vi.advanceTimersByTime(2999);
    });

    expect(result.current.gain).toBe(50);
    expect(result.current.justId).toBe("apprentice-xxe");
    expect(result.current.hud?.message).toBe("Step 10 done");
  });

  it("an untick clears the just row and offers Undo with the previous completedAt", () => {
    const { result } = setup();
    act(() => result.current.ticked({ stepId: "apprentice-ssrf", stepNumber: 9, xp: 50 }));

    act(() =>
      result.current.unticked({
        stepId: "apprentice-ssrf",
        stepNumber: 9,
        previousCompletedAt: "2026-11-19T08:30:00.000Z",
      }),
    );

    expect(result.current.justId).toBeNull();
    expect(result.current.gain).toBeNull();
    expect(result.current.hud).toMatchObject({
      message: "Step 9 unticked",
      undo: {
        action: "tick",
        stepId: "apprentice-ssrf",
        completedAt: "2026-11-19T08:30:00.000Z",
      },
    });
  });

  it("dismisses the HUD on demand", () => {
    const { result } = setup();
    act(() => result.current.ticked({ stepId: "apprentice-ssrf", stepNumber: 9, xp: 50 }));

    act(() => result.current.dismissHud());

    expect(result.current.hud).toBeNull();
  });

  it("a failure drops the HUD, the +N and the just row, and can be cleared", () => {
    const { result } = setup();
    act(() => result.current.ticked({ stepId: "apprentice-ssrf", stepNumber: 9, xp: 50 }));

    act(() => result.current.failed({ action: "tick", stepId: "apprentice-ssrf" }));

    expect(result.current.failure).toEqual({ action: "tick", stepId: "apprentice-ssrf" });
    expect(result.current.hud).toBeNull();
    expect(result.current.gain).toBeNull();
    expect(result.current.justId).toBeNull();

    act(() => result.current.clearFailure());
    expect(result.current.failure).toBeNull();
  });

  it("puts the new Streak count on the HUD when the Streak changed", () => {
    const { result } = setup();

    act(() =>
      result.current.ticked({ stepId: "apprentice-ssrf", stepNumber: 9, xp: 50, streakCurrent: 5 }),
    );

    expect(result.current.hud).toMatchObject({
      message: "Step 9 done",
      accent: "+50 XP",
      streakCurrent: 5,
    });
  });
});
