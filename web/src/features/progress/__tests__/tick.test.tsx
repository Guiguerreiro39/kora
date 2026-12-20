import { act, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyTick } from "@/features/progress/model/optimistic";
import {
  getGetApiV1PathsPathIdQueryKey,
  getGetApiV1PathsPathIdStepsStepIdQueryKey,
} from "@/shared/api/generated/endpoints";
import type { PathProgressView } from "@/shared/api/generated/models/pathProgressView";
import type { StepDetailView } from "@/shared/api/generated/models/stepDetailView";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { progressFixture, rustPathFixture } from "@/test/fixtures/progress.fixture";
import { server as mswServer } from "@/test/msw-server";
import { createTestQueryClient, renderAppRoutes } from "@/test/render";

const learner = { id: "u-1", name: "Learner", email: "learner@example.com" };
const PATH_ID = progressFixture.path.id;
const SSRF = "Apprentice labs: SSRF";

async function renderPage(
  route: `/paths/${string}` | `/paths/${string}/plan`,
  initial: PathProgressView = progressFixture,
) {
  const server = installFakeProgressServer([initial]);
  const queryClient = createTestQueryClient();
  const view = await renderAppRoutes({ initialEntries: [route], user: learner, queryClient });
  const key = getGetApiV1PathsPathIdQueryKey(initial.path.id);
  return {
    ...view,
    server,
    queryClient,
    cached: () => queryClient.getQueryData<PathProgressView>(key),
  };
}

async function settled(queryClient: ReturnType<typeof createTestQueryClient>) {
  await waitFor(() => expect(queryClient.isMutating()).toBe(0));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("completing a Step", () => {
  it("optimistically updates Path XP, global XP, Streak, HUD, and advances Next Step on quiz override", async () => {
    const { user, server, queryClient } = await renderPage(`/paths/${PATH_ID}`);

    await user.click(await screen.findByRole("button", { name: "Skip quiz & mark complete" }));

    const just = screen.getByRole("checkbox", { name: `Untick “${SSRF}”` });
    expect(just).toBeChecked();
    expect(just.closest("li")).toHaveTextContent("+50 XP");
    expect(screen.getByRole("heading", { name: "Apprentice labs: XXE injection" })).toBeVisible();
    expect(screen.getByText("Step 4 of 5")).toBeInTheDocument();

    const bar = screen.getByRole("progressbar", { name: "Learn the attacks progress" });
    expect(bar).toHaveAttribute("aria-valuenow", "3");
    expect(bar).toHaveTextContent("3/5");

    const totals = screen.getByRole("complementary", { name: "Totals" });
    expect(totals).toHaveTextContent("150");
    expect(totals).toHaveTextContent("+50");
    expect(totals).toHaveTextContent("3/7");

    const hud = screen.getByRole("status");
    expect(hud).toHaveTextContent("Step 3 done");
    expect(hud).toHaveTextContent("+50 XP");
    expect(hud).toHaveTextContent("Streak 5 weeks");
    expect(within(hud).getByRole("button", { name: "Undo" })).toBeInTheDocument();

    await settled(queryClient);
    expect(server.calls).toEqual([
      { method: "PUT", stepId: "apprentice-ssrf", body: { override: true } },
    ]);
    expect(screen.getByRole("checkbox", { name: `Untick “${SSRF}”` })).toBeChecked();

    // Sidebar Path count & global XP also sync after settlement
    await waitFor(() => {
      const pathsNav = screen.getByRole("navigation", { name: "Paths" });
      expect(
        within(pathsNav).getByRole("link", { name: /Application Security/i }),
      ).toHaveTextContent("3/7");
      expect(
        within(screen.getByLabelText("Global totals")).getByText("150 XP"),
      ).toBeInTheDocument();
    });
  });

  it("ignores a second completion click during the guard window", async () => {
    const { user, server, queryClient, cached } = await renderPage(`/paths/${PATH_ID}`);
    const button = await screen.findByRole("button", { name: "Skip quiz & mark complete" });

    await user.click(button);
    await user.click(button);

    expect(button).toHaveAttribute("aria-disabled", "true");
    await settled(queryClient);

    expect(server.calls).toEqual([
      { method: "PUT", stepId: "apprentice-ssrf", body: { override: true } },
    ]);
    expect(cached()?.current?.stepId).toBe("apprentice-xxe");
    expect(cached()?.totals.done).toBe(3);
  });

  it("ticks an unlocked manual Step directly on the Path outline while keeping locked future Steps uncheckable", async () => {
    const { user, server, queryClient, cached } = await renderPage(
      `/paths/${rustPathFixture.path.id}/plan`,
      rustPathFixture,
    );

    await user.click(
      await screen.findByRole("checkbox", { name: /Tick off “Build an Async TCP Echo Server”/ }),
    );
    await settled(queryClient);

    expect(server.calls).toEqual([{ method: "PUT", stepId: "rust-echo-server", body: {} }]);
    expect(cached()?.current).toBeNull();
    expect(cached()?.totals.done).toBe(2);
    expect(
      screen.getByRole("checkbox", { name: /Untick “Build an Async TCP Echo Server”/ }),
    ).toBeChecked();
  });
});

describe("undo", () => {
  it("sends DELETE and restores the exact prior view after an override completion", async () => {
    const { user, server, queryClient, cached } = await renderPage(`/paths/${PATH_ID}`);
    await screen.findByRole("button", { name: "Skip quiz & mark complete" });
    const before = structuredClone(cached());

    await user.click(screen.getByRole("button", { name: "Skip quiz & mark complete" }));
    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(cached()).toEqual(before);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await settled(queryClient);
    expect(server.calls.map((call) => `${call.method} ${call.stepId}`)).toEqual([
      "PUT apprentice-ssrf",
      "DELETE apprentice-ssrf",
    ]);
    expect(cached()).toEqual(before);
  });

  it("untick has no confirm, and Undo re-sends the original completedAt with override for overridden Steps", async () => {
    const original = "2026-11-19T12:00:00.000Z";
    const confirm = vi.fn();
    vi.stubGlobal("confirm", confirm);
    const { user, server, queryClient, cached } = await renderPage(`/paths/${PATH_ID}/plan`);
    await screen.findByRole("checkbox", { name: /Untick “Apprentice labs: Authentication”/ });
    const before = structuredClone(cached());

    await user.click(
      screen.getByRole("checkbox", { name: /Untick “Apprentice labs: Authentication”/ }),
    );

    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Step 2 unticked");
    expect(cached()?.totals.done).toBe(1);
    expect(cached()?.current?.stepId).toBe("apprentice-authentication");

    await user.click(screen.getByRole("button", { name: "Undo" }));
    await settled(queryClient);

    expect(server.calls).toEqual([
      { method: "DELETE", stepId: "apprentice-authentication", body: null },
      {
        method: "PUT",
        stepId: "apprentice-authentication",
        body: { completedAt: original, override: true },
      },
    ]);
    expect(cached()).toEqual(before);
  });
});

describe("a failed save", () => {
  it("reverts XP and bars, shows the error strip, and Try again re-sends", async () => {
    const { user, server, queryClient, cached } = await renderPage(`/paths/${PATH_ID}`);
    await screen.findByRole("button", { name: "Skip quiz & mark complete" });
    const before = structuredClone(cached());
    server.failNext("PUT");

    await user.click(screen.getByRole("button", { name: "Skip quiz & mark complete" }));
    await settled(queryClient);

    const strip = await screen.findByRole("alert");
    expect(strip).toHaveTextContent("Completion not saved.");
    expect(cached()).toEqual(before);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    await user.click(within(strip).getByRole("button", { name: "Try again" }));
    await settled(queryClient);

    expect(server.calls.map((call) => `${call.method} ${call.stepId}`)).toEqual([
      "PUT apprentice-ssrf",
      "PUT apprentice-ssrf",
    ]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Step 3 done");
  });

  it("does not overwrite PathProgressView with a stale out-of-order response from concurrent ticks", async () => {
    const initial = structuredClone(progressFixture);
    // Make step 3 (apprentice-ssrf) and step 4 (apprentice-xxe) manual so both can be ticked rapidly
    const ch0 = initial.chapters[0];
    if (ch0) {
      for (const s of ch0.steps) {
        if (s.id === "apprentice-ssrf" || s.id === "apprentice-xxe") {
          s.completionMode = "manual";
        }
      }
    }

    const server = installFakeProgressServer([initial]);
    const queryClient = createTestQueryClient();
    const pathKey = getGetApiV1PathsPathIdQueryKey(initial.path.id);

    let releaseFirst!: () => void;
    let releaseSecond!: () => void;
    let firstViewSnapshot!: PathProgressView;
    let secondViewSnapshot!: PathProgressView;
    let currentServerView = structuredClone(initial);

    mswServer.use(
      http.put("*/api/v1/completions/:stepId", async ({ params }) => {
        const stepId = String(params.stepId);
        const nowIso = new Date().toISOString();
        currentServerView = applyTick(currentServerView, stepId, nowIso, "UTC", false);
        const snapshot = structuredClone(currentServerView);

        if (stepId === "apprentice-ssrf") {
          firstViewSnapshot = snapshot;
          await new Promise<void>((resolve) => {
            releaseFirst = resolve;
          });
          return HttpResponse.json({
            view: firstViewSnapshot,
            xpDelta: 50,
            newlyEarnedBadgeIds: [],
            streakChanged: false,
          });
        }

        secondViewSnapshot = snapshot;
        await new Promise<void>((resolve) => {
          releaseSecond = resolve;
        });
        return HttpResponse.json({
          view: secondViewSnapshot,
          xpDelta: 50,
          newlyEarnedBadgeIds: [],
          streakChanged: false,
        });
      }),
      http.get(`*/api/v1/paths/${initial.path.id}`, () => HttpResponse.json(currentServerView)),
    );

    const view = await renderAppRoutes({
      initialEntries: [`/paths/${initial.path.id}/plan`],
      user: learner,
      queryClient,
    });

    await view.user.click(
      await screen.findByRole("checkbox", { name: /Tick off “Apprentice labs: SSRF”/ }),
    );
    await view.user.click(
      await screen.findByRole("checkbox", { name: /Tick off “Apprentice labs: XXE injection”/ }),
    );

    // Resolve Step 4 FIRST, then Step 3 (out-of-order response arrival!)
    await act(async () => {
      releaseSecond();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    await act(async () => {
      releaseFirst();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });

    await settled(queryClient);

    // Step 4 MUST remain completed (stale firstViewSnapshot must NOT have reverted it)
    const finalView = queryClient.getQueryData<PathProgressView>(pathKey);
    const step4 = finalView?.chapters[0]?.steps.find((s) => s.id === "apprentice-xxe");
    expect(step4?.completedAt).not.toBeNull();
    expect(server.calls).toHaveLength(0);
  });

  it("rolls back StepDetailView immediately when its mutation fails while another step mutation is still in flight", async () => {
    const initial = structuredClone(progressFixture);
    const ch0 = initial.chapters[0];
    if (ch0) {
      for (const s of ch0.steps) {
        if (s.id === "apprentice-ssrf" || s.id === "apprentice-xxe") {
          s.completionMode = "manual";
        }
      }
    }

    installFakeProgressServer([initial]);
    const queryClient = createTestQueryClient();
    const step3DetailKey = getGetApiV1PathsPathIdStepsStepIdQueryKey(
      initial.path.id,
      "apprentice-ssrf",
    );

    // Seed StepDetailView cache for step 3 (incomplete)
    const ssrfStep = initial.chapters[0]?.steps.find((s) => s.id === "apprentice-ssrf");
    if (ssrfStep && ch0) {
      queryClient.setQueryData<StepDetailView>(step3DetailKey, {
        path: initial.path,
        chapter: {
          id: ch0.id,
          number: ch0.number,
          totalChapters: initial.chapters.length,
          title: ch0.title,
          description: ch0.description,
          done: ch0.done,
          total: ch0.total,
          lockState: ch0.lockState,
          prerequisiteChapterIds: ch0.prerequisiteChapterIds,
          prerequisites: [],
        },
        step: structuredClone(ssrfStep),
        studyGuideMarkdown: null,
        studyGuideGeneratedAt: null,
        previousStep: null,
        nextStep: null,
        chapterTransition: null,
      });
    }

    let failStep3!: () => void;
    let releaseStep4!: () => void;

    mswServer.use(
      http.put("*/api/v1/completions/:stepId", async ({ params }) => {
        const stepId = String(params.stepId);
        if (stepId === "apprentice-ssrf") {
          await new Promise<void>((resolve) => {
            failStep3 = resolve;
          });
          return HttpResponse.json(
            { error: { code: "INTERNAL", message: "boom" } },
            { status: 500 },
          );
        }
        await new Promise<void>((resolve) => {
          releaseStep4 = resolve;
        });
        return HttpResponse.json(
          { error: { code: "STEP_LOCKED", message: "locked" } },
          { status: 409 },
        );
      }),
    );

    const view = await renderAppRoutes({
      initialEntries: [`/paths/${initial.path.id}/plan`],
      user: learner,
      queryClient,
    });

    await view.user.click(
      await screen.findByRole("checkbox", { name: /Tick off “Apprentice labs: SSRF”/ }),
    );
    await view.user.click(
      await screen.findByRole("checkbox", { name: /Tick off “Apprentice labs: XXE injection”/ }),
    );

    // Step 3 fails while Step 4 is still in flight
    await act(async () => {
      failStep3();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    // Step 3's StepDetailView cache must ALREADY be rolled back even while Step 4 is pending!
    expect(queryClient.getQueryData<StepDetailView>(step3DetailKey)?.step.completedAt).toBeNull();

    await act(async () => {
      releaseStep4();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await settled(queryClient);
  });
});
