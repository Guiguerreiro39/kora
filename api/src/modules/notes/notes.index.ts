import type { NotesModuleDeps } from "./notes.handlers";
import { $ } from "@hono/zod-openapi";

import { createRouter } from "@/core/http";
import { createNotesHandlers } from "./notes.handlers";
import { getPathNotesRoute, getStepNoteRoute, putStepNoteRoute } from "./notes.routes";

export function createNotesModule(deps: NotesModuleDeps) {
  const handlers = createNotesHandlers(deps);

  return $(
    createRouter()
      .openapi(getStepNoteRoute, handlers.getStepNote)
      .openapi(putStepNoteRoute, handlers.putStepNote)
      .openapi(getPathNotesRoute, handlers.getPathNotes),
  );
}
