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
  brief: null,
  draftPath: null,
  generationStatus: "idle" as const,
  generationAttempts: 0,
  generationError: null,
  generationStartedAt: null,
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

  it("renders a clean error state with a Back to Path link when Original Intake fails to load", async () => {
    installFakeProgressServer([
      progressFixture,
      { ...rustPathFixture, path: { ...rustPathFixture.path, intakeId: completedIntake.id } },
    ]);
    registerIntake(async () => honoErrorResponse(404, "NOT_FOUND", "Intake not found"));

    await renderAppRoutes({
      initialEntries: ["/paths/path-rust/intake"],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: /could not load original intake/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/intake not found/i);
    expect(screen.getByRole("link", { name: /back to path/i })).toHaveAttribute(
      "href",
      "/paths/path-rust",
    );
  });

  it("uses Today's two-column layout with natural page transcript flow and a sticky right rail for prompt, status, created, messages, and persisted Intake Brief", async () => {
    const intakeWithBrief = {
      id: "intake-original-opts",
      topic: "I want to improve my japanese",
      status: "completed" as const,
      brief: {
        experience: "Intermediate",
        pace: "5–8h",
        focus: "Hands-on",
        goal: "Hold everyday conversations and pass JLPT N3",
        currentBaseline: "Know hiragana, katakana, and basic N4 grammar",
        inScope: ["Listening comprehension", "Conversation drills"],
        outOfScope: ["Classical kanji calligraphy"],
        constraints: ["No paid textbooks"],
        preferredFormats: ["Audio dialogs", "Short drills"],
        readyToGenerate: true,
      },
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "msg-opt-0",
          role: "assistant" as const,
          content: "Let's build a Path to help you improve your Japanese.",
          orderIndex: 0,
          createdAt: "2026-12-01T10:00:00.000Z",
        },
        {
          id: "msg-opt-1",
          role: "user" as const,
          content: "I want to focus on listening comprehension and everyday conversation.",
          orderIndex: 1,
          createdAt: "2026-12-01T10:01:00.000Z",
        },
        {
          id: "msg-opt-2",
          role: "assistant" as const,
          content: "What concrete outcome do you want to reach by the end of this Path?",
          orderIndex: 2,
          createdAt: "2026-12-01T10:02:00.000Z",
        },
      ],
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-01T10:05:00.000Z",
    };

    installFakeProgressServer([
      progressFixture,
      { ...rustPathFixture, path: { ...rustPathFixture.path, intakeId: intakeWithBrief.id } },
    ]);
    registerIntake(async () => HttpResponse.json(intakeWithBrief));

    const { container } = await renderAppRoutes({
      initialEntries: ["/paths/path-rust/intake"],
      user: learner,
    });

    const summary = await screen.findByRole("complementary", { name: /intake context summary/i });
    expect(summary).toHaveClass("wide:sticky", "wide:w-[var(--ledger)]");
    expect(within(summary).getByText("Original prompt")).toBeInTheDocument();
    expect(within(summary).getByText("I want to improve my japanese")).toBeInTheDocument();
    expect(within(summary).getByText("Status")).toBeInTheDocument();
    expect(within(summary).getByText("Started")).toBeInTheDocument();
    expect(within(summary).getByText("Created")).toBeInTheDocument();
    expect(within(summary).getByText("Dec 1, 2026")).toBeInTheDocument();
    expect(within(summary).getByText("Messages")).toBeInTheDocument();
    expect(within(summary).getByText("3")).toBeInTheDocument();

    const briefSection = within(summary).getByRole("region", { name: "Intake Brief" });
    expect(within(briefSection).getByText("Experience")).toBeInTheDocument();
    expect(within(briefSection).getByText("Intermediate")).toBeInTheDocument();
    expect(within(briefSection).getByText("Weekly pace")).toBeInTheDocument();
    expect(within(briefSection).getByText("5–8h")).toBeInTheDocument();
    expect(within(briefSection).getByText("Learning focus")).toBeInTheDocument();
    expect(within(briefSection).getByText("Hands-on")).toBeInTheDocument();
    expect(
      within(briefSection).getByText("Hold everyday conversations and pass JLPT N3"),
    ).toBeInTheDocument();
    expect(within(briefSection).getByText("Listening comprehension")).toBeInTheDocument();
    expect(within(briefSection).getByText("Ready")).toBeInTheDocument();

    const layoutGrid = container.querySelector('[data-slot="original-intake-layout"]');
    expect(layoutGrid).not.toBeNull();
    expect(layoutGrid).toHaveClass(
      "wide:grid-cols-[minmax(0,var(--column))_var(--ledger)]",
      "wide:gap-x-12",
    );

    const transcript = container.querySelector('[data-slot="original-intake-transcript"]');
    expect(transcript).not.toBeNull();
    expect(
      within(transcript as HTMLElement).getByText("Conversation transcript"),
    ).toBeInTheDocument();
    expect(within(transcript as HTMLElement).getByText("3 messages")).toBeInTheDocument();
    expect(
      within(transcript as HTMLElement).queryByText("Step 1 preferences"),
    ).not.toBeInTheDocument();

    // Natural page scrolling: no fixed 60dvh inner scroll box and no overflow-y-auto container
    expect(transcript?.querySelector('[data-slot="intake-message-scroll"]')).toBeNull();
    const naturalFlow = transcript?.querySelector('[data-slot="intake-message-flow"]');
    expect(naturalFlow).not.toBeNull();
    expect(naturalFlow?.className).not.toContain("60dvh");
    expect(naturalFlow?.className).not.toContain("overflow-y-auto");

    // Glossary-compliant subtitle and numeric-only font-mono on Weekly pace
    expect(
      screen.getByText(
        "Your topic, Intake Brief, and conversation as captured before this Path started.",
      ),
    ).toBeInTheDocument();
    expect(within(briefSection).getByText("5–8h")).toHaveClass("font-mono");
  });

  it("does not apply font-mono to free-form prose in IntakeBriefPanel pace", async () => {
    const prosePaceIntake = {
      ...completedIntake,
      id: "intake-prose-pace",
      brief: {
        experience: "Beginner",
        pace: "Evenings when I have energy",
        focus: "Balanced",
        goal: "Learn Rust",
        currentBaseline: null,
        inScope: [],
        outOfScope: [],
        constraints: [],
        preferredFormats: [],
        readyToGenerate: false,
      },
    };

    installFakeProgressServer([
      progressFixture,
      { ...rustPathFixture, path: { ...rustPathFixture.path, intakeId: prosePaceIntake.id } },
    ]);
    registerIntake(async () => HttpResponse.json(prosePaceIntake));

    await renderAppRoutes({
      initialEntries: ["/paths/path-rust/intake"],
      user: learner,
    });

    const paceValue = await screen.findByText("Evenings when I have energy");
    expect(paceValue).not.toHaveClass("font-mono");
  });
});
