import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderAppRoutes } from "@/test/render";

describe("app shell navigation", () => {
  it("renders three destinations with counts from the progress MSW handler", async () => {
    await renderAppRoutes({
      initialEntries: ["/"],
      user: { id: "u-1", name: "Learner", email: "learner@example.com" },
    });

    const home = await screen.findByRole("link", { name: /home/i });
    const roadmap = await screen.findByRole("link", { name: /roadmap/i });
    const badges = await screen.findByRole("link", { name: /badges/i });

    expect(home).toBeInTheDocument();

    await waitFor(() => {
      expect(roadmap).toHaveTextContent("8/48");
    });
    await waitFor(() => {
      expect(badges).toHaveTextContent("1/8");
    });

    await waitFor(() => {
      expect(screen.getByText("400 XP")).toBeInTheDocument();
    });
  });
});
