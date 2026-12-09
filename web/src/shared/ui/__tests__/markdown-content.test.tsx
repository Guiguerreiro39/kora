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

  it("renders distinct heading levels, nested mixed lists, task items, horizontal rules, and code language labels", () => {
    const markdown = [
      "# Threat Modeling",
      "",
      "## Scope",
      "",
      "### Assets",
      "",
      "- Primary services",
      "  - Auth gateway",
      "    1. Token issuer",
      "    2. Session store",
      "  * API workers",
      "- [x] Document trust boundaries",
      "- [ ] Review rate limits",
      "",
      "---",
      "",
      "~~~typescript",
      "const query = db.select().from(users);",
      "~~~",
    ].join("\n");

    const { container } = render(<MarkdownContent content={markdown} />);

    const h1Rendered = screen.getByRole("heading", { name: "Threat Modeling" });
    const h2Rendered = screen.getByRole("heading", { name: "Scope" });
    const h3Rendered = screen.getByRole("heading", { level: 4, name: "Assets" });
    expect(h1Rendered).toHaveClass("text-lg", "border-b");
    expect(h2Rendered).toHaveClass("text-base");
    expect(h3Rendered).toHaveClass("text-sm");

    // Nested ul inside top-level ul, and ol nested inside child ul
    expect(container.querySelectorAll("ul > li ul > li")).toHaveLength(2);
    expect(container.querySelectorAll("ul > li ul > li ol > li")).toHaveLength(2);
    expect(screen.getByText("Completed:")).toBeInTheDocument();
    expect(screen.getByText("Incomplete:")).toBeInTheDocument();
    expect(container.querySelector("hr")).toHaveClass("border-rule");
    expect(screen.getByText("typescript")).toBeInTheDocument();
    expect(container.querySelector("pre code")).toHaveTextContent(
      "const query = db.select().from(users);",
    );
  });

  it("handles line breaks, multi-paragraph blockquotes, snake_case identifiers, nested emphasis, escapes, and balanced link URLs", () => {
    const markdown = [
      "First line of note",
      "Second line of note",
      "",
      "Check user_id and created_at with _italic_, **bold with *nested* italic**, ***both***, ~~old~~, and \\*literal\\*.",
      "",
      "Use ``code with `tick` inside`` and [Wiki (**SQL**)](https://en.wikipedia.org/wiki/SQL_(lang)) or <https://owasp.org>.",
      "",
      "> First quote paragraph.",
      ">",
      "> - Quoted list item",
    ].join("\n");

    const { container } = render(<MarkdownContent content={markdown} />);

    expect(container.querySelectorAll("p br")).toHaveLength(1);
    expect(screen.getByText(/user_id and created_at/)).toBeInTheDocument();

    const emTexts = Array.from(container.querySelectorAll("em")).map((el) => el.textContent);
    expect(emTexts).toEqual(["italic", "nested", "both"]);
    expect(container.querySelector("del")).toHaveTextContent("old");
    expect(screen.getByText(/\*literal\*/)).toBeInTheDocument();
    expect(container.querySelector("code")).toHaveTextContent("code with `tick` inside");

    const wikiLink = screen.getByRole("link", { name: /Wiki.*SQL/ });
    expect(wikiLink).toHaveTextContent("Wiki (SQL)");
    expect(wikiLink).toHaveAttribute("href", "https://en.wikipedia.org/wiki/SQL_(lang)");
    expect(wikiLink.querySelector("strong")).toHaveTextContent("SQL");

    const autoLink = screen.getByRole("link", { name: "https://owasp.org" });
    expect(autoLink).toHaveAttribute("href", "https://owasp.org");

    const blockquote = container.querySelector("blockquote");
    expect(blockquote?.querySelector("p")).toHaveTextContent("First quote paragraph.");
    expect(blockquote?.querySelector("ul li")).toHaveTextContent("Quoted list item");
  });

  it("renders GFM pipe tables with alignment, inline formatting, and hairline borders", () => {
    const markdown = [
      "| Primitive | Default | Notes |",
      "| :--- | :---: | ---: |",
      "| `Study Brief` | Always shown | **2–4** sentences |",
      "| `Study Guide` | On demand | Escaped \\| pipe |",
    ].join("\n");

    const { container } = render(<MarkdownContent content={markdown} />);

    const table = screen.getByRole("table");
    expect(table).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Primitive" })).toHaveClass("text-left");
    expect(screen.getByRole("columnheader", { name: "Default" })).toHaveClass("text-center");
    expect(screen.getByRole("columnheader", { name: "Notes" })).toHaveClass("text-right");
    expect(screen.getByRole("cell", { name: "Always shown" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Escaped | pipe" })).toBeInTheDocument();
    expect(container.querySelector("tbody strong")).toHaveTextContent("2–4");
  });
});
