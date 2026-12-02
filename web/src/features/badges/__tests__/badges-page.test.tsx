import { screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import type { ProgressView } from "@/shared/api/generated/models/progressView";
import { emptyProgressFixture } from "@/test/fixtures/progress.fixture";
import { server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

const learner = { id: "u-1", name: "Learner", email: "learner@example.com" };

const PROGRESS_URLS = [
  "http://localhost:9999/api/v1/progress",
  "http://localhost:3000/api/v1/progress",
  "http://localhost:3001/api/v1/progress",
  "/api/v1/progress",
] as const;

function stubProgress(resolver: () => Response | Promise<Response>) {
  server.use(...PROGRESS_URLS.map((url) => http.get(url, resolver)));
}

function renderBadges() {
  return renderAppRoutes({ initialEntries: ["/badges"], user: learner });
}

describe("Badges page", () => {
  it("matches mockup 05: lede, Earned first, then Locked in file order, with live counts", async () => {
    await renderBadges();

    expect(await screen.findByRole("heading", { level: 1, name: "Badges" })).toBeInTheDocument();
    expect(screen.getByText("1 of 8 earned.")).toBeInTheDocument();

    const sections = screen.getAllByRole("heading", { level: 2 });
    expect(sections.map((heading) => heading.textContent)).toEqual(["Earned 1", "Locked 7"]);

    const earned = screen.getByRole("region", { name: "Earned 1" });
    expect(within(earned).getAllByRole("listitem")).toHaveLength(1);
    expect(within(earned).getByText("2 Nov 2026")).toBeInTheDocument();
    const locked = screen.getByRole("region", { name: "Locked 7" });
    expect(within(locked).getAllByRole("listitem")).toHaveLength(7);
    expect(earned.compareDocumentPosition(locked) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(within(nav).getByRole("link", { name: /badges/i })).toHaveTextContent("1/8");
    expect(within(nav).getByRole("link", { name: /badges/i })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("with none earned shows No Badges yet and still lists all eight Locked", async () => {
    stubProgress(() => HttpResponse.json(emptyProgressFixture satisfies ProgressView));
    await renderBadges();

    expect(await screen.findByText("No Badges yet")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Tick off your first Step to earn First Step. The locked list below shows what unlocks the rest.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("0 of 8 earned.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: /^Earned/ })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Locked 8" })).toBeInTheDocument();
    expect(screen.getByText("Unlocks when you complete your first Step.")).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: "Locked" })).toHaveLength(8);
    expect(screen.getByRole("link", { name: /badges/i })).toHaveTextContent("0/8");
  });

  it("offers a Reload when the progress request fails", async () => {
    stubProgress(() => HttpResponse.json({ error: "boom" }, { status: 500 }));
    await renderBadges();

    expect(await screen.findByRole("button", { name: "Reload" })).toBeInTheDocument();
  });
});
