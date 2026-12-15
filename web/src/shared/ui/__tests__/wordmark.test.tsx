import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { mockAuthSession } from "@/test/msw-server";
import { renderAppRoutes, renderWithProviders } from "@/test/render";
import { Wordmark } from "../wordmark";

describe("Wordmark", () => {
  it("renders the branching-path K emblem SVG with ink and accent tokens and links to /", async () => {
    await renderWithProviders(<Wordmark />);

    const link = screen.getByRole("link", { name: "Kora" });
    expect(link).toHaveAttribute("href", "/");
    expect(link).toHaveAttribute("data-slot", "wordmark");

    const svg = link.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("viewBox", "0 0 24 24");

    // 6 nodes (3 spine + 1 junction + 2 branches) and 4 line segments
    expect(svg?.querySelectorAll("circle").length).toBe(6);
    expect(svg?.querySelectorAll("line").length).toBe(4);
    expect(svg?.querySelector(".text-accent")).not.toBeNull();
  });

  it("supports asLink={false} without rendering an anchor element", async () => {
    await renderWithProviders(<Wordmark asLink={false} />);

    expect(screen.queryByRole("link", { name: "Kora" })).toBeNull();
    expect(screen.getByText("Kora")).toBeInTheDocument();
  });

  it("links cleanly to / from /login and /signup with no nested links", async () => {
    mockAuthSession(null);

    await renderAppRoutes({ initialEntries: ["/login"], user: null });
    const loginWordmark = screen.getByRole("link", { name: "Kora" });
    expect(loginWordmark).toHaveAttribute("href", "/");
    expect(loginWordmark.querySelector("a")).toBeNull();
    expect(loginWordmark.parentElement?.closest("a")).toBeNull();

    await renderAppRoutes({ initialEntries: ["/signup"], user: null });
    const signupWordmark = screen.getByRole("link", { name: "Kora" });
    expect(signupWordmark).toHaveAttribute("href", "/");
    expect(signupWordmark.querySelector("a")).toBeNull();
    expect(signupWordmark.parentElement?.closest("a")).toBeNull();
  });

  it("navigates to / when clicking Wordmark from inside the AppShell", async () => {
    const learner = { id: "u-1", name: "Learner", email: "learner@example.com" };
    installFakeProgressServer([]);

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/settings"],
      user: learner,
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/settings");
    });

    const wordmarkLink = screen.getByRole("link", { name: "Kora" });
    expect(wordmarkLink).toHaveAttribute("href", "/");
    expect(wordmarkLink.querySelector("a")).toBeNull();
    expect(wordmarkLink.parentElement?.closest("a")).toBeNull();

    await user.click(wordmarkLink);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
  });
});
