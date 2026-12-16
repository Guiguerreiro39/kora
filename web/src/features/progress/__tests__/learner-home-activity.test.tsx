import { screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import type { HomeView } from "@/shared/api/generated/models/homeView";
import type { QuizAttemptResult } from "@/shared/api/generated/models/quizAttemptResult";
import type { QuizView } from "@/shared/api/generated/models/quizView";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import {
  defaultHomeFixture,
  emptyProgressFixture,
  progressFixture,
  rustPathFixture,
} from "@/test/fixtures/progress.fixture";
import { server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

const BASES = [
  "http://localhost:9999",
  "http://localhost:3000",
  "http://localhost:3001",
  "",
] as const;

function stubHome(home: HomeView) {
  server.use(
    ...BASES.map((base) => http.get(`${base}/api/v1/home`, () => HttpResponse.json(home))),
  );
}

const ada = {
  id: "u-ada",
  name: "Ada Lovelace",
  email: "ada@example.com",
  timezone: "UTC",
};

describe("Home Recent activity timeline", () => {
  it("renders all 4 activity kinds below Your Paths with Learner-timezone timestamps and direct links", async () => {
    const homeWithActivity: HomeView = {
      ...defaultHomeFixture,
      recentActivity: [
        {
          kind: "completed_step",
          pathId: "path-appsec",
          pathTitle: "Application Security",
          stepId: "apprentice-sql-injection",
          stepTitle: "Apprentice labs: SQL injection",
          method: "quiz",
          xp: 50,
          // 2026-12-05T02:30:00Z -> 4 Dec, 21:30 in America/New_York (UTC-5)
          occurredAt: "2026-12-05T02:30:00.000Z",
        },
        {
          kind: "earned_badge",
          pathId: "path-appsec",
          pathTitle: "Application Security",
          badgeId: "first-step",
          badgeTitle: "First Step",
          occurredAt: "2026-12-05T02:30:00.000Z",
        },
        {
          kind: "completed_step",
          pathId: "path-rust",
          pathTitle: "Rust Systems",
          stepId: "rust-echo-server",
          stepTitle: "Build an Async TCP Echo Server",
          method: "manual",
          xp: 100,
          occurredAt: "2026-12-04T15:15:00.000Z",
        },
        {
          kind: "updated_note",
          pathId: "path-appsec",
          pathTitle: "Application Security",
          stepId: "apprentice-ssrf",
          stepTitle: "Apprentice labs: SSRF",
          occurredAt: "2026-12-03T18:45:00.000Z",
        },
        {
          kind: "failed_quiz",
          pathId: "path-appsec",
          pathTitle: "Application Security",
          stepId: "apprentice-ssrf",
          stepTitle: "Apprentice labs: SSRF",
          scorePercent: 60,
          occurredAt: "2026-12-03T17:00:00.000Z",
        },
      ],
    };
    stubHome(homeWithActivity);

    await renderAppRoutes({
      initialEntries: ["/"],
      user: { ...ada, timezone: "America/New_York" },
    });

    const pathsRegion = await screen.findByRole("region", { name: "Your Paths" });
    const activityRegion = screen.getByRole("region", { name: "Recent activity" });

    // Recent activity renders below Your Paths in DOM order
    expect(
      pathsRegion.compareDocumentPosition(activityRegion) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const rows = within(activityRegion).getAllByRole("link");
    expect(rows).toHaveLength(5);

    // Row 1: Passed Quiz +50 XP -> Step link, America/New_York timestamp
    expect(rows[0]).toHaveAttribute("href", "/paths/path-appsec/steps/apprentice-sql-injection");
    expect(rows[0]).toHaveTextContent("Apprentice labs: SQL injection");
    expect(rows[0]).toHaveTextContent("Passed Quiz");
    expect(rows[0]).toHaveTextContent("+50 XP");
    expect(rows[0]).toHaveTextContent("Application Security");
    expect(rows[0]).toHaveTextContent("4 Dec, 21:30");

    // Row 2: Earned Badge -> Badges link
    expect(rows[1]).toHaveAttribute("href", "/paths/path-appsec/badges");
    expect(rows[1]).toHaveTextContent("First Step");
    expect(rows[1]).toHaveTextContent("Earned Badge");
    expect(rows[1]).toHaveTextContent("Application Security");

    // Row 3: Manual completion -> Completed Step +100 XP -> Step link
    expect(rows[2]).toHaveAttribute("href", "/paths/path-rust/steps/rust-echo-server");
    expect(rows[2]).toHaveTextContent("Build an Async TCP Echo Server");
    expect(rows[2]).toHaveTextContent("Completed Step");
    expect(rows[2]).toHaveTextContent("+100 XP");
    expect(rows[2]).toHaveTextContent("Rust Systems");
    expect(rows[2]).toHaveTextContent("4 Dec, 10:15");

    // Row 4: Updated Note -> Step Notes link
    expect(rows[3]).toHaveAttribute("href", "/paths/path-appsec/steps/apprentice-ssrf?tab=notes");
    expect(rows[3]).toHaveTextContent("Apprentice labs: SSRF");
    expect(rows[3]).toHaveTextContent("Updated Note");
    expect(rows[3]).toHaveTextContent("Application Security");

    // Row 5: Failed Quiz -> Step link with scorePercent
    expect(rows[4]).toHaveAttribute("href", "/paths/path-appsec/steps/apprentice-ssrf");
    expect(rows[4]).toHaveTextContent("Apprentice labs: SSRF");
    expect(rows[4]).toHaveTextContent("Quiz attempt (60%)");
    expect(rows[4]).toHaveTextContent("Application Security");
  });

  it("hides the Recent activity section cleanly when there is no activity on active Paths", async () => {
    installFakeProgressServer([emptyProgressFixture]);

    await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    await screen.findByRole("region", { name: "Your Paths" });
    expect(screen.queryByRole("region", { name: "Recent activity" })).not.toBeInTheDocument();
  });

  it("invalidates Home cache on Note autosave so returning to / shows the Updated Note row", async () => {
    installFakeProgressServer([emptyProgressFixture]);

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    // Initially empty -> no Recent activity section
    const continueRegion = await screen.findByRole("region", { name: "Continue studying" });
    expect(screen.queryByRole("region", { name: "Recent activity" })).not.toBeInTheDocument();

    // Jump to the first Step and write a Note
    await user.click(within(continueRegion).getByRole("link", { name: "Continue Step" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(
        "/paths/path-appsec/steps/apprentice-sql-injection",
      );
    });

    const notesTabs = await screen.findAllByRole("tab", { name: /^Notes$/i });
    await user.click(notesTabs[0] as HTMLElement);
    const noteEditors = await screen.findAllByRole("textbox");
    const noteEditor =
      noteEditors.find((el) => el.getAttribute("aria-label")?.toLowerCase().includes("note")) ??
      noteEditors[0];
    expect(noteEditor).toBeDefined();
    await user.type(noteEditor as HTMLElement, "Always bind query parameters.");

    // Wait for autosave to settle
    await waitFor(
      () => {
        expect(screen.getAllByText(/Saved/i).length).toBeGreaterThan(0);
      },
      { timeout: 2500 },
    );

    // Return to Home -> Recent activity must now show Updated Note
    const sidebarNav = screen.getByRole("navigation", { name: "Paths" });
    await user.click(within(sidebarNav).getByRole("link", { name: /^Home$/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });

    const activityRegion = await screen.findByRole("region", { name: "Recent activity" });
    expect(within(activityRegion).getByText("Updated Note")).toBeInTheDocument();
    expect(within(activityRegion).getByText("Apprentice labs: SQL injection")).toBeInTheDocument();
  });

  it("invalidates Home cache on Step Completion and Undo", async () => {
    installFakeProgressServer([rustPathFixture]);

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    const continueRegion = await screen.findByRole("region", { name: "Continue studying" });
    await user.click(within(continueRegion).getByRole("link", { name: "Open Path" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust");
    });

    // Mark manual Step complete
    await user.click(await screen.findByRole("button", { name: "Mark complete" }));
    await screen.findByRole("heading", { level: 1, name: "Path complete" });

    // Navigate to Home -> Completed Step appears
    const sidebarNav = screen.getByRole("navigation", { name: "Paths" });
    await user.click(within(sidebarNav).getByRole("link", { name: /^Home$/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });

    const activityRegion = await screen.findByRole("region", { name: "Recent activity" });
    expect(within(activityRegion).getByText("Build an Async TCP Echo Server")).toBeInTheDocument();
    expect(within(activityRegion).getByText("Completed Step")).toBeInTheDocument();

    // Go back to Path Plan and untick the manual Step
    await user.click(
      within(screen.getByRole("region", { name: "Your Paths" })).getByRole("link", {
        name: /Rust Systems/i,
      }),
    );
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust");
    });
    const planLink = await screen.findByRole("link", { name: "Path" });
    await user.click(planLink);
    const untickBox = await screen.findByRole("checkbox", {
      name: /Untick .*Build an Async TCP Echo Server/i,
    });
    await user.click(untickBox);
    await waitFor(() => {
      expect(untickBox).not.toBeChecked();
    });

    // Return to Home -> Completed Step is gone from Recent activity
    await user.click(within(sidebarNav).getByRole("link", { name: /^Home$/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });

    const updatedActivity = await screen.findByRole("region", { name: "Recent activity" });
    expect(
      within(updatedActivity).queryByText("Build an Async TCP Echo Server"),
    ).not.toBeInTheDocument();
  });

  it("invalidates Home cache on both failed and passed Quiz submissions without duplicating passed quizzes", async () => {
    const fake = installFakeProgressServer([progressFixture]);

    const quizFixture: QuizView = {
      id: "quiz-ssrf-1",
      stepId: "apprentice-ssrf",
      version: 1,
      createdAt: "2026-12-05T09:00:00.000Z",
      questions: [
        {
          prompt: "What does SSRF allow an attacker to coerce?",
          selectionMode: "single",
          options: ["Internal backend requests", "Browser localStorage reads"],
        },
      ],
      latestAttempt: null,
    };

    server.use(
      ...BASES.flatMap((base) => [
        http.get(`${base}/api/v1/paths/:pathId/steps/:stepId/quiz`, () =>
          HttpResponse.json(quizFixture),
        ),
        http.post(
          `${base}/api/v1/paths/:pathId/steps/:stepId/quiz/attempts`,
          async ({ request }) => {
            const body = (await request.json()) as { answers: number[][] };
            const selected = body.answers[0]?.[0];
            const passed = selected === 0;
            if (!passed) {
              fake.recordFailedQuizAttempt("apprentice-ssrf", 0, "2026-12-05T10:00:00.000Z");
              const failResult: QuizAttemptResult = {
                attemptId: "attempt-fail-1",
                quizId: quizFixture.id,
                version: 1,
                scorePercent: 0,
                passed: false,
                practice: false,
                correctCount: 0,
                totalQuestions: 1,
                results: [
                  {
                    questionIndex: 0,
                    selectedIndices: body.answers[0] ?? [],
                    correctIndices: [0],
                    isCorrect: false,
                    explanation: "SSRF tricks the server into making internal requests.",
                  },
                ],
                completion: null,
              };
              return HttpResponse.json(failResult);
            }

            const completion = fake.recordQuizCompletion("path-appsec", "apprentice-ssrf");
            const passResult: QuizAttemptResult = {
              attemptId: "attempt-pass-1",
              quizId: quizFixture.id,
              version: 1,
              scorePercent: 100,
              passed: true,
              practice: false,
              correctCount: 1,
              totalQuestions: 1,
              results: [
                {
                  questionIndex: 0,
                  selectedIndices: [0],
                  correctIndices: [0],
                  isCorrect: true,
                  explanation: "SSRF tricks the server into making internal requests.",
                },
              ],
              completion,
            };
            return HttpResponse.json(passResult);
          },
        ),
      ]),
    );

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    // Jump into SSRF Quiz step
    const continueRegion = await screen.findByRole("region", { name: "Continue studying" });
    await user.click(within(continueRegion).getByRole("link", { name: "Continue Step" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-appsec/steps/apprentice-ssrf");
    });

    // 1. Fail the Quiz
    await user.click(await screen.findByRole("button", { name: "Take Quiz" }));
    const failDialog = await screen.findByRole("dialog");
    const failGroup = await within(failDialog).findByRole("group");
    const failInputs = [...failGroup.querySelectorAll<HTMLInputElement>("input")];
    await user.click(failInputs[1] as HTMLInputElement);
    await user.click(within(failDialog).getByRole("button", { name: "Submit answers" }));
    await within(failDialog).findByText(/^0%$/);

    // Close Quiz sheet and return to Home -> Failed Quiz attempt appears
    await user.click(within(failDialog).getByRole("button", { name: "Close Quiz" }));
    const sidebarNav = screen.getByRole("navigation", { name: "Paths" });
    await user.click(within(sidebarNav).getByRole("link", { name: /^Home$/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });

    const activityAfterFail = await screen.findByRole("region", { name: "Recent activity" });
    // 2. Return to SSRF Step via the failed activity row and Pass the Quiz
    const failedRow = within(activityAfterFail)
      .getAllByRole("link")
      .find((link) => link.textContent?.includes("Quiz attempt (0%)"));
    expect(failedRow).toBeDefined();
    expect(failedRow).toHaveTextContent("Apprentice labs: SSRF");
    expect(failedRow).toHaveTextContent("Quiz attempt (0%)");
    await user.click(failedRow as HTMLElement);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-appsec/steps/apprentice-ssrf");
    });

    await user.click(await screen.findByRole("button", { name: "Take Quiz" }));
    const passDialog = await screen.findByRole("dialog");
    const passGroup = await within(passDialog).findByRole("group");
    const passInputs = [...passGroup.querySelectorAll<HTMLInputElement>("input")];
    await user.click(passInputs[0] as HTMLInputElement);
    await user.click(within(passDialog).getByRole("button", { name: "Submit answers" }));
    await within(passDialog).findByText(/^100%$/);

    await user.click(within(passDialog).getByRole("button", { name: "Close Quiz" }));
    await user.click(within(sidebarNav).getByRole("link", { name: /^Home$/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });

    const activityAfterPass = await screen.findByRole("region", { name: "Recent activity" });
    const ssrfPassedRows = within(activityAfterPass)
      .getAllByRole("link")
      .filter(
        (link) =>
          link.textContent?.includes("Apprentice labs: SSRF") &&
          link.textContent?.includes("Passed Quiz"),
      );
    expect(ssrfPassedRows).toHaveLength(1);
    expect(ssrfPassedRows[0]).toHaveTextContent("+50 XP");
  });
});
