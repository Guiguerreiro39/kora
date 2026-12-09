import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getGetApiV1PathsPathIdQueryKey } from "@/shared/api/generated/endpoints";
import type { PathProgressView } from "@/shared/api/generated/models/pathProgressView";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { progressFixture, rustPathFixture } from "@/test/fixtures/progress.fixture";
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
});
