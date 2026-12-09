import { screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

const learner = {
  id: "u-quota-settings-1",
  name: "Alice Learner",
  email: "alice@example.com",
  timezone: "UTC",
};

describe("Settings AI Quotas section", () => {
  it("displays current per-operation AI quota usage and limits on /settings", async () => {
    const quotaHandler = () =>
      HttpResponse.json({
        windowMinutes: 1440,
        quotas: [
          {
            operation: "intake_chat",
            label: "Intake chat turns",
            used: 6,
            limit: 60,
            remaining: 54,
            resetAt: "2026-12-04T19:00:00.000Z",
          },
          {
            operation: "draft_path",
            label: "Draft Path generations",
            used: 2,
            limit: 10,
            remaining: 8,
            resetAt: "2026-12-04T19:00:00.000Z",
          },
          {
            operation: "quiz_generate",
            label: "Quiz generations",
            used: 0,
            limit: 30,
            remaining: 30,
            resetAt: null,
          },
          {
            operation: "chapter_summary",
            label: "Chapter Summaries",
            used: 1,
            limit: 20,
            remaining: 19,
            resetAt: "2026-12-04T19:00:00.000Z",
          },
          {
            operation: "study_guide",
            label: "Study Guides",
            used: 3,
            limit: 30,
            remaining: 27,
            resetAt: "2026-12-04T19:00:00.000Z",
          },
          {
            operation: "step_tutor",
            label: "Tutor messages",
            used: 12,
            limit: 100,
            remaining: 88,
            resetAt: "2026-12-04T19:00:00.000Z",
          },
        ],
      });

    server.use(
      http.get("http://localhost:9999/api/v1/ai/quotas", quotaHandler),
      http.get("http://localhost:3000/api/v1/ai/quotas", quotaHandler),
      http.get("http://localhost:3001/api/v1/ai/quotas", quotaHandler),
      http.get("/api/v1/ai/quotas", quotaHandler),
    );

    await renderAppRoutes({
      initialEntries: ["/settings"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: /ai usage/i })).toBeInTheDocument();
    expect(await screen.findByText("Intake chat turns")).toBeInTheDocument();
    expect(screen.getByText("6/60")).toBeInTheDocument();
    expect(screen.getByText("Draft Path generations")).toBeInTheDocument();
    expect(screen.getByText("2/10")).toBeInTheDocument();
    expect(screen.getByText("Quiz generations")).toBeInTheDocument();
    expect(screen.getByText("0/30")).toBeInTheDocument();
    expect(screen.getByText("Chapter Summaries")).toBeInTheDocument();
    expect(screen.getByText("1/20")).toBeInTheDocument();
    expect(screen.getByText("Study Guides")).toBeInTheDocument();
    expect(screen.getByText("3/30")).toBeInTheDocument();
    expect(screen.getByText("Tutor messages")).toBeInTheDocument();
    expect(screen.getByText("12/100")).toBeInTheDocument();
  });

  it("renders a 300ms-delayed static skeleton while AI usage quotas are loading", async () => {
    let releaseQuotas!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseQuotas = resolve;
    });

    const slowQuotaHandler = async () => {
      await gate;
      return HttpResponse.json({
        windowMinutes: 1440,
        quotas: [
          {
            operation: "intake_chat",
            label: "Intake chat turns",
            used: 3,
            limit: 60,
            remaining: 57,
            resetAt: null,
          },
        ],
      });
    };

    server.use(http.get("*/api/v1/ai/quotas", slowQuotaHandler));

    await renderAppRoutes({
      initialEntries: ["/settings"],
      user: learner,
    });

    const section = (await screen.findByRole("heading", { name: /ai usage/i })).closest("section");
    if (!section) {
      throw new Error("Expected AI usage section");
    }

    // Suppressed under 300ms so fast loads never flicker
    expect(within(section).queryByText(/loading ai usage/i)).toBeNull();
    expect(section.querySelector('[data-slot="skeleton-region"]')).toBeNull();

    // Appears as a static SkeletonRegion after 300ms
    await waitFor(
      () => {
        const region = section.querySelector('[data-slot="skeleton-region"]');
        expect(region).not.toBeNull();
        expect(region).toHaveAttribute("aria-busy", "true");
      },
      { timeout: 1000 },
    );
    expect(section.querySelectorAll('[data-slot="skeleton-bar"]').length).toBeGreaterThanOrEqual(4);
    expect(within(section).getByText("Loading AI usage…")).toBeInTheDocument();

    releaseQuotas();

    expect(await within(section).findByText("Intake chat turns")).toBeInTheDocument();
    expect(section.querySelector('[data-slot="skeleton-region"]')).toBeNull();
  });
});
