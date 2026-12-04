import type { NoteRepository } from "./notes.repository";
import type { PathNotesViewDto, StepNoteResponseDto } from "./notes.schema";
import { NotFoundError } from "@/core/errors";

export interface NotesServiceDeps {
  noteRepository: NoteRepository;
}

export interface NotesService {
  getStepNote: (learnerId: string, stepId: string) => Promise<StepNoteResponseDto>;
  saveStepNote: (
    learnerId: string,
    stepId: string,
    contentMarkdown: string,
    now: Date,
  ) => Promise<StepNoteResponseDto>;
  getPathNotes: (learnerId: string, pathId: string) => Promise<PathNotesViewDto>;
}

export function createNotesService(deps: NotesServiceDeps): NotesService {
  const { noteRepository } = deps;

  return {
    async getStepNote(learnerId, stepId) {
      const result = await noteRepository.findStepNoteForLearner(learnerId, stepId);
      if (!result.exists) {
        throw new NotFoundError(`Unknown step "${stepId}"`);
      }

      return {
        stepId,
        note: result.note
          ? {
              contentMarkdown: result.note.contentMarkdown,
              updatedAt: result.note.updatedAt.toISOString(),
            }
          : null,
      };
    },

    async saveStepNote(learnerId, stepId, contentMarkdown, now) {
      if (contentMarkdown.trim().length === 0) {
        const result = await noteRepository.deleteStepNoteForLearner(learnerId, stepId);
        if (!result.exists) {
          throw new NotFoundError(`Unknown step "${stepId}"`);
        }

        return {
          stepId,
          note: null,
        };
      }

      const result = await noteRepository.upsertStepNoteForLearner(
        learnerId,
        stepId,
        contentMarkdown,
        now,
      );
      if (!result.exists) {
        throw new NotFoundError(`Unknown step "${stepId}"`);
      }

      return {
        stepId,
        note: {
          contentMarkdown: result.note.contentMarkdown,
          updatedAt: result.note.updatedAt.toISOString(),
        },
      };
    },

    async getPathNotes(learnerId, pathId) {
      const result = await noteRepository.findPathNotesForLearner(learnerId, pathId);
      if (!result) {
        throw new NotFoundError(`Unknown path "${pathId}"`);
      }

      let totalNotes = 0;
      const chapters = result.chapters.map((chapter) => {
        totalNotes += chapter.notes.length;
        return {
          id: chapter.id,
          number: chapter.number,
          orderIndex: chapter.orderIndex,
          title: chapter.title,
          notes: chapter.notes.map(note => ({
            stepId: note.stepId,
            stepNumber: note.stepNumber,
            stepOrderIndex: note.stepOrderIndex,
            stepTitle: note.stepTitle,
            contentMarkdown: note.contentMarkdown,
            updatedAt: note.updatedAt.toISOString(),
          })),
        };
      });

      return {
        path: result.path,
        totalNotes,
        chapters,
      };
    },
  };
}
