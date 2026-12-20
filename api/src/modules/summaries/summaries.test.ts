import type { StreamChapterSummaryInput } from "@/core/ports/ai.port";
import { describe, expect, it } from "vitest";

import { createSeededIntakeBrief } from "@/core/ports/ai.port";
import { createFakeAiAdapter } from "@/infra/ai/fake-ai.adapter";
import { createTestApp } from "../../../tests/helpers/test-app";

interface ParsedSseEvent {
  event: string;
  data: unknown;
}

function parseSseBody(raw: string): ParsedSseEvent[] {
  const frames = raw.split(/\n{2,}/).map(frame => frame.trim()).filter(Boolean);
  const events: ParsedSseEvent[] = [];

  for (const frame of frames) {
    let eventName = "message";
    const dataLines: string[] = [];

    for (const line of frame.split("\n")) {
      if (line.startsWith("event:")) {
        eventName = line.slice("event:".length).trim();
      }
      else if (line.startsWith("data:")) {
        dataLines.push(line.slice("data:".length).trim());
      }
    }

    if (dataLines.length > 0) {
      const joined = dataLines.join("\n");
      let parsed: unknown = joined;
      try {
        parsed = JSON.parse(joined);
      }
      catch {
        // Keep raw string when not JSON
      }
      events.push({ event: eventName, data: parsed });
    }
  }

  return events;
}

async function seedPathForLearner(
  t: Awaited<ReturnType<typeof createTestApp>>,
  learnerId: string,
) {
  return t.container.pathRepository.create({
    learnerId,
    title: "Application Security",
    description: "Hands-on web security Path.",
    chapters: [
      {
        orderIndex: 0,
        title: "Injection & Auth",
        description: "Master SQL injection and authentication defenses.",
        steps: [
          {
            orderIndex: 0,
            title: "Parameterized SQL queries",
            studyBriefMarkdown: "Separate SQL syntax from untrusted parameters to prevent injection.",
            xp: 50,
            completionMode: "quiz",
            resources: [],
          },
          {
            orderIndex: 1,
            title: "Session hardening",
            studyBriefMarkdown: "Use HttpOnly, Secure, SameSite cookies and rotate session IDs on login.",
            xp: 50,
            completionMode: "quiz",
            resources: [],
          },
        ],
      },
    ],
  });
}

describe("chapter Summaries API", () => {
  it("requires auth, returns null summary for an uncached owned Chapter without calling AI or consuming quota, and returns 404 for foreign or missing Chapters", async () => {
    let aiCallCount = 0;
    const fakeAi = createFakeAiAdapter({
      async* streamChapterSummary() {
        aiCallCount += 1;
        yield "should not be called";
      },
    });

    const t = await createTestApp(undefined, { ai: fakeAi });
    try {
      const alice = await t.seedUser({ email: "alice-summary@example.com" });
      const bob = await t.seedUser({ email: "bob-summary@example.com" });
      const alicePath = await seedPathForLearner(t, alice.user.id);
      const chapterId = alicePath.chapters[0].id;

      // Unauthenticated GET and POST return 401
      expect((await t.app.request(`/api/v1/chapters/${chapterId}/summary`)).status).toBe(401);
      expect((await t.app.request(`/api/v1/chapters/${chapterId}/summary`, {
        method: "POST",
      })).status).toBe(401);

      // Owned Chapter with no cached summary returns null fields
      const getRes = await t.app.request(`/api/v1/chapters/${chapterId}/summary`, {
        headers: alice.cookieHeaders,
      });
      expect(getRes.status).toBe(200);
      expect(await getRes.json()).toEqual({
        chapterId,
        summaryMarkdown: null,
        summaryGeneratedAt: null,
      });

      // Missing Chapter returns 404
      const missingRes = await t.app.request("/api/v1/chapters/nonexistent-chapter/summary", {
        headers: alice.cookieHeaders,
      });
      expect(missingRes.status).toBe(404);

      // Foreign Learner cannot read or generate another Learner's Chapter Summary
      const foreignGetRes = await t.app.request(`/api/v1/chapters/${chapterId}/summary`, {
        headers: bob.cookieHeaders,
      });
      expect(foreignGetRes.status).toBe(404);

      const foreignPostRes = await t.app.request(`/api/v1/chapters/${chapterId}/summary`, {
        method: "POST",
        headers: bob.cookieHeaders,
      });
      expect(foreignPostRes.status).toBe(404);

      // Neither AI nor chapter_summary quota was touched
      expect(aiCallCount).toBe(0);
      const quotaRes = await t.app.request("/api/v1/ai/quotas", {
        headers: alice.cookieHeaders,
      });
      const quotaBody = await quotaRes.json();
      const summaryQuota = quotaBody.quotas.find(
        (q: { operation: string }) => q.operation === "chapter_summary",
      );
      expect(summaryQuota.used).toBe(0);
    }
    finally {
      await t.cleanup();
    }
  });

  it("streams first-time Chapter Summary grounded in ordered Steps, Study Briefs, and non-empty Notes, then caches for subsequent reads without AI calls", async () => {
    const capturedInputs: StreamChapterSummaryInput[] = [];
    const defaultFake = createFakeAiAdapter();
    const spyAi = createFakeAiAdapter({
      async* streamChapterSummary(input) {
        capturedInputs.push(input);
        yield* defaultFake.streamChapterSummary(input);
      },
    });

    const t = await createTestApp(undefined, { ai: spyAi });
    try {
      const alice = await t.seedUser({ email: "alice-stream@example.com" });
      const alicePath = await seedPathForLearner(t, alice.user.id);
      const chapter = alicePath.chapters[0];
      const step1 = chapter.steps[0];
      const step2 = chapter.steps[1];

      // Save a non-empty Note on Step 1 and leave Step 2 without a Note
      const saveNoteRes = await t.app.request(`/api/v1/steps/${step1.id}/note`, {
        method: "PUT",
        headers: {
          ...alice.cookieHeaders,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          contentMarkdown: "Always bind query parameters with placeholders rather than string interpolation.",
        }),
      });
      expect(saveNoteRes.status).toBe(200);

      // Trigger first-time streaming generation
      const postRes = await t.app.request(`/api/v1/chapters/${chapter.id}/summary`, {
        method: "POST",
        headers: alice.cookieHeaders,
      });
      expect(postRes.status).toBe(200);
      expect(postRes.headers.get("content-type")).toContain("text/event-stream");

      const events = parseSseBody(await postRes.text());
      const chunkEvents = events.filter(e => e.event === "chunk");
      const doneEvent = events.find(e => e.event === "done");

      expect(chunkEvents.length).toBeGreaterThan(1);
      expect(doneEvent).toBeDefined();

      const streamedText = chunkEvents
        .map(e => (e.data as { delta: string }).delta)
        .join("");
      const donePayload = doneEvent?.data as {
        summary: { chapterId: string; summaryMarkdown: string; summaryGeneratedAt: string };
        cached: boolean;
      };

      expect(donePayload.cached).toBe(false);
      expect(donePayload.summary.chapterId).toBe(chapter.id);
      expect(donePayload.summary.summaryMarkdown).toBe(streamedText.trim());
      expect(donePayload.summary.summaryGeneratedAt).toBeTruthy();

      // Verify inputs passed to AiPort include ordered Steps, Study Briefs, and non-empty Notes only
      expect(capturedInputs).toHaveLength(1);
      expect(capturedInputs[0]).toMatchObject({
        pathTitle: "Application Security",
        chapterTitle: "Injection & Auth",
        chapterDescription: "Master SQL injection and authentication defenses.",
        steps: [
          {
            title: step1.title,
            studyBriefMarkdown: step1.studyBriefMarkdown,
            noteMarkdown: "Always bind query parameters with placeholders rather than string interpolation.",
          },
          {
            title: step2.title,
            studyBriefMarkdown: step2.studyBriefMarkdown,
            noteMarkdown: null,
          },
        ],
      });

      // Deterministic fake summary output explicitly includes Steps and the saved Note
      expect(donePayload.summary.summaryMarkdown).toContain(step1.title);
      expect(donePayload.summary.summaryMarkdown).toContain(step2.title);
      expect(donePayload.summary.summaryMarkdown).toContain(
        "Always bind query parameters with placeholders rather than string interpolation.",
      );

      // Path view now exposes summaryGeneratedAt on the Chapter
      const pathRes = await t.app.request(`/api/v1/paths/${alicePath.id}`, {
        headers: alice.cookieHeaders,
      });
      expect(pathRes.status).toBe(200);
      const pathView = await pathRes.json();
      expect(pathView.chapters[0].summaryGeneratedAt).toBe(donePayload.summary.summaryGeneratedAt);

      // Subsequent GET returns cached summary immediately without calling AI or consuming quota
      const cachedGetRes = await t.app.request(`/api/v1/chapters/${chapter.id}/summary`, {
        headers: alice.cookieHeaders,
      });
      expect(cachedGetRes.status).toBe(200);
      expect(await cachedGetRes.json()).toEqual(donePayload.summary);

      // Non-regenerate POST also serves cached summary without calling AI or consuming quota
      const cachedPostRes = await t.app.request(`/api/v1/chapters/${chapter.id}/summary`, {
        method: "POST",
        headers: {
          ...alice.cookieHeaders,
          "content-type": "application/json",
        },
        body: JSON.stringify({ regenerate: false }),
      });
      expect(cachedPostRes.status).toBe(200);
      const cachedEvents = parseSseBody(await cachedPostRes.text());
      const cachedDone = cachedEvents.find(e => e.event === "done")?.data as {
        summary: { summaryMarkdown: string };
        cached: boolean;
      };
      expect(cachedDone.cached).toBe(true);
      expect(cachedDone.summary.summaryMarkdown).toBe(donePayload.summary.summaryMarkdown);

      expect(capturedInputs).toHaveLength(1);
      const quotaRes = await t.app.request("/api/v1/ai/quotas", {
        headers: alice.cookieHeaders,
      });
      const quotaBody = await quotaRes.json();
      const summaryQuota = quotaBody.quotas.find(
        (q: { operation: string }) => q.operation === "chapter_summary",
      );
      expect(summaryQuota.used).toBe(1);
    }
    finally {
      await t.cleanup();
    }
  });

  it("regenerates with latest Notes, overwrites cached summary, and enforces 429 chapter_summary quota while preserving cached summary", async () => {
    let aiCallCount = 0;
    const defaultFake = createFakeAiAdapter();
    const spyAi = createFakeAiAdapter({
      async* streamChapterSummary(input) {
        aiCallCount += 1;
        yield* defaultFake.streamChapterSummary(input);
      },
    });

    const t = await createTestApp(
      { AI_QUOTA_CHAPTER_SUMMARY_LIMIT: 2 },
      { ai: spyAi },
    );
    try {
      const alice = await t.seedUser({ email: "alice-regen@example.com" });
      const alicePath = await seedPathForLearner(t, alice.user.id);
      const chapter = alicePath.chapters[0];
      const step2 = chapter.steps[1];

      // 1st generation (quota 1/2)
      const firstRes = await t.app.request(`/api/v1/chapters/${chapter.id}/summary`, {
        method: "POST",
        headers: alice.cookieHeaders,
      });
      expect(firstRes.status).toBe(200);
      const firstDone = parseSseBody(await firstRes.text()).find(e => e.event === "done")?.data as {
        summary: { summaryMarkdown: string; summaryGeneratedAt: string };
      };
      expect(firstDone.summary.summaryMarkdown).not.toContain("Rotate session IDs immediately");

      // Learner adds a new Note on Step 2
      await t.app.request(`/api/v1/steps/${step2.id}/note`, {
        method: "PUT",
        headers: {
          ...alice.cookieHeaders,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          contentMarkdown: "Rotate session IDs immediately after privilege escalation.",
        }),
      });

      // 2nd generation via regenerate: true (quota 2/2)
      const regenRes = await t.app.request(`/api/v1/chapters/${chapter.id}/summary`, {
        method: "POST",
        headers: {
          ...alice.cookieHeaders,
          "content-type": "application/json",
        },
        body: JSON.stringify({ regenerate: true }),
      });
      expect(regenRes.status).toBe(200);
      const regenDone = parseSseBody(await regenRes.text()).find(e => e.event === "done")?.data as {
        summary: { summaryMarkdown: string; summaryGeneratedAt: string };
        cached: boolean;
      };
      expect(regenDone.cached).toBe(false);
      expect(regenDone.summary.summaryMarkdown).toContain(
        "Rotate session IDs immediately after privilege escalation.",
      );
      expect(aiCallCount).toBe(2);

      // 3rd generation hits 429 quota exhaustion
      const exhaustedRes = await t.app.request(`/api/v1/chapters/${chapter.id}/summary`, {
        method: "POST",
        headers: {
          ...alice.cookieHeaders,
          "content-type": "application/json",
        },
        body: JSON.stringify({ regenerate: true }),
      });
      expect(exhaustedRes.status).toBe(429);
      const exhaustedBody = await exhaustedRes.json();
      expect(exhaustedBody.error.code).toBe("AI_QUOTA_EXCEEDED");
      expect(exhaustedBody.error.details.operation).toBe("chapter_summary");
      expect(exhaustedBody.error.details.limit).toBe(2);
      expect(exhaustedBody.error.details.resetAt).toBeTruthy();
      expect(aiCallCount).toBe(2);

      // Cached summary remains intact and readable via GET even after 429
      const afterQuotaGet = await t.app.request(`/api/v1/chapters/${chapter.id}/summary`, {
        headers: alice.cookieHeaders,
      });
      expect(afterQuotaGet.status).toBe(200);
      expect((await afterQuotaGet.json()).summaryMarkdown).toBe(regenDone.summary.summaryMarkdown);
    }
    finally {
      await t.cleanup();
    }
  });

  it("emits an SSE error event and preserves existing cached summary when AI streaming fails mid-flight", async () => {
    let shouldFail = false;
    const defaultFake = createFakeAiAdapter();
    const flakyAi = createFakeAiAdapter({
      async* streamChapterSummary(input) {
        if (shouldFail) {
          yield "## Partial chunk ";
          throw new Error("Upstream model disconnected");
        }
        yield* defaultFake.streamChapterSummary(input);
      },
    });

    const t = await createTestApp(undefined, { ai: flakyAi });
    try {
      const alice = await t.seedUser({ email: "alice-flaky@example.com" });
      const alicePath = await seedPathForLearner(t, alice.user.id);
      const chapterId = alicePath.chapters[0].id;

      // Seed initial cached summary
      const okRes = await t.app.request(`/api/v1/chapters/${chapterId}/summary`, {
        method: "POST",
        headers: alice.cookieHeaders,
      });
      expect(okRes.status).toBe(200);
      const initialSummary = (parseSseBody(await okRes.text()).find(e => e.event === "done")?.data as {
        summary: { summaryMarkdown: string };
      }).summary.summaryMarkdown;

      // Trigger failing regenerate
      shouldFail = true;
      const failRes = await t.app.request(`/api/v1/chapters/${chapterId}/summary`, {
        method: "POST",
        headers: {
          ...alice.cookieHeaders,
          "content-type": "application/json",
        },
        body: JSON.stringify({ regenerate: true }),
      });
      expect(failRes.status).toBe(200);
      const failEvents = parseSseBody(await failRes.text());
      expect(failEvents.some(e => e.event === "error")).toBe(true);
      expect(failEvents.some(e => e.event === "done")).toBe(false);

      // Cached summary was NOT overwritten by partial output
      const getRes = await t.app.request(`/api/v1/chapters/${chapterId}/summary`, {
        headers: alice.cookieHeaders,
      });
      expect((await getRes.json()).summaryMarkdown).toBe(initialSummary);
    }
    finally {
      await t.cleanup();
    }
  });

  it("releases chapter_summary quota when AI stream fails before producing output", async () => {
    const failingAi = {
      ...createFakeAiAdapter(),
      async* streamChapterSummary(): AsyncIterable<string> {
        throw new Error("Upstream Gemini 503");
        yield "";
      },
    };

    const t = await createTestApp(
      { AI_QUOTA_CHAPTER_SUMMARY_LIMIT: 1 },
      { ai: failingAi },
    );
    try {
      const alice = await t.seedUser({ email: "quota-fail-summary@example.com" });
      const alicePath = await seedPathForLearner(t, alice.user.id);
      const chapterId = alicePath.chapters[0].id;

      const failRes = await t.app.request(`/api/v1/chapters/${chapterId}/summary`, {
        method: "POST",
        headers: alice.cookieHeaders,
      });
      expect(failRes.status).toBe(200);
      const events = parseSseBody(await failRes.text());
      expect(events.some(e => e.event === "error")).toBe(true);

      const retryRes = await t.app.request(`/api/v1/chapters/${chapterId}/summary`, {
        method: "POST",
        headers: alice.cookieHeaders,
      });
      expect(retryRes.status).not.toBe(429);
      await retryRes.text();

      const quotas = await (await t.app.request("/api/v1/ai/quotas", {
        headers: alice.cookieHeaders,
      })).json() as { quotas: Array<{ operation: string; used: number }> };
      expect(quotas.quotas.find(q => q.operation === "chapter_summary")?.used).toBe(0);
    }
    finally {
      await t.cleanup();
    }
  });

  it("rejects generating a Chapter Summary with 409 for an unreached future Chapter without consuming quota, then succeeds once the Chapter is reached", async () => {
    let aiCallCount = 0;
    const defaultFake = createFakeAiAdapter();
    const spyAi = createFakeAiAdapter({
      async* streamChapterSummary(input) {
        aiCallCount += 1;
        yield* defaultFake.streamChapterSummary(input);
      },
    });

    const t = await createTestApp(undefined, { ai: spyAi });
    try {
      const alice = await t.seedUser({ email: "alice-unreached@example.com" });
      const path = await t.container.pathRepository.create({
        learnerId: alice.user.id,
        title: "Application Security",
        description: "Two-chapter security Path.",
        chapters: [
          {
            orderIndex: 0,
            title: "Foundations",
            description: "First chapter.",
            steps: [
              {
                orderIndex: 0,
                title: "SQL injection basics",
                studyBriefMarkdown: "Learn parameterized queries.",
                xp: 50,
                completionMode: "manual",
                resources: [],
              },
            ],
          },
          {
            orderIndex: 1,
            title: "Advanced Defense",
            description: "Second chapter, locked until Chapter 1 finishes.",
            steps: [
              {
                orderIndex: 0,
                title: "Zero trust controls",
                studyBriefMarkdown: "Enforce service-to-service auth.",
                xp: 100,
                completionMode: "manual",
                resources: [],
              },
            ],
          },
        ],
      });

      const chapter1Step1 = path.chapters[0].steps[0];
      const chapter2 = path.chapters[1];

      // Chapter 2 is unreached -> 409 Conflict, zero AI calls, zero quota used
      const blockedRes = await t.app.request(`/api/v1/chapters/${chapter2.id}/summary`, {
        method: "POST",
        headers: alice.cookieHeaders,
      });
      expect(blockedRes.status).toBe(409);
      const blockedBody = await blockedRes.json();
      expect(blockedBody.error.code).toBe("CHAPTER_NOT_REACHED");
      expect(aiCallCount).toBe(0);

      const quotaBefore = await (await t.app.request("/api/v1/ai/quotas", {
        headers: alice.cookieHeaders,
      })).json() as { quotas: Array<{ operation: string; used: number }> };
      expect(quotaBefore.quotas.find(q => q.operation === "chapter_summary")?.used).toBe(0);

      // Complete Chapter 1's only Step -> Chapter 2 Step 1 unlocks (Chapter 2 is now reached)
      const completeRes = await t.app.request(`/api/v1/completions/${chapter1Step1.id}`, {
        method: "PUT",
        headers: {
          ...alice.cookieHeaders,
          "content-type": "application/json",
        },
        body: JSON.stringify({}),
      });
      expect(completeRes.status).toBe(200);

      // Chapter 2 summary generation now succeeds
      const allowedRes = await t.app.request(`/api/v1/chapters/${chapter2.id}/summary`, {
        method: "POST",
        headers: alice.cookieHeaders,
      });
      expect(allowedRes.status).toBe(200);
      const events = parseSseBody(await allowedRes.text());
      expect(events.some(e => e.event === "done")).toBe(true);
      expect(aiCallCount).toBe(1);
    }
    finally {
      await t.cleanup();
    }
  });

  it("allows Chapter Summary generation on any unlocked Branch and preserves access on upstream-unticked Chapters with prior Completions", async () => {
    const t = await createTestApp();
    try {
      const alice = await t.seedUser({ email: "alice-branch-summary@example.com" });
      const path = await t.container.pathRepository.create({
        learnerId: alice.user.id,
        title: "Parallel Security",
        description: "Branching Path",
        chapters: [
          {
            key: "root",
            orderIndex: 0,
            title: "Core HTTP",
            description: "",
            prerequisiteKeys: [],
            steps: [
              {
                orderIndex: 0,
                title: "HTTP verbs",
                studyBriefMarkdown: "Learn methods.",
                xp: 50,
                completionMode: "manual",
                resources: [],
              },
            ],
          },
          {
            key: "branch-a",
            orderIndex: 1,
            title: "Frontend XSS",
            description: "",
            prerequisiteKeys: ["root"],
            steps: [
              {
                orderIndex: 0,
                title: "DOM Escaping",
                studyBriefMarkdown: "Escape sinks.",
                xp: 50,
                completionMode: "manual",
                resources: [],
              },
              {
                orderIndex: 1,
                title: "CSP",
                studyBriefMarkdown: "Lock scripts.",
                xp: 50,
                completionMode: "manual",
                resources: [],
              },
            ],
          },
          {
            key: "branch-b",
            orderIndex: 2,
            title: "Backend Auth",
            description: "",
            prerequisiteKeys: ["root"],
            steps: [
              {
                orderIndex: 0,
                title: "Session IDs",
                studyBriefMarkdown: "Opaque tokens.",
                xp: 50,
                completionMode: "manual",
                resources: [],
              },
            ],
          },
          {
            key: "merge",
            orderIndex: 3,
            title: "Capstone Review",
            description: "",
            prerequisiteKeys: ["branch-a", "branch-b"],
            steps: [
              {
                orderIndex: 0,
                title: "Threat Model",
                studyBriefMarkdown: "Audit flow.",
                xp: 100,
                completionMode: "manual",
                resources: [],
              },
            ],
          },
        ],
      });

      const [rootCh, branchA, branchB, mergeCh] = path.chapters;
      const rootStep = rootCh!.steps[0]!;
      const branchAStep1 = branchA!.steps[0]!;

      await t.app.request(`/api/v1/completions/${rootStep.id}`, {
        method: "PUT",
        headers: { ...alice.cookieHeaders, "content-type": "application/json" },
        body: JSON.stringify({}),
      });

      // Branch B is unlocked (not isCurrent since Branch A comes first), so Summary generation succeeds!
      const branchBRes = await t.app.request(`/api/v1/chapters/${branchB!.id}/summary`, {
        method: "POST",
        headers: alice.cookieHeaders,
      });
      expect(branchBRes.status).toBe(200);

      // Merge Chapter is still locked & 0 completions -> 409
      const mergeRes = await t.app.request(`/api/v1/chapters/${mergeCh!.id}/summary`, {
        method: "POST",
        headers: alice.cookieHeaders,
      });
      expect(mergeRes.status).toBe(409);

      // Complete 1 step of Branch A, then untick rootStep -> Branch A is re-locked but has done=1, so Summary remains accessible!
      await t.app.request(`/api/v1/completions/${branchAStep1.id}`, {
        method: "PUT",
        headers: { ...alice.cookieHeaders, "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      await t.app.request(`/api/v1/completions/${rootStep.id}`, {
        method: "DELETE",
        headers: alice.cookieHeaders,
      });

      const branchARes = await t.app.request(`/api/v1/chapters/${branchA!.id}/summary`, {
        method: "POST",
        headers: alice.cookieHeaders,
      });
      expect(branchARes.status).toBe(200);
    }
    finally {
      await t.cleanup();
    }
  });

  it("grounds Chapter Summary streaming in generated Study Guides and the Path Intake Brief while falling back cleanly to Study Briefs", async () => {
    const capturedInputs: StreamChapterSummaryInput[] = [];
    const defaultFake = createFakeAiAdapter();
    const spyAi = createFakeAiAdapter({
      async* streamChapterSummary(input) {
        capturedInputs.push(input);
        yield* defaultFake.streamChapterSummary(input);
      },
    });

    const t = await createTestApp(undefined, { ai: spyAi });
    try {
      const alice = await t.seedUser({ email: "alice-study-guide-summary@example.com" });

      const intake = await t.container.intakeRepository.create({
        learnerId: alice.user.id,
        topic: "Application Security",
        brief: createSeededIntakeBrief({
          experience: "Intermediate",
          pace: "5–8h",
          focus: "Hands-on",
        }),
      });
      const updatedIntake = await t.container.intakeRepository.updateBrief(alice.user.id, intake.id, {
        goal: "Harden production web APIs",
        experience: "Intermediate",
        pace: "5–8h",
        focus: "Hands-on",
        currentBaseline: "Writes Express APIs; weak on injection and auth flaws",
        horizon: "8 weeks",
        depth: "Production-ready mastery",
        inScope: ["Parameterized SQL", "Session hardening"],
        outOfScope: ["Binary exploitation"],
        constraints: ["No video lectures"],
        preferredFormats: ["docs", "labs"],
        structurePreference: null,
        readyToGenerate: true,
      });
      expect(updatedIntake?.brief).not.toBeNull();

      const linkedPath = await t.container.pathRepository.create({
        learnerId: alice.user.id,
        intakeId: intake.id,
        title: "Application Security",
        description: "Hands-on web security Path.",
        chapters: [
          {
            orderIndex: 0,
            title: "Injection & Auth",
            description: "Master SQL injection and authentication defenses.",
            steps: [
              {
                orderIndex: 0,
                title: "Parameterized SQL queries",
                studyBriefMarkdown: "Separate SQL syntax from untrusted parameters to prevent injection.",
                xp: 50,
                completionMode: "quiz",
                resources: [],
              },
              {
                orderIndex: 1,
                title: "Session hardening",
                studyBriefMarkdown: "Use HttpOnly, Secure, SameSite cookies and rotate session IDs on login.",
                xp: 50,
                completionMode: "quiz",
                resources: [],
              },
            ],
          },
        ],
      });

      const chapter = linkedPath.chapters[0]!;
      const step1 = chapter.steps[0]!;
      const step2 = chapter.steps[1]!;

      // Generate Study Guide for Step 1 via HTTP API; leave Step 2 with no generated Study Guide
      const guideRes = await t.app.request(`/api/v1/paths/${linkedPath.id}/steps/${step1.id}/study-guide`, {
        method: "POST",
        headers: alice.cookieHeaders,
      });
      expect(guideRes.status).toBe(200);
      const guideDone = parseSseBody(await guideRes.text()).find(e => e.event === "done")?.data as {
        studyGuideMarkdown: string;
      };
      expect(guideDone.studyGuideMarkdown.length).toBeGreaterThan(50);

      // Generate Chapter Summary via HTTP SSE
      const summaryRes = await t.app.request(`/api/v1/chapters/${chapter.id}/summary`, {
        method: "POST",
        headers: alice.cookieHeaders,
      });
      expect(summaryRes.status).toBe(200);
      const summaryDone = parseSseBody(await summaryRes.text()).find(e => e.event === "done")?.data as {
        summary: { summaryMarkdown: string };
      };

      expect(capturedInputs).toHaveLength(1);
      expect(capturedInputs[0]!.intakeBrief).toEqual(updatedIntake!.brief);
      expect(capturedInputs[0]!.steps).toEqual([
        {
          title: step1.title,
          studyBriefMarkdown: step1.studyBriefMarkdown,
          studyGuideMarkdown: guideDone.studyGuideMarkdown,
          noteMarkdown: null,
        },
        {
          title: step2.title,
          studyBriefMarkdown: step2.studyBriefMarkdown,
          studyGuideMarkdown: null,
          noteMarkdown: null,
        },
      ]);

      expect(summaryDone.summary.summaryMarkdown).toContain("### Mental Models & Decision Rules");
      expect(summaryDone.summary.summaryMarkdown).toContain("### Quick-Reference Patterns");
      expect(summaryDone.summary.summaryMarkdown).toContain("Harden production web APIs");
      expect(summaryDone.summary.summaryMarkdown).toContain(step2.studyBriefMarkdown);
    }
    finally {
      await t.cleanup();
    }
  });

  it("does not persist a truncated Chapter Summary when the request signal aborts mid-stream", async () => {
    const abortController = new AbortController();
    const abortingAi = createFakeAiAdapter({
      async* streamChapterSummary() {
        yield "## Partial summary chunk";
        abortController.abort();
      },
    });

    const t = await createTestApp({}, { ai: abortingAi });
    try {
      const alice = await t.seedUser({ email: "alice-abort-summary@example.com" });
      const alicePath = await seedPathForLearner(t, alice.user.id);
      const chapter = alicePath.chapters[0]!;

      const res = await t.app.request(`/api/v1/chapters/${chapter.id}/summary`, {
        method: "POST",
        headers: { ...alice.cookieHeaders, "content-type": "application/json" },
        body: JSON.stringify({}),
        signal: abortController.signal,
      });
      await res.text();

      const getRes = await t.app.request(`/api/v1/chapters/${chapter.id}/summary`, {
        headers: alice.cookieHeaders,
      });
      expect(getRes.status).toBe(200);
      const stored = await getRes.json() as { summaryMarkdown: string | null };
      expect(stored.summaryMarkdown).toBeNull();
    }
    finally {
      await t.cleanup();
    }
  });
});
