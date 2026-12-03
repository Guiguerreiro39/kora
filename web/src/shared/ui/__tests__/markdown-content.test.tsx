import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkdownContent } from "@/shared/ui/markdown-content";

describe("MarkdownContent", () => {
  it("renders headings, paragraphs, inline formatting, lists, blockquotes, and fenced code blocks", () => {
    const markdown = [
      "## Learning objectives",
      "",
      "Understand **parameterized queries**, *bind values*, and `UNION SELECT` payloads.",
      "",
      "- Escape nothing manually when placeholders exist",
      "- Validate allowlisted identifiers",
      "",
      "1. Reproduce the flaw",
      "2. Patch the query builder",
      "",
      "> Data must stay separate from SQL syntax.",
      "",
      "```sql",
      "SELECT id FROM users WHERE email = $1;",
      "```",
    ].join("\n");

    const { container } = render(<MarkdownContent content={markdown} />);

    expect(
      screen.getByRole("heading", { level: 3, name: "Learning objectives" }),
    ).toBeInTheDocument();
    expect(container.querySelector("strong")).toHaveTextContent("parameterized queries");
    expect(container.querySelector("em")).toHaveTextContent("bind values");
    expect(container.querySelector("p code")).toHaveTextContent("UNION SELECT");
    expect(container.querySelectorAll("ul li")).toHaveLength(2);
    expect(container.querySelectorAll("ol li")).toHaveLength(2);
    expect(container.querySelector("blockquote")).toHaveTextContent(
      "Data must stay separate from SQL syntax.",
    );
    expect(container.querySelector("pre code")).toHaveTextContent(
      "SELECT id FROM users WHERE email = $1;",
    );
  });

  it("renders safe https links in a new tab and neutralizes XSS HTML and dangerous URL schemes", () => {
    const hostile = [
      "Read [PortSwigger](https://portswigger.net/web-security/sql-injection) carefully.",
      "",
      "Ignore [bad js](javascript:alert(1)) and [bad data](data:text/html,<script>alert(1)</script>).",
      "",
      '<script>window.__xss = true;</script><img src="x" onerror="window.__xss = true" />',
    ].join("\n");

    const { container } = render(<MarkdownContent content={hostile} />);

    const safeLink = screen.getByRole("link", { name: /PortSwigger/i });
    expect(safeLink).toHaveAttribute("href", "https://portswigger.net/web-security/sql-injection");
    expect(safeLink).toHaveAttribute("target", "_blank");
    expect(safeLink).toHaveAttribute("rel", "noopener noreferrer");

    // Dangerous schemes must never become clickable links
    expect(screen.queryByRole("link", { name: /bad js/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /bad data/i })).not.toBeInTheDocument();
    expect(screen.getByText(/bad js/)).toBeInTheDocument();

    // Raw HTML tags must never be injected into DOM
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
  });
});
