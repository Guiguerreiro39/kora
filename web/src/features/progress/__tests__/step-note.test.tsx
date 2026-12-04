import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StepNoteSection } from "@/features/progress/ui/step-note-section";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { progressFixture } from "@/test/fixtures/progress.fixture";
import { renderAppRoutes, renderWithProviders } from "@/test/render";

const learner = { id: "u-1", name: "Learner", email: "learner@example.com" };
const PATH_ID = progressFixture.path.id;
const STEP_ID = "apprentice-ssrf";

function renderSection() {
  return renderWithProviders(
    <StepNoteSection debounceMs={25} pathId={PATH_ID} stepId={STEP_ID} />,
    { user: learner },
  );
}

describe("Step Note section", () => {
  it("loads the existing Note into the editor", async () => {
    const server = installFakeProgressServer([progressFixture]);
    server.seedNote(STEP_ID, "Remember to check the **metadata** endpoint.");
    await renderSection();

    const editor = await screen.findByRole("textbox", { name: "Note" });
    await waitFor(() => expect(editor).toHaveValue("Remember to check the **metadata** endpoint."));
    expect(server.noteCalls).toHaveLength(0);
  });

  it("auto-saves a single debounced PUT after the Learner stops typing and shows Saved", async () => {
    const server = installFakeProgressServer([progressFixture]);
    const view = await renderSection();

    const editor = await screen.findByRole("textbox", { name: "Note" });
    await view.user.type(editor, "Block 169.254.169.254");

    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(server.noteCalls).toEqual([
      { stepId: STEP_ID, contentMarkdown: "Block 169.254.169.254" },
    ]);
    expect(server.noteFor(STEP_ID)?.contentMarkdown).toBe("Block 169.254.169.254");
  });

  it("clears the stored Note when the Learner empties the editor or leaves only whitespace", async () => {
    const server = installFakeProgressServer([progressFixture]);
    server.seedNote(STEP_ID, "to be removed");
    const view = await renderSection();

    const editor = await screen.findByRole("textbox", { name: "Note" });
    await waitFor(() => expect(editor).toHaveValue("to be removed"));
    await view.user.clear(editor);
    await view.user.type(editor, "   ");

    await waitFor(() => expect(server.noteFor(STEP_ID)).toBeNull());
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });

  it("surfaces a save failure and recovers with Retry without losing the draft", async () => {
    const server = installFakeProgressServer([progressFixture]);
    server.failNextNoteSave();
    const view = await renderSection();

    const editor = await screen.findByRole("textbox", { name: "Note" });
    await view.user.type(editor, "draft that must survive");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/not saved/i);
    expect(editor).toHaveValue("draft that must survive");
    expect(server.noteFor(STEP_ID)).toBeNull();

    await view.user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(server.noteFor(STEP_ID)?.contentMarkdown).toBe("draft that must survive");
    expect(server.noteCalls).toHaveLength(2);
  });

  it("previews Markdown safely and returns to the draft in Write mode", async () => {
    installFakeProgressServer([progressFixture]);
    const view = await renderSection();

    const editor = await screen.findByRole("textbox", { name: "Note" });
    await view.user.click(editor);
    await view.user.paste(
      "**bold idea**\n\n[evil](javascript:alert(1)) and [docs](https://example.com/docs)\n\n<script>alert(1)</script>",
    );

    await view.user.click(screen.getByRole("button", { name: "Preview" }));

    expect(screen.queryByRole("textbox", { name: "Note" })).not.toBeInTheDocument();
    expect(screen.getByText("bold idea").tagName).toBe("STRONG");
    expect(screen.getByRole("link", { name: "docs" })).toHaveAttribute(
      "href",
      "https://example.com/docs",
    );
    expect(screen.queryByRole("link", { name: "evil" })).not.toBeInTheDocument();
    expect(document.querySelector("script")).toBeNull();
    expect(screen.getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument();

    await view.user.click(screen.getByRole("button", { name: "Write" }));
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue(
      "**bold idea**\n\n[evil](javascript:alert(1)) and [docs](https://example.com/docs)\n\n<script>alert(1)</script>",
    );
  });

  it("saves a pending draft when the Learner leaves the Step before the debounce fires", async () => {
    const server = installFakeProgressServer([progressFixture]);
    const view = await renderWithProviders(
      <StepNoteSection debounceMs={60_000} pathId={PATH_ID} stepId={STEP_ID} />,
      { user: learner },
    );

    const editor = await screen.findByRole("textbox", { name: "Note" });
    await view.user.type(editor, "unsaved thought");
    expect(server.noteCalls).toHaveLength(0);

    view.unmount();

    await waitFor(() => expect(server.noteFor(STEP_ID)?.contentMarkdown).toBe("unsaved thought"));
  });
});

describe("Step workspace Note section", () => {
  it("renders the Note section inside the Step workspace and auto-saves with the default delay", async () => {
    const server = installFakeProgressServer([progressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/${STEP_ID}`],
      user: learner,
    });

    expect(await screen.findByRole("heading", { level: 2, name: "Notes" })).toBeInTheDocument();
    const editor = await screen.findByRole("textbox", { name: "Note" });
    await view.user.type(editor, "Use an allowlist");

    expect(await screen.findByText("Saved", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(server.noteFor(STEP_ID)?.contentMarkdown).toBe("Use an allowlist");
  });
});
