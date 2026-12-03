import { screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { emptyProgressFixture, progressFixture } from "@/test/fixtures/progress.fixture";
import { server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

const learner = { id: "u-1", name: "Learner", email: "learner@example.com" };

const PATH_DETAIL_URLS = [
  `http://localhost:9999/api/v1/paths/${progressFixture.path.id}`,
  `http://localhost:3000/api/v1/paths/${progressFixture.path.id}`,
  `http://localhost:3001/api/v1/paths/${progressFixture.path.id}`,
  `/api/v1/paths/${progressFixture.path.id}`,
] as const;

function renderBadges() {
  return renderAppRoutes({
    initialEntries: [`/paths/${progressFixture.path.id}/badges`],
    user: learner,
  });
}

describe("Badges page", () => {
  it("lists Earned first, then Locked deterministic per-Path Badges with live counts", async () => {
    await renderBadges();

    expect(await screen.findByRole("heading", { level: 1, name: "Badges" })).toBeInTheDocument();
    expect(screen.getByText("1 of 4 earned in Application Security.")).toBeInTheDocument();

    const sections = screen.getAllByRole("heading", { level: 2 });
    expect(sections.map((heading) => heading.textContent)).toEqual(["Earned 1", "Locked 3"]);

    const earned = screen.getByRole("region", { name: "Earned 1" });
    expect(within(earned).getAllByRole("listitem")).toHaveLength(1);
    expect(within(earned).getByText("2 Nov 2026")).toBeInTheDocument();
    const locked = screen.getByRole("region", { name: "Locked 3" });
    expect(within(locked).getAllByRole("listitem")).toHaveLength(3);
    expect(earned.compareDocumentPosition(locked) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const tabsNav = screen.getByRole("navigation", { name: "Path views" });
    expect(within(tabsNav).getByRole("link", { name: /badges/i })).toHaveTextContent("1/4");
    expect(within(tabsNav).getByRole("link", { name: /badges/i })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("with none earned shows No Badges yet and still lists all Locked Badges", async () => {
    installFakeProgressServer([emptyProgressFixture]);
    await renderBadges();

    expect(await screen.findByText("No Badges yet")).toBeInTheDocument();
    expect(screen.getByText("0 of 4 earned in Application Security.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: /^Earned/ })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Locked 4" })).toBeInTheDocument();
    expect(screen.getByText("Unlocks when you complete your first Step.")).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: "Locked" })).toHaveLength(4);
    const tabsNav = screen.getByRole("navigation", { name: "Path views" });
    expect(within(tabsNav).getByRole("link", { name: /badges/i })).toHaveTextContent("0/4");
  });

  it("offers a Reload when the Path request fails", async () => {
    server.use(
      ...PATH_DETAIL_URLS.map((url) =>
        http.get(url, () => HttpResponse.json({ error: "boom" }, { status: 500 })),
      ),
    );
    await renderBadges();

    expect(await screen.findByRole("button", { name: "Reload" })).toBeInTheDocument();
  });
});
