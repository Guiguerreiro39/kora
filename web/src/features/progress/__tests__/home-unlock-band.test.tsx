import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { getGetApiV1ProgressQueryKey } from "@/shared/api/generated/endpoints";
import type { ProgressView } from "@/shared/api/generated/models/progressView";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import {
  lastPhaseOneStepFixture,
  lastPhaseTwoStepFixture,
  lastStepOfRoadmapFixture,
  progressFixture,
} from "@/test/fixtures/progress.fixture";
import { createTestQueryClient, renderAppRoutes } from "@/test/render";

const learner = { id: "u-1", name: "Learner", email: "learner@example.com" };

async function renderPage(path: "/" | "/roadmap", initial: ProgressView) {
  const server = installFakeProgressServer(initial);
  const queryClient = createTestQueryClient();
  const view = await renderAppRoutes({ initialEntries: [path], user: learner, queryClient });
  return {
    ...view,
    server,
    queryClient,
    cached: () => queryClient.getQueryData<ProgressView>(getGetApiV1ProgressQueryKey()),
  };
}

async function markComplete(view: Awaited<ReturnType<typeof renderPage>>) {
  await view.user.click(await screen.findByRole("button", { name: "Mark complete" }));
  await waitFor(() => expect(view.queryClient.isMutating()).toBe(0));
}

const bandTitles = () =>
  screen
    .queryAllByRole("heading", { level: 2 })
    .map((heading) => heading.textContent)
    .filter((text) => text?.startsWith("Badge earned"));

describe("Badge-unlock band on Home", () => {
  it("opens at the top of Home after the last Phase 1 Step, matching mockup 04", async () => {
    const view = await renderPage("/", lastPhaseOneStepFixture);

    await markComplete(view);

    expect(
      await screen.findByRole("heading", { level: 2, name: "Badge earned: Learned the attacks" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("All 28 Steps of phase 1 are done. Phase 2 is next."),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Prove it" })).toBeVisible();
    const band = screen.getByRole("region", { name: "Badges earned" });
    const main = screen.getByRole("main");
    expect(main.firstElementChild?.contains(band)).toBe(true);
    expect(within(screen.getByRole("status")).queryByText(/Badge earned/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("does not carry the ticked Phase 1 Step into Phase 2's Home", async () => {
    const view = await renderPage("/", lastPhaseOneStepFixture);

    await markComplete(view);

    await screen.findByRole("heading", { level: 1, name: "Prove it" });
    expect(screen.queryByText("Tell your manager you want security work")).not.toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Phase 2 progress" })).toHaveAttribute(
      "aria-valuenow",
      "0",
    );
  });

  it("stacks both Badges in file order when one tick unlocks two", async () => {
    const view = await renderPage("/", lastPhaseTwoStepFixture);

    await markComplete(view);

    await waitFor(() =>
      expect(bandTitles()).toEqual(["Badge earned: Proved it", "Badge earned: BSCP passed"]),
    );
    expect(
      screen.getByText("All 9 Steps of phase 2 are done. Phase 3 is next."),
    ).toBeInTheDocument();
    expect(screen.getByText("“Pass the BSCP exam” is done.")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "See Badges" })).toHaveLength(1);
  });

  it("opens on the Roadmap complete Home too", async () => {
    const view = await renderPage("/", lastStepOfRoadmapFixture);

    await markComplete(view);

    expect(await screen.findByText("Badge earned: Kept going")).toBeInTheDocument();
    expect(screen.getByText("All 3 Steps of phase 4 are done.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Roadmap complete" })).toBeVisible();
  });

  it("stays away when the tick unlocks nothing", async () => {
    const view = await renderPage("/", progressFixture);

    await markComplete(view);

    expect(bandTitles()).toEqual([]);
    expect(screen.queryByRole("link", { name: "See Badges" })).not.toBeInTheDocument();
  });

  it("goes to /badges from See Badges", async () => {
    const view = await renderPage("/", lastPhaseOneStepFixture);
    await markComplete(view);

    await view.user.click(await screen.findByRole("link", { name: "See Badges" }));

    await waitFor(() => expect(view.router.state.location.pathname).toBe("/badges"));
    expect(await screen.findByRole("heading", { level: 1, name: "Badges" })).toBeInTheDocument();
  });

  it("closes when another Step is ticked", async () => {
    const view = await renderPage("/", lastPhaseOneStepFixture);
    await markComplete(view);
    await screen.findByText("Badge earned: Learned the attacks");

    await view.user.click(
      await screen.findByRole("checkbox", { name: "Tick off “Do the mystery labs”" }),
    );

    await waitFor(() => expect(bandTitles()).toEqual([]));
  });

  it("closes when the Learner leaves Home, and is not back on return", async () => {
    const view = await renderPage("/", lastPhaseOneStepFixture);
    await markComplete(view);
    await screen.findByText("Badge earned: Learned the attacks");

    await view.user.click(
      within(screen.getByRole("navigation", { name: "Primary" })).getByRole("link", {
        name: /^Roadmap/,
      }),
    );
    await screen.findByRole("heading", { level: 1, name: "Roadmap" });
    await view.user.click(
      within(screen.getByRole("navigation", { name: "Primary" })).getByRole("link", {
        name: /^Home/,
      }),
    );

    await screen.findByRole("heading", { level: 1, name: "Prove it" });
    expect(bandTitles()).toEqual([]);
  });

  it("Undo removes the band and locks the Badge again", async () => {
    const view = await renderPage("/", lastPhaseOneStepFixture);
    await markComplete(view);
    await screen.findByText("Badge earned: Learned the attacks");
    expect(
      view.cached()?.badges.find((b) => b.id === "learned-the-attacks")?.earnedAt,
    ).not.toBeNull();

    await view.user.click(within(screen.getByRole("status")).getByRole("button", { name: "Undo" }));

    await waitFor(() => expect(bandTitles()).toEqual([]));
    await waitFor(() => expect(view.queryClient.isMutating()).toBe(0));
    expect(view.cached()?.badges.find((b) => b.id === "learned-the-attacks")?.earnedAt).toBeNull();
    expect(bandTitles()).toEqual([]);
  });

  it("does not open if Undo comes before the tick's response", async () => {
    const view = await renderPage("/", lastPhaseOneStepFixture);
    const release = view.server.holdNext("PUT", { afterApply: true });

    await view.user.click(await screen.findByRole("button", { name: "Mark complete" }));
    await view.user.click(
      within(await screen.findByRole("status")).getByRole("button", { name: "Undo" }),
    );
    release();
    await waitFor(() => expect(view.queryClient.isMutating()).toBe(0));

    expect(bandTitles()).toEqual([]);
    expect(view.cached()?.badges.find((b) => b.id === "learned-the-attacks")?.earnedAt).toBeNull();
  });

  it("does not open the band after a Roadmap tick that earns a Badge, even once Home is opened", async () => {
    const view = await renderPage("/roadmap", lastPhaseOneStepFixture);

    await view.user.click(
      await screen.findByRole("checkbox", {
        name: "Tick off “Tell your manager you want security work”",
      }),
    );
    await waitFor(() => expect(view.queryClient.isMutating()).toBe(0));
    expect(
      view.cached()?.badges.find((b) => b.id === "learned-the-attacks")?.earnedAt,
    ).not.toBeNull();

    await view.user.click(
      within(screen.getByRole("navigation", { name: "Primary" })).getByRole("link", {
        name: /^Home/,
      }),
    );

    await screen.findByRole("heading", { level: 1, name: "Prove it" });
    expect(bandTitles()).toEqual([]);
  });

  it("never shows the band when a tick that would unlock a Badge rolls back", async () => {
    const view = await renderPage("/", lastPhaseOneStepFixture);
    view.server.failNext("PUT");

    await view.user.click(await screen.findByRole("button", { name: "Mark complete" }));
    await waitFor(() => expect(view.queryClient.isMutating()).toBe(0));

    expect(await screen.findByRole("alert")).toHaveTextContent("Completion not saved.");
    expect(bandTitles()).toEqual([]);
    expect(view.cached()?.badges.find((b) => b.id === "learned-the-attacks")?.earnedAt).toBeNull();
  });
});
