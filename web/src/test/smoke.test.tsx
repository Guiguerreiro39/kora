import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderAppRoutes, renderWithProviders } from "./render";

describe("Application Smoke Test", () => {
  it("renders the root application route at '/' and navigates to the active Path using renderAppRoutes", async () => {
    const { router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: { id: "test-user-1", name: "Test User", email: "test@example.com" },
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-appsec");
    });
    expect(await screen.findByText("Kora")).toBeInTheDocument();
  });

  it("renders arbitrary UI with renderWithProviders", async () => {
    await renderWithProviders(
      <div>
        <p>Isolated Test Component</p>
      </div>,
    );

    expect(screen.getByText("Isolated Test Component")).toBeInTheDocument();
  });
});
