import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { getGetApiV1PathsPathIdQueryKey } from "@/shared/api/generated/endpoints";
import type { PathProgressView } from "@/shared/api/generated/models/pathProgressView";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import {
  lastChapterOneStepFixture,
  lastStepOfPathFixture,
  progressFixture,
} from "@/test/fixtures/progress.fixture";
import { createTestQueryClient, renderAppRoutes } from "@/test/render";

const learner = { id: "u-1", name: "Learner", email: "learner@example.com" };
const PATH_ID = progressFixture.path.id;

async function renderPage(
  route: `/paths/${string}` | `/paths/${string}/plan`,
  initial: PathProgressView,
) {
  const server = installFakeProgressServer([initial]);
  const queryClient = createTestQueryClient();
  const view = await renderAppRoutes({ initialEntries: [route], user: learner, queryClient });
  return {
    ...view,
    server,
    queryClient,
    cached: () =>
      queryClient.getQueryData<PathProgressView>(getGetApiV1PathsPathIdQueryKey(initial.path.id)),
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

describe("Badge-unlock band on Path Today view", () => {
  it("opens at the top of Today after the last Chapter 1 Step", async () => {
    const view = await renderPage(`/paths/${PATH_ID}`, lastChapterOneStepFixture);

    await markComplete(view);

    expect(
      await screen.findByRole("heading", { level: 2, name: "Badge earned: Learn the attacks" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("All 5 Steps of Learn the attacks are done. Prove it is next."),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Prove it" })).toBeVisible();
    const band = screen.getByRole("region", { name: "Badges earned" });
    const main = screen.getByRole("main");
    expect(main.firstElementChild?.contains(band)).toBe(true);
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("stacks Chapter Complete and Path Complete when the final Step of the Path is completed", async () => {
    const view = await renderPage(`/paths/${PATH_ID}`, lastStepOfPathFixture);

    await markComplete(view);

    await waitFor(() =>
      expect(bandTitles()).toEqual(["Badge earned: Prove it", "Badge earned: Path Complete"]),
    );
    expect(screen.getByText("All 2 Steps of Prove it are done.")).toBeInTheDocument();
    expect(screen.getByText("Every Step in this Path is done.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Path complete" })).toBeVisible();
    expect(screen.getAllByRole("link", { name: "See Badges" })).toHaveLength(1);
  });

  it("stays away when the tick unlocks nothing", async () => {
    const view = await renderPage(`/paths/${PATH_ID}`, progressFixture);

    await view.user.click(await screen.findByRole("button", { name: "Skip quiz & mark complete" }));
    await waitFor(() => expect(view.queryClient.isMutating()).toBe(0));

    expect(bandTitles()).toEqual([]);
    expect(screen.queryByRole("link", { name: "See Badges" })).not.toBeInTheDocument();
  });

  it("navigates to Path-scoped /badges from See Badges", async () => {
    const view = await renderPage(`/paths/${PATH_ID}`, lastChapterOneStepFixture);
    await markComplete(view);

    await view.user.click(await screen.findByRole("link", { name: "See Badges" }));

    await waitFor(() =>
      expect(view.router.state.location.pathname).toBe(`/paths/${PATH_ID}/badges`),
    );
    expect(await screen.findByRole("heading", { level: 1, name: "Badges" })).toBeInTheDocument();
  });

  it("Undo removes the band and locks the Badge again", async () => {
    const view = await renderPage(`/paths/${PATH_ID}`, lastChapterOneStepFixture);
    await markComplete(view);
    await screen.findByText("Badge earned: Learn the attacks");
    expect(
      view.cached()?.badges.find((b) => b.id === "chapter-ch-learn-attacks")?.earnedAt,
    ).not.toBeNull();

    await view.user.click(within(screen.getByRole("status")).getByRole("button", { name: "Undo" }));

    await waitFor(() => expect(bandTitles()).toEqual([]));
    await waitFor(() => expect(view.queryClient.isMutating()).toBe(0));
    expect(
      view.cached()?.badges.find((b) => b.id === "chapter-ch-learn-attacks")?.earnedAt,
    ).toBeNull();
  });

  it("never shows the band when a tick that would unlock a Badge rolls back", async () => {
    const view = await renderPage(`/paths/${PATH_ID}`, lastChapterOneStepFixture);
    view.server.failNext("PUT");

    await view.user.click(await screen.findByRole("button", { name: "Mark complete" }));
    await waitFor(() => expect(view.queryClient.isMutating()).toBe(0));

    expect(await screen.findByRole("alert")).toHaveTextContent("Completion not saved.");
    expect(bandTitles()).toEqual([]);
    expect(
      view.cached()?.badges.find((b) => b.id === "chapter-ch-learn-attacks")?.earnedAt,
    ).toBeNull();
  });
});
