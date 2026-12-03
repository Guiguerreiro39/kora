import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SessionFeedbackProvider,
  useSessionFeedback,
} from "@/features/progress/model/session-feedback";

const PATH_ID = "path-appsec";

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
});
