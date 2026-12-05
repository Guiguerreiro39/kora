import { screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { progressFixture, rustPathFixture } from "@/test/fixtures/progress.fixture";
import { honoErrorResponse, server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

const learner = {
  id: "u-original-intake-1",
  name: "Alice Learner",
  email: "alice@example.com",
  timezone: "UTC",
};

const completedIntake = {
  id: "intake-original-1",
  topic: "Rust systems",
  status: "completed" as const,
  draftPath: null,
  messages: [
    {
      id: "msg-o-0",
      role: "assistant" as const,
      content: "What is your background with Rust?",
      orderIndex: 0,
      createdAt: "2026-12-01T10:00:00.000Z",
    },
    {
      id: "msg-o-1",
      role: "user" as const,
      content: "I ship Go services and want Rust for systems work, 4 hours weekly.",
      orderIndex: 1,
      createdAt: "2026-12-01T10:01:00.000Z",
    },
  ],
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:05:00.000Z",
};

function registerIntake(handler: Parameters<typeof http.get>[1]) {
  for (const base of [
    "http://localhost:9999",
    "http://localhost:3000",
    "http://localhost:3001",
    "",
  ]) {
    server.use(http.get(`${base}/api/v1/intakes/:intakeId`, handler));
  }
}

describe("Original Intake on a started Path", () => {
  it("links a Path with an intakeId to its read-only Original Intake", async () => {
    installFakeProgressServer([
      progressFixture,
      { ...rustPathFixture, path: { ...rustPathFixture.path, intakeId: completedIntake.id } },
    ]);
    registerIntake(async ({ params }) =>
      params.intakeId === completedIntake.id
        ? HttpResponse.json(completedIntake)
        : honoErrorResponse(404, "NOT_FOUND", "Intake not found"),
    );

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/paths/path-rust"],
      user: learner,
    });

    await user.click(await screen.findByRole("link", { name: /original intake/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust/intake");
    });
    expect(
      await screen.findByText("I ship Go services and want Rust for systems work, 4 hours weekly."),
    ).toBeInTheDocument();
    expect(screen.getByText("What is your background with Rust?")).toBeInTheDocument();
    expect(screen.getByText(/read-only/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/your reply/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^send$/i })).not.toBeInTheDocument();
  });

  it("does not offer Original Intake on Paths without an intakeId", async () => {
    installFakeProgressServer([progressFixture]);

    await renderAppRoutes({ initialEntries: ["/paths/path-appsec"], user: learner });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();
    const pathViews = screen.getByRole("navigation", { name: "Path views" });
    expect(within(pathViews).getByRole("link", { name: /badges/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /original intake/i })).not.toBeInTheDocument();
  });

  it("renders a 300ms-delayed layout-matched static skeleton while Original Intake is loading", async () => {
    let resolveFetch: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      resolveFetch = resolve;
    });

    installFakeProgressServer([
      progressFixture,
      { ...rustPathFixture, path: { ...rustPathFixture.path, intakeId: completedIntake.id } },
    ]);
    registerIntake(async () => {
      await gate;
      return HttpResponse.json(completedIntake);
    });

    const { container } = await renderAppRoutes({
      initialEntries: ["/paths/path-rust/intake"],
      user: learner,
    });

    // Under 300ms: no plain loading text and no skeleton flicker
    expect(screen.queryByText(/loading original intake…/i)).not.toBeInTheDocument();
    expect(container.querySelector('[data-slot="skeleton-region"]')).toBeNull();

    // After 300ms: static skeleton region renders
    const skeletonStatus = await screen.findByText(
      "Loading Original Intake",
      {},
      { timeout: 1000 },
    );
    const region = skeletonStatus.closest('[data-slot="skeleton-region"]');
    expect(region).not.toBeNull();
    expect(region).toHaveAttribute("aria-busy", "true");
    expect(container.querySelectorAll('[data-slot="skeleton-bar"]').length).toBeGreaterThan(0);

    // Resolving swaps skeleton for read-only transcript
    resolveFetch();
    expect(
      await screen.findByText("I ship Go services and want Rust for systems work, 4 hours weekly."),
    ).toBeInTheDocument();
    expect(container.querySelector('[data-slot="skeleton-region"]')).toBeNull();
  });
});
