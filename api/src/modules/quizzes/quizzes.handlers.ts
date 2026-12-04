import type {
  getStepQuizRoute,
  requestStepQuizRoute,
  submitQuizAttemptRoute,
} from "./quizzes.routes";
import type { QuizzesService } from "./quizzes.service";
import type { AppRouteHandler } from "@/core/types";

export function createQuizzesHandlers(service: QuizzesService) {
  const getStepQuiz: AppRouteHandler<typeof getStepQuizRoute> = async (c) => {
    const user = c.get("user");
    const { pathId, stepId } = c.req.valid("param");
    const quiz = await service.getOrGenerateQuiz(user.id, pathId, stepId);
    return c.json(quiz, 200);
  };

  const requestStepQuiz: AppRouteHandler<typeof requestStepQuizRoute> = async (c) => {
    const user = c.get("user");
    const { pathId, stepId } = c.req.valid("param");
    const rawBody = await c.req.text();
    const body = rawBody.trim().length > 0 ? c.req.valid("json") : {};
    const quiz = await service.getOrGenerateQuiz(user.id, pathId, stepId, { fresh: body.fresh === true });
    return c.json(quiz, 200);
  };

  const submitQuizAttempt: AppRouteHandler<typeof submitQuizAttemptRoute> = async (c) => {
    const user = c.get("user");
    const { pathId, stepId } = c.req.valid("param");
    const body = c.req.valid("json");
    const result = await service.submitAttempt(
      user.id,
      pathId,
      stepId,
      body,
      new Date(),
      user.timezone,
    );
    return c.json(result, 200);
  };

  return { getStepQuiz, requestStepQuiz, submitQuizAttempt };
}
