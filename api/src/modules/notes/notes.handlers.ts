import type { getPathNotesRoute, getStepNoteRoute, putStepNoteRoute } from "./notes.routes";
import type { AppRouteHandler, PlatformDeps } from "@/core/types";
import { createNotesService } from "./notes.service";

export interface NotesModuleDeps {
  noteRepository: PlatformDeps["noteRepository"];
}

export function createNotesHandlers(deps: NotesModuleDeps) {
  const service = createNotesService({
    noteRepository: deps.noteRepository,
  });

  const getStepNote: AppRouteHandler<typeof getStepNoteRoute> = async (c) => {
    const user = c.get("user");
    const { stepId } = c.req.valid("param");
    const result = await service.getStepNote(user.id, stepId);
    return c.json(result, 200);
  };

  const putStepNote: AppRouteHandler<typeof putStepNoteRoute> = async (c) => {
    const user = c.get("user");
    const { stepId } = c.req.valid("param");
    const body = c.req.valid("json");
    const result = await service.saveStepNote(user.id, stepId, body.contentMarkdown, new Date());
    return c.json(result, 200);
  };

  const getPathNotes: AppRouteHandler<typeof getPathNotesRoute> = async (c) => {
    const user = c.get("user");
    const { pathId } = c.req.valid("param");
    const result = await service.getPathNotes(user.id, pathId);
    return c.json(result, 200);
  };

  return {
    getStepNote,
    putStepNote,
    getPathNotes,
  };
}
