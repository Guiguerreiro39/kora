import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import {
  defaultHomeFixture,
  defaultPathListFixture,
  progressFixture,
} from "@/test/fixtures/progress.fixture";

export interface TestAuthUser {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  timezone?: string;
}

const API_BASE = "http://localhost:9999";

function pathsListHandler({ request }: { request: Request }) {
  const url = new URL(request.url, "http://localhost:9999");
  const status = url.searchParams.get("status") ?? "active";
  if (status === "archived") {
    return HttpResponse.json({
      ...defaultPathListFixture,
      paths: [],
    });
  }
  return HttpResponse.json(defaultPathListFixture);
}

function pathDetailHandler({ params }: { params: { pathId?: string | readonly string[] } }) {
  if (String(params.pathId) === progressFixture.path.id) {
    return HttpResponse.json(progressFixture);
  }
  return honoErrorResponse(404, "NOT_FOUND", "Unknown path");
}

function stepDetailHandler({
  params,
}: {
  params: { pathId?: string | readonly string[]; stepId?: string | readonly string[] };
}) {
  if (String(params.pathId) !== progressFixture.path.id) {
    return honoErrorResponse(404, "NOT_FOUND", "Unknown path");
  }
  const chapterById = new Map(progressFixture.chapters.map((ch) => [ch.id, ch]));
  const flat = progressFixture.chapters.flatMap((chapter) =>
    chapter.steps.map((step) => ({ chapter, step })),
  );
  const idx = flat.findIndex((entry) => entry.step.id === String(params.stepId));
  const target = idx >= 0 ? flat[idx] : undefined;
  if (!target) {
    return honoErrorResponse(404, "NOT_FOUND", "Unknown step");
  }
  const toNav = (item: (typeof flat)[number] | undefined) =>
    item
      ? {
          id: item.step.id,
          number: item.step.number,
          chapterId: item.chapter.id,
          chapterNumber: item.chapter.number,
          chapterTitle: item.chapter.title,
          title: item.step.title,
        }
      : null;
  const previousStep = toNav(flat[idx - 1]);
  const nextStep = toNav(flat[idx + 1]);
  const isLastStepInChapter =
    target.chapter.steps[target.chapter.steps.length - 1]?.id === target.step.id;
  return HttpResponse.json({
    path: progressFixture.path,
    chapter: {
      id: target.chapter.id,
      number: target.chapter.number,
      totalChapters: progressFixture.chapters.length,
      title: target.chapter.title,
      description: target.chapter.description,
      done: target.chapter.done,
      total: target.chapter.total,
      lockState: target.chapter.lockState,
      prerequisiteChapterIds: target.chapter.prerequisiteChapterIds,
      prerequisites: target.chapter.prerequisiteChapterIds
        .map((prereqId) => chapterById.get(prereqId))
        .filter((prereq): prereq is NonNullable<typeof prereq> => prereq !== undefined)
        .map((prereq) => ({
          id: prereq.id,
          title: prereq.title,
          completed: prereq.total > 0 ? prereq.done >= prereq.total : true,
        })),
    },
    step: target.step,
    studyGuideMarkdown: null,
    studyGuideGeneratedAt: null,
    previousStep,
    nextStep,
    chapterTransition:
      isLastStepInChapter && nextStep === null ? { kind: "path_complete", chapters: [] } : null,
  });
}

function defaultAuthConfigHandler() {
  return HttpResponse.json({ inviteCodeRequired: false });
}

function defaultAiQuotasHandler() {
  return HttpResponse.json({
    windowMinutes: 1440,
    quotas: [
      {
        operation: "intake_chat",
        label: "Intake chat turns",
        used: 0,
        limit: 60,
        remaining: 60,
        resetAt: null,
      },
      {
        operation: "draft_path",
        label: "Draft Path generations",
        used: 0,
        limit: 10,
        remaining: 10,
        resetAt: null,
      },
      {
        operation: "quiz_generate",
        label: "Quiz generations",
        used: 0,
        limit: 30,
        remaining: 30,
        resetAt: null,
      },
      {
        operation: "chapter_summary",
        label: "Chapter Summaries",
        used: 0,
        limit: 20,
        remaining: 20,
        resetAt: null,
      },
    ],
  });
}

function defaultIntakesHandler() {
  return HttpResponse.json({ intakes: [] });
}

function defaultHomeHandler() {
  return HttpResponse.json(defaultHomeFixture);
}

export const defaultHandlers = [
  http.get(`${API_BASE}/api/v1/home`, defaultHomeHandler),
  http.get("http://localhost:3000/api/v1/home", defaultHomeHandler),
  http.get("http://localhost:3001/api/v1/home", defaultHomeHandler),
  http.get("/api/v1/home", defaultHomeHandler),
  http.get(`${API_BASE}/api/v1/intakes`, defaultIntakesHandler),
  http.get("http://localhost:3000/api/v1/intakes", defaultIntakesHandler),
  http.get("http://localhost:3001/api/v1/intakes", defaultIntakesHandler),
  http.get("/api/v1/intakes", defaultIntakesHandler),
  http.get(`${API_BASE}/api/auth/config`, defaultAuthConfigHandler),
  http.get("http://localhost:3000/api/auth/config", defaultAuthConfigHandler),
  http.get("http://localhost:3001/api/auth/config", defaultAuthConfigHandler),
  http.get("/api/auth/config", defaultAuthConfigHandler),
  http.get(`${API_BASE}/api/v1/ai/quotas`, defaultAiQuotasHandler),
  http.get("http://localhost:3000/api/v1/ai/quotas", defaultAiQuotasHandler),
  http.get("http://localhost:3001/api/v1/ai/quotas", defaultAiQuotasHandler),
  http.get("/api/v1/ai/quotas", defaultAiQuotasHandler),
  http.get(`${API_BASE}/api/v1/paths`, pathsListHandler),
  http.get("http://localhost:3000/api/v1/paths", pathsListHandler),
  http.get("http://localhost:3001/api/v1/paths", pathsListHandler),
  http.get("/api/v1/paths", pathsListHandler),
  http.get(`${API_BASE}/api/v1/paths/:pathId`, pathDetailHandler),
  http.get("http://localhost:3000/api/v1/paths/:pathId", pathDetailHandler),
  http.get("http://localhost:3001/api/v1/paths/:pathId", pathDetailHandler),
  http.get("/api/v1/paths/:pathId", pathDetailHandler),
  http.get(`${API_BASE}/api/v1/paths/:pathId/steps/:stepId`, stepDetailHandler),
  http.get("http://localhost:3000/api/v1/paths/:pathId/steps/:stepId", stepDetailHandler),
  http.get("http://localhost:3001/api/v1/paths/:pathId/steps/:stepId", stepDetailHandler),
  http.get("/api/v1/paths/:pathId/steps/:stepId", stepDetailHandler),
  http.get("http://localhost:3000/*.css", () => {
    return new HttpResponse("", { headers: { "content-type": "text/css" } });
  }),
  http.get("http://localhost:3000/src/styles/*", () => {
    return new HttpResponse("", { headers: { "content-type": "text/css" } });
  }),
  http.get("http://localhost:3001/*.css", () => {
    return new HttpResponse("", { headers: { "content-type": "text/css" } });
  }),
  http.get("http://localhost:3001/src/styles/*", () => {
    return new HttpResponse("", { headers: { "content-type": "text/css" } });
  }),
  http.get(`${API_BASE}/api/auth/get-session`, () => {
    return HttpResponse.json(null);
  }),
  http.get("http://localhost:3000/api/auth/get-session", () => {
    return HttpResponse.json(null);
  }),
  http.get("http://localhost:3001/api/auth/get-session", () => {
    return HttpResponse.json(null);
  }),
  http.post(`${API_BASE}/api/auth/sign-out`, () => {
    return HttpResponse.json({ success: true });
  }),
  http.post("http://localhost:3000/api/auth/sign-out", () => {
    return HttpResponse.json({ success: true });
  }),
  http.post("http://localhost:3001/api/auth/sign-out", () => {
    return HttpResponse.json({ success: true });
  }),
  http.get("/api/auth/get-session", () => {
    return HttpResponse.json(null);
  }),
  http.post("/api/auth/sign-out", () => {
    return HttpResponse.json({ success: true });
  }),
];

export const server = setupServer(...defaultHandlers);

export function mockAuthSession(user: TestAuthUser | null) {
  const handler = () => {
    if (!user) {
      return HttpResponse.json(null);
    }
    const now = new Date().toISOString();
    const userPayload = {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: true,
      image: user.image ?? null,
      timezone: user.timezone ?? "UTC",
      createdAt: now,
      updatedAt: now,
    };
    return HttpResponse.json({
      user: userPayload,
      session: {
        id: `session-${user.id}`,
        userId: user.id,
        token: `token-${user.id}`,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        createdAt: now,
        updatedAt: now,
      },
    });
  };

  const meHandler = () => {
    if (!user) {
      return honoErrorResponse(401, "UNAUTHORIZED", "Unauthorized");
    }
    const now = new Date().toISOString();
    return HttpResponse.json({
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: true,
      image: user.image ?? null,
      timezone: user.timezone ?? "UTC",
      createdAt: now,
      updatedAt: now,
    });
  };

  server.use(
    http.get(`${API_BASE}/api/auth/get-session`, handler),
    http.get("http://localhost:3000/api/auth/get-session", handler),
    http.get("http://localhost:3001/api/auth/get-session", handler),
    http.get("/api/auth/get-session", handler),
    http.get(`${API_BASE}/api/v1/me`, meHandler),
    http.get("http://localhost:3000/api/v1/me", meHandler),
    http.get("http://localhost:3001/api/v1/me", meHandler),
    http.get("/api/v1/me", meHandler),
  );
}

export function mockAuthConfig(inviteCodeRequired: boolean) {
  const handler = () => HttpResponse.json({ inviteCodeRequired });
  server.use(
    http.get(`${API_BASE}/api/auth/config`, handler),
    http.get("http://localhost:3000/api/auth/config", handler),
    http.get("http://localhost:3001/api/auth/config", handler),
    http.get("/api/auth/config", handler),
  );
}

export function honoErrorResponse(
  status: 400 | 401 | 403 | 404 | 408 | 409 | 413 | 422 | 429 | 500 | 503,
  code: string,
  message: string,
  details?: unknown,
) {
  return HttpResponse.json(
    {
      error: {
        code,
        message,
        requestId: "req-test-123",
        ...(details !== undefined ? { details } : {}),
      },
    },
    {
      status,
      headers: { "X-Request-Id": "req-test-123" },
    },
  );
}
