import { act, screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { StepNoteSection } from "@/features/progress/ui/step-note-section";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { progressFixture } from "@/test/fixtures/progress.fixture";
import { server as mswServer } from "@/test/msw-server";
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

  it("flushes edits typed while an in-flight PUT fails even after the Learner unmounts", async () => {
    const savedBodies: string[] = [];
    let rejectFirst!: () => void;
    let putCount = 0;

    mswServer.use(
      http.get("*/api/v1/steps/step-race/note", () => HttpResponse.json({ note: null })),
      http.put("*/api/v1/steps/step-race/note", async ({ request }) => {
        putCount += 1;
        const body = (await request.json()) as { contentMarkdown: string };
        savedBodies.push(body.contentMarkdown);
        if (putCount === 1) {
          await new Promise<void>((resolve) => {
            rejectFirst = resolve;
          });
          return HttpResponse.json(
            { error: { code: "INTERNAL", message: "boom" } },
            { status: 500 },
          );
        }
        return HttpResponse.json({
          note: {
            stepId: "step-race",
            contentMarkdown: body.contentMarkdown,
            updatedAt: new Date().toISOString(),
          },
        });
      }),
    );

    const view = await renderWithProviders(
      <StepNoteSection debounceMs={20} pathId={PATH_ID} stepId="step-race" />,
      { user: learner },
    );

    const editor = await screen.findByRole("textbox", { name: "Note" });
    await view.user.type(editor, "First");
    await waitFor(() => expect(putCount).toBe(1));

    await view.user.type(editor, " + critical edit");
    view.unmount();

    rejectFirst();
    await waitFor(() => expect(savedBodies).toContain("First + critical edit"));
  });

  it("warns on beforeunload only while a Note save is in-flight or in an error state", async () => {
    let releaseFirstPut!: () => void;
    let putCount = 0;

    mswServer.use(
      http.get("*/api/v1/steps/step-unload/note", () => HttpResponse.json({ note: null })),
      http.put("*/api/v1/steps/step-unload/note", async ({ request }) => {
        putCount += 1;
        const body = (await request.json()) as { contentMarkdown: string };
        if (putCount === 1) {
          await new Promise<void>((resolve) => {
            releaseFirstPut = resolve;
          });
          return HttpResponse.json(
            { error: { code: "INTERNAL", message: "boom" } },
            { status: 500 },
          );
        }
        return HttpResponse.json({
          note: {
            stepId: "step-unload",
            contentMarkdown: body.contentMarkdown,
            updatedAt: new Date().toISOString(),
          },
        });
      }),
    );

    const view = await renderWithProviders(
      <StepNoteSection debounceMs={20} pathId={PATH_ID} stepId="step-unload" />,
      { user: learner },
    );

    const editor = await screen.findByRole("textbox", { name: "Note" });

    const dispatchBeforeUnload = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };

    // Idle state: no beforeunload warning
    expect(dispatchBeforeUnload()).toBe(false);

    // Type draft and wait for in-flight save -> beforeunload warns and animated spinner renders
    await view.user.type(editor, "Critical observation");
    expect(await screen.findByText("Saving…")).toBeInTheDocument();
    const spinner = document.querySelector('[data-slot="saving-spinner"]');
    expect(spinner).not.toBeNull();
    expect(spinner?.querySelector("svg.kora-spinner")).not.toBeNull();
    expect(dispatchBeforeUnload()).toBe(true);

    // Save fails -> error state still warns on beforeunload
    releaseFirstPut();
    expect(await screen.findByRole("alert")).toHaveTextContent(/not saved/i);
    expect(dispatchBeforeUnload()).toBe(true);

    // Retry succeeds -> saved state clears beforeunload warning
    await view.user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(dispatchBeforeUnload()).toBe(false);
  });

  it("clears Not saved and disarms beforeunload when an in-flight PUT fails after the draft is reverted to saved content", async () => {
    let rejectPut: (() => void) | null = null;

    mswServer.use(
      http.get("*/api/v1/steps/step-revert/note", () => HttpResponse.json({ note: null })),
      http.put("*/api/v1/steps/step-revert/note", async () => {
        await new Promise<void>((resolve) => {
          rejectPut = resolve;
        });
        return HttpResponse.json({ error: { code: "INTERNAL", message: "boom" } }, { status: 500 });
      }),
    );

    const view = await renderWithProviders(
      <StepNoteSection debounceMs={20} pathId={PATH_ID} stepId="step-revert" />,
      { user: learner },
    );

    const editor = await screen.findByRole("textbox", { name: "Note" });
    await view.user.type(editor, "draft");
    await waitFor(() => expect(rejectPut).not.toBeNull());

    // Revert draft back to last saved content ("") while PUT is still in-flight
    await view.user.clear(editor);
    expect(editor).toHaveValue("");

    // Fail the in-flight PUT -> status must return to idle with no stuck error or beforeunload warning
    await act(async () => {
      rejectPut?.();
      await new Promise((resolve) => setTimeout(resolve, 60));
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("Not saved")).not.toBeInTheDocument();

    const beforeUnloadEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(beforeUnloadEvent);
    expect(beforeUnloadEvent.defaultPrevented).toBe(false);
  });

  it("stretches Write textarea and Markdown preview to fill rail height without resize-y while keeping Write/Preview bar pinned", async () => {
    const server = installFakeProgressServer([progressFixture]);
    const view = await renderWithProviders(
      <StepNoteSection
        debounceMs={25}
        hideHeading
        pathId={PATH_ID}
        stepId={STEP_ID}
        variant="rail"
      />,
      { user: learner },
    );

    const editor = await screen.findByRole("textbox", { name: "Note" });
    const section = editor.closest("section") as HTMLElement;
    expect(section).toHaveClass("flex", "h-full", "min-h-0", "flex-col");

    const switcherBar = screen.getByRole("button", { name: "Write" }).parentElement
      ?.parentElement as HTMLElement;
    expect(switcherBar).toHaveClass("shrink-0");

    // Write textarea fills remaining height with internal scrolling and no manual resize handle
    expect(editor).toHaveClass(
      "min-h-0",
      "flex-1",
      "resize-none",
      "overflow-y-auto",
      "overscroll-contain",
    );
    expect(editor).not.toHaveClass("resize-y");

    await view.user.type(editor, "## Rail Note\n\nFilled height cleanly.");
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(server.noteFor(STEP_ID)?.contentMarkdown).toBe("## Rail Note\n\nFilled height cleanly.");

    // Preview container fills the exact same remaining height with internal scrolling
    await view.user.click(screen.getByRole("button", { name: "Preview" }));
    const previewHeading = screen.getByRole("heading", { level: 3, name: "Rail Note" });
    const previewPane = previewHeading.closest("div.bg-paper-2") as HTMLElement;
    expect(previewPane).not.toBeNull();
    expect(previewPane).toHaveClass("min-h-0", "flex-1", "overflow-y-auto", "overscroll-contain");
    expect(switcherBar).toHaveClass("shrink-0");

    // Toggling back to Write preserves the draft and rail classes
    await view.user.click(screen.getByRole("button", { name: "Write" }));
    const restoredEditor = screen.getByRole("textbox", { name: "Note" });
    expect(restoredEditor).toHaveValue("## Rail Note\n\nFilled height cleanly.");
    expect(restoredEditor).toHaveClass("min-h-0", "flex-1", "resize-none");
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

  it("flushes a pending Note draft immediately when navigating to the next Step", async () => {
    const server = installFakeProgressServer([progressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/${STEP_ID}`],
      user: learner,
    });

    const editor = await screen.findByRole("textbox", { name: "Note" });
    await view.user.type(editor, "Flush before leaving");
    expect(server.noteCalls).toHaveLength(0);

    // Immediately click Next Step well before the 800ms debounce
    await view.user.click(screen.getByRole("link", { name: /Next Step/i }));

    await waitFor(() =>
      expect(view.router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/apprentice-xxe`),
    );
    await waitFor(() =>
      expect(server.noteFor(STEP_ID)?.contentMarkdown).toBe("Flush before leaving"),
    );
    expect(server.noteCalls).toEqual([
      { stepId: STEP_ID, contentMarkdown: "Flush before leaving" },
    ]);
  });

  it("displays the flushed Note text immediately when returning to a Step before the flushed PUT resolves", async () => {
    installFakeProgressServer([progressFixture]);

    let savedNote: string | null = null;
    let resolvePut: (() => void) | null = null;

    mswServer.use(
      http.get("*/api/v1/steps/:stepId/note", ({ params }) => {
        if (params.stepId === STEP_ID && savedNote !== null) {
          return HttpResponse.json({
            note: {
              stepId: STEP_ID,
              contentMarkdown: savedNote,
              updatedAt: "2026-04-01T00:00:00.000Z",
            },
          });
        }
        return HttpResponse.json({ note: null });
      }),
      http.put("*/api/v1/steps/:stepId/note", async ({ request }) => {
        const body = (await request.json()) as { contentMarkdown: string };
        await new Promise<void>((resolve) => {
          resolvePut = resolve;
        });
        savedNote = body.contentMarkdown;
        return HttpResponse.json({
          note: {
            stepId: STEP_ID,
            contentMarkdown: savedNote,
            updatedAt: "2026-04-01T00:00:00.000Z",
          },
        });
      }),
    );

    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/${STEP_ID}`],
      user: learner,
    });

    const textarea = await screen.findByRole("textbox", { name: "Note" });
    await view.user.type(textarea, "Important SSRF note");

    // Leave Step -> flushes PUT, which stays in-flight
    await view.user.click(screen.getByRole("link", { name: /Previous Step/i }));
    await screen.findByRole("heading", { level: 1, name: /Authentication/i });
    expect(resolvePut).not.toBeNull();

    // Return immediately before the flushed PUT finishes
    await view.user.click(screen.getByRole("link", { name: /Next Step/i }));
    await screen.findByRole("heading", { level: 1, name: /SSRF/i });

    const returnedTextarea = await screen.findByRole("textbox", { name: "Note" });
    expect(returnedTextarea).toHaveValue("Important SSRF note");

    // Resolve the in-flight PUT and confirm the Note remains intact
    await act(async () => {
      resolvePut?.();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(savedNote).toBe("Important SSRF note");
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue("Important SSRF note");
  });
});
