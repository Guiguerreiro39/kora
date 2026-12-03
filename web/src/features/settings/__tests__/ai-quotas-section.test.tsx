import { screen } from "@testing-library/react";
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
            limit: 40,
            remaining: 34,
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
    expect(screen.getByText("6/40")).toBeInTheDocument();
    expect(screen.getByText("Draft Path generations")).toBeInTheDocument();
    expect(screen.getByText("2/10")).toBeInTheDocument();
    expect(screen.getByText("Quiz generations")).toBeInTheDocument();
    expect(screen.getByText("0/30")).toBeInTheDocument();
  });
});
