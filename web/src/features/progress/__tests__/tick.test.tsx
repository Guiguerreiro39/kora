import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getGetApiV1ProgressQueryKey } from "@/shared/api/generated/endpoints";
import type { ProgressView } from "@/shared/api/generated/models/progressView";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { progressFixture } from "@/test/fixtures/progress.fixture";
import { createTestQueryClient, renderAppRoutes } from "@/test/render";

const learner = { id: "u-1", name: "Learner", email: "learner@example.com" };
const SSRF = "Apprentice labs: SSRF";

async function renderPage(path: "/" | "/roadmap", initial: ProgressView = progressFixture) {
  const server = installFakeProgressServer(initial);
  const queryClient = createTestQueryClient();
  const view = await renderAppRoutes({ initialEntries: [path], user: learner, queryClient });
  const key = getGetApiV1ProgressQueryKey();
  return {
    ...view,
    server,
    queryClient,
    cached: () => queryClient.getQueryData<ProgressView>(key),
  };
}

async function settled(queryClient: ReturnType<typeof createTestQueryClient>) {
  await waitFor(() => expect(queryClient.isMutating()).toBe(0));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ticking a Step", () => {
  it("matches mockup 03 after Mark complete on Step 9", async () => {
    const { user, server, queryClient } = await renderPage("/");

    await user.click(await screen.findByRole("button", { name: "Mark complete" }));

    const just = screen.getByRole("checkbox", { name: `Untick “${SSRF}”` });
    expect(just).toBeChecked();
    expect(just.closest("li")).toHaveTextContent("+50 XP");
    expect(just.closest("li")).not.toHaveTextContent("Done");
    expect(screen.getByRole("heading", { name: "Apprentice labs: XXE injection" })).toBeVisible();
    expect(screen.getByText("Step 10 of 28")).toBeInTheDocument();

    const bar = screen.getByRole("progressbar", { name: "Phase 1 progress" });
    expect(bar).toHaveAttribute("aria-valuenow", "9");
    expect(bar).toHaveTextContent("9/28");
    expect(screen.getByText("18 left in phase 1")).toBeInTheDocument();

    const totals = screen.getByRole("complementary", { name: "Totals" });
    expect(totals).toHaveTextContent("450");
    expect(totals).toHaveTextContent("+50");
    expect(totals).toHaveTextContent("9/48");
    const xpCell = within(totals).getByText((_, element) => {
      return element?.tagName === "DD" && (element.textContent ?? "").includes("450");
    });
    expect(xpCell).toHaveClass("text-accent");

    const hud = screen.getByRole("status");
    expect(hud).toHaveTextContent("Step 9 done");
    expect(hud).toHaveTextContent("+50 XP");
    expect(within(hud).getByRole("button", { name: "Undo" })).toBeInTheDocument();
    expect(hud).toHaveTextContent("Streak 5 weeks");

    expect(within(totals).getByText("Streak").closest("dt")?.nextElementSibling).toHaveTextContent(
      "5 weeks",
    );
    expect(
      within(totals).getByText("Longest Streak").closest("dt")?.nextElementSibling,
    ).toHaveTextContent("5 weeks");
    expect(
      within(totals).getByRole("img", { name: "Last 12 weeks; 5 in a row, this week counted" }),
    ).toBeInTheDocument();
    expect(totals).toHaveTextContent("This week counts.");
    expect(totals).not.toHaveTextContent("Nothing ticked this week yet");

    const mobileStreak = screen.getByRole("heading", { name: "Streak 5 weeks" }).closest("section");
    expect(mobileStreak).toHaveTextContent(
      "This week counts. The next one starts Monday. Longest Streak: 5 weeks.",
    );

    await settled(queryClient);
    expect(server.calls).toEqual([{ method: "PUT", stepId: "apprentice-ssrf", body: {} }]);
    expect(screen.getByRole("checkbox", { name: `Untick “${SSRF}”` })).toBeChecked();
  });

  it("ignores a second Mark complete click so only Step 9 is ticked", async () => {
    const { user, server, queryClient, cached } = await renderPage("/");
    const button = await screen.findByRole("button", { name: "Mark complete" });

    await user.click(button);
    await user.click(button);

    expect(button).not.toBeDisabled();
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveFocus();
    await settled(queryClient);

    expect(server.calls).toEqual([{ method: "PUT", stepId: "apprentice-ssrf", body: {} }]);
    expect(cached()?.current?.stepId).toBe("apprentice-xxe");
    expect(cached()?.totals.done).toBe(9);
    expect(screen.getByRole("status")).toHaveTextContent("Step 9 done");
    expect(screen.getByRole("heading", { name: "Apprentice labs: XXE injection" })).toBeVisible();
  });

  it("ticks a Then row without moving the next Step and keeps focus on the box", async () => {
    const { user, queryClient } = await renderPage("/");

    await user.click(
      await screen.findByRole("checkbox", { name: /Tick off “Apprentice labs: XSS”/ }),
    );

    const box = screen.getByRole("checkbox", { name: "Untick “Apprentice labs: XSS”" });
    expect(box).toBeChecked();
    expect(box).toHaveFocus();
    expect(screen.getByRole("heading", { name: SSRF })).toBeVisible();
    await settled(queryClient);
    expect(screen.getByRole("progressbar", { name: "Phase 1 progress" })).toHaveAttribute(
      "aria-valuenow",
      "9",
    );
  });

  it("ticks out of order on the Roadmap and leaves the current Step alone", async () => {
    const { user, queryClient, cached } = await renderPage("/roadmap");

    await user.click(
      await screen.findByRole("checkbox", { name: /Tick off “Apprentice labs: CSRF”/ }),
    );
    await settled(queryClient);

    expect(cached()?.current?.stepId).toBe("apprentice-ssrf");
    expect(cached()?.totals.done).toBe(9);
    expect(screen.getByRole("checkbox", { name: /Untick “Apprentice labs: CSRF”/ })).toBeChecked();
  });

  it("shows server state after a reload", async () => {
    const { user, queryClient, unmount, server } = await renderPage("/");
    await user.click(await screen.findByRole("button", { name: "Mark complete" }));
    await settled(queryClient);
    unmount();

    await renderAppRoutes({
      initialEntries: ["/"],
      user: learner,
      queryClient: createTestQueryClient(),
    });

    expect(
      await screen.findByRole("heading", { name: "Apprentice labs: XXE injection" }),
    ).toBeVisible();
    expect(screen.getByRole("progressbar", { name: "Phase 1 progress" })).toHaveAttribute(
      "aria-valuenow",
      "9",
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(server.view().totals.xp).toBe(450);
  });
});

describe("undo", () => {
  it("sends DELETE and restores the exact prior view after a tick", async () => {
    const { user, server, queryClient, cached } = await renderPage("/");
    await screen.findByRole("button", { name: "Mark complete" });
    const before = structuredClone(cached());

    await user.click(screen.getByRole("button", { name: "Mark complete" }));
    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(cached()).toEqual(before);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await settled(queryClient);
    expect(server.calls.map((call) => `${call.method} ${call.stepId}`)).toEqual([
      "PUT apprentice-ssrf",
      "DELETE apprentice-ssrf",
    ]);
    expect(cached()).toEqual(before);
    expect(screen.getByRole("heading", { name: SSRF })).toBeVisible();
  });

  it("untick has no confirm, and Undo re-sends the original completedAt", async () => {
    const original = "2026-11-19T08:30:00.000Z";
    const initial: ProgressView = {
      ...progressFixture,
      phases: progressFixture.phases.map((phase) => ({
        ...phase,
        steps: phase.steps.map((step) =>
          step.id === "apprentice-path-traversal" ? { ...step, completedAt: original } : step,
        ),
      })),
    };
    const confirm = vi.fn();
    vi.stubGlobal("confirm", confirm);
    const { user, server, queryClient, cached } = await renderPage("/roadmap", initial);
    await screen.findByRole("checkbox", { name: /Untick “Apprentice labs: Path traversal”/ });
    const before = structuredClone(cached());

    await user.click(
      screen.getByRole("checkbox", { name: /Untick “Apprentice labs: Path traversal”/ }),
    );

    expect(confirm).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: /Tick off “Apprentice labs: Path traversal”/ }),
    ).not.toBeChecked();
    expect(screen.getByRole("status")).toHaveTextContent("Step 3 unticked");
    expect(cached()?.totals).toEqual({ ...progressFixture.totals, done: 7, xp: 350 });
    expect(cached()?.current?.stepId).toBe("apprentice-path-traversal");

    await user.click(screen.getByRole("button", { name: "Undo" }));
    await settled(queryClient);

    expect(server.calls).toEqual([
      { method: "DELETE", stepId: "apprentice-path-traversal", body: null },
      { method: "PUT", stepId: "apprentice-path-traversal", body: { completedAt: original } },
    ]);
    expect(cached()).toEqual(before);
  });

  it("serialises a fast Undo behind the pending tick so the server ends consistent", async () => {
    const { user, server, queryClient, cached } = await renderPage("/");
    await screen.findByRole("button", { name: "Mark complete" });
    const before = structuredClone(cached());
    const release = server.holdNext("PUT");

    await user.click(screen.getByRole("button", { name: "Mark complete" }));
    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(cached()).toEqual(before);
    await waitFor(() => expect(server.calls).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(server.calls.map((call) => call.method)).toEqual(["PUT"]);

    release();
    await settled(queryClient);

    expect(server.calls.map((call) => call.method)).toEqual(["PUT", "DELETE"]);
    expect(server.view()).toEqual(before);
    expect(cached()).toEqual(before);
    expect(screen.getByRole("heading", { name: SSRF })).toBeVisible();
  });
});

describe("concurrent saves", () => {
  it("converges on the server state when responses arrive out of order", async () => {
    const { user, server, queryClient, cached } = await renderPage("/roadmap");
    await screen.findByRole("checkbox", { name: /Tick off “Apprentice labs: SSRF”/ });
    const release = server.holdNext("PUT", { afterApply: true });

    await user.click(screen.getByRole("checkbox", { name: /Tick off “Apprentice labs: SSRF”/ }));
    await waitFor(() => expect(server.calls).toHaveLength(1));
    await user.click(screen.getByRole("checkbox", { name: /Tick off “Apprentice labs: CSRF”/ }));
    await waitFor(() => expect(server.calls).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve, 50));
    release();
    await settled(queryClient);

    await waitFor(() => expect(cached()).toEqual(server.view()));
    expect(cached()?.totals.done).toBe(10);
  });
});

describe("a failed save", () => {
  it("reverts the xp and bars, shows the strip, and Try again re-sends", async () => {
    const { user, server, queryClient, cached } = await renderPage("/");
    await screen.findByRole("button", { name: "Mark complete" });
    const before = structuredClone(cached());
    server.failNext("PUT");

    await user.click(screen.getByRole("button", { name: "Mark complete" }));
    await settled(queryClient);

    const strip = await screen.findByRole("alert");
    expect(strip).toHaveTextContent("Completion not saved.");
    expect(strip).toHaveTextContent("The Step is unticked again.");
    expect(cached()).toEqual(before);
    expect(screen.getByRole("heading", { name: SSRF })).toBeVisible();
    expect(screen.getByRole("progressbar", { name: "Phase 1 progress" })).toHaveAttribute(
      "aria-valuenow",
      "8",
    );
    expect(screen.getByRole("complementary", { name: "Totals" })).toHaveTextContent("400");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    await user.click(within(strip).getByRole("button", { name: "Try again" }));
    await settled(queryClient);

    expect(server.calls.map((call) => `${call.method} ${call.stepId}`)).toEqual([
      "PUT apprentice-ssrf",
      "PUT apprentice-ssrf",
    ]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Phase 1 progress" })).toHaveAttribute(
      "aria-valuenow",
      "9",
    );
    expect(screen.getByRole("status")).toHaveTextContent("Step 9 done");
  });

  it("does not roll back a different Step that was ticked meanwhile", async () => {
    const { user, server, queryClient, cached } = await renderPage("/roadmap");
    await screen.findByRole("checkbox", { name: /Tick off “Apprentice labs: SSRF”/ });
    const release = server.holdNext("PUT");
    server.failNext("PUT", "apprentice-ssrf");

    await user.click(screen.getByRole("checkbox", { name: /Tick off “Apprentice labs: SSRF”/ }));
    await user.click(screen.getByRole("checkbox", { name: /Tick off “Apprentice labs: CSRF”/ }));
    release();
    await settled(queryClient);

    expect(cached()?.totals.done).toBe(9);
    expect(cached()).toEqual(server.view());
  });
});
