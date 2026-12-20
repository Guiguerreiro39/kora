import type { ResetStepTutorResultDto, StepTutorThreadViewDto } from "@/modules/step-learning/step-learning.schema";
import { afterEach, describe, expect, it } from "vitest";
import { createSeededIntakeBrief } from "@/core/ports/ai.port";
import { createFakeAiAdapter } from "@/infra/ai/fake-ai.adapter";
import { createTestApp } from "../../../tests/helpers/test-app";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;
type Learner = Awaited<ReturnType<TestApp["seedUser"]>>;

interface SseEvent {
  event: string;
  data: unknown;
}

function parseSseBody(raw: string): SseEvent[] {
  const blocks = raw.replace(/\r\n/g, "\n").split("\n\n");
  const events: SseEvent[] = [];
  for (const block of blocks) {
    if (!block.trim()) {
      continue;
    }
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) {
        eventName = line.slice("event:".length).trim();
      }
      else if (line.startsWith("data:")) {
        dataLines.push(line.slice("data:".length).trim());
      }
    }
    const rawData = dataLines.join("\n");
    let parsed: unknown = rawData;
    try {
      parsed = JSON.parse(rawData);
    }
    catch {
      // keep raw string
    }
    events.push({ event: eventName, data: parsed });
  }
  return events;
}

describe("step learning API (Study Guides & Step Tutor)", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  async function seedPathWithIntake(
    ctx: TestApp,
    learner: Learner,
    options: { withIntake?: boolean } = {},
  ) {
    let intakeId: string | null = null;
    if (options.withIntake) {
      const intake = await ctx.container.intakeRepository.create({
        learnerId: learner.user.id,
        topic: "TLS & PKI",
        brief: createSeededIntakeBrief(),
      });
      await ctx.container.intakeRepository.updateBrief(learner.user.id, intake.id, {
        goal: "Trace TLS 1.3 packets fluently",
        experience: "Intermediate",
        pace: "5–8h",
        focus: "Hands-on",
        currentBaseline: "Knows TCP and HTTP",
        horizon: "6 weeks",
        depth: "Production-ready mastery",
        inScope: ["TLS 1.3 handshake"],
        outOfScope: ["SSLv3"],
        constraints: ["No video lectures"],
        preferredFormats: ["docs", "lab"],
        structurePreference: null,
        readyToGenerate: true,
      });
      intakeId = intake.id;
    }

    const path = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      intakeId,
      title: "Transport Layer Security",
      description: "Master TLS 1.3 handshakes and certificates.",
      status: "active",
      chapters: [
        {
          orderIndex: 0,
          title: "Handshake Basics",
          description: "Key exchange and authentication.",
          steps: [
            {
              orderIndex: 0,
              title: "ClientHello and KeyShare",
              studyBriefMarkdown: "Inspect ALPN, SNI, and KeyShare extensions.",
              xp: 50,
              completionMode: "quiz",
              resources: [
                {
                  orderIndex: 0,
                  title: "RFC 8446 Section 4",
                  url: "https://datatracker.ietf.org/doc/html/rfc8446#section-4",
                  kind: "docs",
                },
              ],
            },
            {
              orderIndex: 1,
              title: "Capture handshake with tshark",
              studyBriefMarkdown: "Capture a local TLS 1.3 handshake trace.",
              xp: 75,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
      ],
    });

    const [step1, step2] = path.chapters[0].steps;
    return { pathId: path.id, intakeId, step1, step2 };
  }

  it("enforces auth (401), ownership (404), and STEP_LOCKED (409) across Study Guide and Tutor endpoints", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);

    const alice = await ctx.seedUser({ email: "alice-sl-auth@example.com" });
    const bob = await ctx.seedUser({ email: "bob-sl-auth@example.com" });
    const { pathId, step1, step2 } = await seedPathWithIntake(ctx, alice);

    // Unauthenticated
    expect((await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/study-guide`, { method: "POST" })).status).toBe(401);
    expect((await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/tutor/messages`)).status).toBe(401);
    expect((await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/tutor/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: "Explain this" }),
    })).status).toBe(401);
    expect((await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/tutor/messages`, { method: "DELETE" })).status).toBe(401);

    // Cross-learner isolation (404)
    expect((await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/study-guide`, {
      method: "POST",
      headers: bob.cookieHeaders,
    })).status).toBe(404);
    expect((await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/tutor/messages`, {
      headers: bob.cookieHeaders,
    })).status).toBe(404);
    expect((await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/tutor/messages`, {
      method: "POST",
      headers: { ...bob.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ content: "Steal context" }),
    })).status).toBe(404);
    expect((await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/tutor/messages`, {
      method: "DELETE",
      headers: bob.cookieHeaders,
    })).status).toBe(404);

    // Locked Step (step2 is locked until step1 is completed) -> 409 STEP_LOCKED on mutations
    const lockedGuide = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step2.id}/study-guide`, {
      method: "POST",
      headers: alice.cookieHeaders,
    });
    expect(lockedGuide.status).toBe(409);
    expect(await lockedGuide.json()).toMatchObject({ error: { code: "STEP_LOCKED" } });

    const lockedTutorPost = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step2.id}/tutor/messages`, {
      method: "POST",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ content: "Help me skip ahead" }),
    });
    expect(lockedTutorPost.status).toBe(409);
    expect(await lockedTutorPost.json()).toMatchObject({ error: { code: "STEP_LOCKED" } });

    const lockedTutorDel = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step2.id}/tutor/messages`, {
      method: "DELETE",
      headers: alice.cookieHeaders,
    });
    expect(lockedTutorDel.status).toBe(409);
    expect(await lockedTutorDel.json()).toMatchObject({ error: { code: "STEP_LOCKED" } });
  });

  it("streams and persists Study Guide on StepDetailView, threads IntakeBrief and Step XP, overwrites on Regenerate independently of Notes/Tutor, and keeps PathProgressView lightweight", async () => {
    const receivedInputs: Array<Parameters<ReturnType<typeof createFakeAiAdapter>["streamStudyGuide"]>[0]> = [];
    let genCount = 0;
    const base = createFakeAiAdapter();

    const trackingAi = {
      ...base,
      async* streamStudyGuide(input: Parameters<typeof base.streamStudyGuide>[0]) {
        genCount += 1;
        receivedInputs.push(input);
        yield `## How to approach this Step\n\n`;
        yield `Guide generation #${genCount} for ${input.stepTitle}. Ready to test yourself? Take the Quiz.`;
      },
    };

    const ctx = await createTestApp({}, { ai: trackingAi });
    cleanups.push(ctx.cleanup);

    const alice = await ctx.seedUser({ email: "alice-sl-guide@example.com" });
    const { pathId, step1 } = await seedPathWithIntake(ctx, alice, { withIntake: true });

    // Seed a Note and a Tutor turn to verify Regenerate leaves them untouched
    const noteSeedRes = await ctx.app.request(`/api/v1/steps/${step1.id}/note`, {
      method: "PUT",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ contentMarkdown: "Keep this personal note intact." }),
    });
    expect(noteSeedRes.status).toBe(200);
    const tutorFirst = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/tutor/messages`, {
      method: "POST",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ content: "What does KeyShare carry?" }),
    });
    expect(tutorFirst.status).toBe(200);
    await tutorFirst.text();

    // Generate Study Guide (attempt 1)
    const guideRes1 = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/study-guide`, {
      method: "POST",
      headers: alice.cookieHeaders,
    });
    expect(guideRes1.status).toBe(200);
    const events1 = parseSseBody(await guideRes1.text());
    expect(events1.some(e => e.event === "chunk")).toBe(true);
    const done1 = events1.find(e => e.event === "done");
    expect(done1?.data).toMatchObject({
      stepId: step1.id,
      studyGuideMarkdown: expect.stringContaining("Guide generation #1"),
      studyGuideGeneratedAt: expect.any(String),
    });

    expect(receivedInputs[0]?.intakeBrief?.goal).toBe("Trace TLS 1.3 packets fluently");
    expect(receivedInputs[0]?.intakeBrief?.horizon).toBe("6 weeks");
    expect(receivedInputs[0]?.intakeBrief?.depth).toBe("Production-ready mastery");
    expect(receivedInputs[0]?.stepXp).toBe(50);

    // StepDetailView exposes studyGuideMarkdown + studyGuideGeneratedAt at top level
    const stepDetail1 = await (await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}`, {
      headers: alice.cookieHeaders,
    })).json() as { studyGuideMarkdown: string | null; studyGuideGeneratedAt: string | null };
    expect(stepDetail1.studyGuideMarkdown).toContain("Guide generation #1");
    expect(stepDetail1.studyGuideGeneratedAt).toEqual(expect.any(String));

    // PathProgressView does NOT include studyGuideMarkdown (remains lightweight)
    const pathView = await (await ctx.app.request(`/api/v1/paths/${pathId}`, {
      headers: alice.cookieHeaders,
    })).json() as { chapters: Array<{ steps: Array<Record<string, unknown>> }> };
    expect(pathView.chapters[0]?.steps[0]).not.toHaveProperty("studyGuideMarkdown");

    // Regenerate overwrites single Study Guide slot cleanly
    const guideRes2 = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/study-guide`, {
      method: "POST",
      headers: alice.cookieHeaders,
    });
    expect(guideRes2.status).toBe(200);
    const events2 = parseSseBody(await guideRes2.text());
    expect(events2.find(e => e.event === "done")?.data).toMatchObject({
      studyGuideMarkdown: expect.stringContaining("Guide generation #2"),
    });

    // Notes and Tutor thread remained untouched
    const noteRes = await (await ctx.app.request(`/api/v1/steps/${step1.id}/note`, {
      headers: alice.cookieHeaders,
    })).json() as { note: { contentMarkdown: string } | null };
    expect(noteRes.note?.contentMarkdown).toBe("Keep this personal note intact.");

    const threadRes = await (await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/tutor/messages`, {
      headers: alice.cookieHeaders,
    })).json() as StepTutorThreadViewDto;
    expect(threadRes.messages).toHaveLength(2);
  });

  it("enforces STUDY_GUIDE_GENERATING 409 lock, reserves study_guide (30) & step_tutor (100) quotas, releases on zero-chunk failure, and works without an IntakeBrief", async () => {
    let releaseSlow!: () => void;
    const slowGate = new Promise<void>((resolve) => {
      releaseSlow = resolve;
    });
    let mode: "slow" | "empty" | "ok" = "slow";
    const base = createFakeAiAdapter();

    const guardedAi = {
      ...base,
      async* streamStudyGuide(input: Parameters<typeof base.streamStudyGuide>[0]) {
        if (mode === "slow") {
          await slowGate;
          yield "Slow study guide complete.";
          return;
        }
        if (mode === "empty") {
          yield "   \n  ";
          return;
        }
        yield* base.streamStudyGuide(input);
      },
      async* streamStepTutorReply(input: Parameters<typeof base.streamStepTutorReply>[0]) {
        if (mode === "empty") {
          yield "";
          return;
        }
        yield* base.streamStepTutorReply(input);
      },
    };

    const ctx = await createTestApp(
      { AI_QUOTA_STUDY_GUIDE_LIMIT: "1", AI_QUOTA_STEP_TUTOR_LIMIT: "1" },
      { ai: guardedAi },
    );
    cleanups.push(ctx.cleanup);

    const alice = await ctx.seedUser({ email: "alice-sl-quota@example.com" });
    const { pathId, step1 } = await seedPathWithIntake(ctx, alice, { withIntake: false });

    // Default quotas endpoint reports configured limits (reset back to default check in another test; here custom limits 1/1)
    const slowReq = ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/study-guide`, {
      method: "POST",
      headers: alice.cookieHeaders,
    });
    // Yield microtasks so slowReq enters resolveOwnedStep -> reserves lock & waits inside streamStudyGuide
    await new Promise(resolve => setTimeout(resolve, 40));

    const conflictReq = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/study-guide`, {
      method: "POST",
      headers: alice.cookieHeaders,
    });
    expect(conflictReq.status).toBe(409);
    expect(await conflictReq.json()).toMatchObject({ error: { code: "STUDY_GUIDE_GENERATING" } });

    // Release slow stream -> completes and consumes 1/1 quota slot
    releaseSlow();
    const slowRes = await slowReq;
    expect(slowRes.status).toBe(200);
    expect(parseSseBody(await slowRes.text()).some(e => e.event === "done")).toBe(true);

    // Exhausted quota returns 429
    const exhaustedGuide = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/study-guide`, {
      method: "POST",
      headers: alice.cookieHeaders,
    });
    expect(exhaustedGuide.status).toBe(429);

    // Verify empty tutor output emits error SSE AND releases reserved quota
    mode = "empty";
    const emptyTutorRes = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/tutor/messages`, {
      method: "POST",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ content: "Will empty output refund quota?" }),
    });
    expect(emptyTutorRes.status).toBe(200);
    const emptyTutorEvents = parseSseBody(await emptyTutorRes.text());
    expect(emptyTutorEvents.find(e => e.event === "error")?.data).toMatchObject({ code: "AI_EMPTY_OUTPUT" });

    // Failed turn must NOT persist user or assistant message
    const afterEmptyThread = await (await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/tutor/messages`, {
      headers: alice.cookieHeaders,
    })).json() as StepTutorThreadViewDto;
    expect(afterEmptyThread.messages).toHaveLength(0);

    // Since quota was released, next real Tutor turn succeeds!
    mode = "ok";
    const goodTutorRes = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/tutor/messages`, {
      method: "POST",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ content: "Now explain ClientHello without an Intake Brief." }),
    });
    expect(goodTutorRes.status).toBe(200);
    const goodEvents = parseSseBody(await goodTutorRes.text());
    expect(goodEvents.some(e => e.event === "done")).toBe(true);
  });

  it("reads live Note, Study Guide, completed sibling Steps, and Quiz status summary while keeping step_quiz questions/options excluded, supports DELETE reset & cascade delete, and advertises 30/100 quotas", async () => {
    const capturedInputs: Array<Parameters<ReturnType<typeof createFakeAiAdapter>["streamStepTutorReply"]>[0]> = [];
    const base = createFakeAiAdapter();

    const spyAi = {
      ...base,
      async* streamStepTutorReply(input: Parameters<typeof base.streamStepTutorReply>[0]) {
        capturedInputs.push(input);
        yield* base.streamStepTutorReply(input);
      },
    };

    const ctx = await createTestApp({}, { ai: spyAi });
    cleanups.push(ctx.cleanup);

    const alice = await ctx.seedUser({ email: "alice-sl-tutor@example.com" });
    const { pathId, step1, step2 } = await seedPathWithIntake(ctx, alice, { withIntake: true });

    // Check default quotas (30 study_guide, 100 step_tutor)
    const quotaJson = await (await ctx.app.request("/api/v1/ai/quotas", {
      headers: alice.cookieHeaders,
    })).json() as { quotas: Array<{ operation: string; limit: number }> };
    expect(quotaJson.quotas.find(q => q.operation === "study_guide")?.limit).toBe(30);
    expect(quotaJson.quotas.find(q => q.operation === "step_tutor")?.limit).toBe(100);

    // Start a Quiz on step1 and submit a failed attempt so quizStatus shows attemptCount=1, bestScorePercent=67
    const quiz = await (await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/quiz`, {
      method: "POST",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({}),
    })).json() as { id: string; questions: Array<{ prompt: string; options: string[] }> };
    const quizSecretPrompt = quiz.questions[0]!.prompt;

    const failAttemptRes = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/quiz/attempts`, {
      method: "POST",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ quizId: quiz.id, answers: [[0], [0, 2], [1], [0], [1], [1, 2]] }),
    });
    expect(failAttemptRes.status).toBe(200);

    // Save Note & generate Study Guide
    await ctx.app.request(`/api/v1/steps/${step1.id}/note`, {
      method: "PUT",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ contentMarkdown: "Fresh Note content v1" }),
    });
    await (await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/study-guide`, {
      method: "POST",
      headers: alice.cookieHeaders,
    })).text();

    // Turn 1: Ask Tutor
    const turn1 = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/tutor/messages`, {
      method: "POST",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ content: "Explain KeyShare briefly." }),
    });
    expect(turn1.status).toBe(200);
    await turn1.text();

    // Update Note to v2, pass quiz to complete step1 -> unlock step2, then ask on step2 and verify completed sibling title + isolation
    await ctx.app.request(`/api/v1/steps/${step1.id}/note`, {
      method: "PUT",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ contentMarkdown: "Updated Note content v2" }),
    });
    const turn2 = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/tutor/messages`, {
      method: "POST",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ content: "Check my updated note." }),
    });
    await turn2.text();

    expect(capturedInputs).toHaveLength(2);
    expect(capturedInputs[0]?.intakeBrief?.horizon).toBe("6 weeks");
    expect(capturedInputs[0]?.intakeBrief?.depth).toBe("Production-ready mastery");
    expect(capturedInputs[0]?.noteMarkdown).toBe("Fresh Note content v1");
    expect(capturedInputs[1]?.noteMarkdown).toBe("Updated Note content v2");
    expect(capturedInputs[1]?.studyGuideMarkdown).toContain("## How to approach this Step");
    expect(capturedInputs[1]?.quizStatus).toEqual({
      attemptCount: 1,
      passed: false,
      bestScorePercent: 67,
    });
    // Active quiz question prompt must NEVER appear in Tutor input
    expect(JSON.stringify(capturedInputs)).not.toContain(quizSecretPrompt);

    // Complete step1 by passing quiz -> unlock step2 -> test completedChapterStepTitles
    const passAttemptRes = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/quiz/attempts`, {
      method: "POST",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ quizId: quiz.id, answers: [[0], [0, 2], [1], [1, 3], [0], [1, 2]] }),
    });
    expect(passAttemptRes.status).toBe(200);
    await (await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step2.id}/tutor/messages`, {
      method: "POST",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ content: "Starting capture now" }),
    })).text();
    expect(capturedInputs[2]?.completedChapterStepTitles).toEqual(["ClientHello and KeyShare"]);

    // DELETE tutor messages resets step1 thread only, leaving Study Guide & Notes intact
    const resetRes = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/tutor/messages`, {
      method: "DELETE",
      headers: alice.cookieHeaders,
    });
    expect(resetRes.status).toBe(200);
    expect(await resetRes.json() as ResetStepTutorResultDto).toEqual({
      stepId: step1.id,
      deletedCount: 4,
    });

    const reloadedStep1Thread = await (await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/tutor/messages`, {
      headers: alice.cookieHeaders,
    })).json() as StepTutorThreadViewDto;
    expect(reloadedStep1Thread.messages).toHaveLength(0);

    const step1AfterReset = await (await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}`, {
      headers: alice.cookieHeaders,
    })).json() as { studyGuideMarkdown: string | null };
    expect(step1AfterReset.studyGuideMarkdown).toContain("## How to approach this Step");

    // Path deletion cascades remaining tutor messages on step2
    await ctx.app.request(`/api/v1/paths/${pathId}`, {
      method: "DELETE",
      headers: alice.cookieHeaders,
    });
    const lingering = await ctx.container.stepLearningRepository.listTutorMessages(alice.user.id, step2.id);
    expect(lingering).toHaveLength(0);
  });

  it("releases the study_guide quota slot and lock when loading the IntakeBrief rejects", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);
    const alice = await ctx.seedUser({ email: "guide-quota-leak@example.com" });
    const intake = await ctx.container.intakeRepository.create({
      learnerId: alice.user.id,
      topic: "AppSec",
      brief: createSeededIntakeBrief(),
    });
    const path = await ctx.container.pathRepository.create({
      learnerId: alice.user.id,
      intakeId: intake.id,
      title: "AppSec",
      description: "Test",
      status: "active",
      chapters: [
        {
          orderIndex: 0,
          title: "Ch 1",
          description: "Desc",
          steps: [
            {
              orderIndex: 0,
              title: "Step 1",
              studyBriefMarkdown: "Learn parameterized SQL queries cleanly.",
              xp: 50,
              completionMode: "quiz",
              resources: [],
            },
          ],
        },
      ],
    });
    const step = path.chapters[0]!.steps[0]!;

    const origFind = ctx.container.intakeRepository.findByIdForLearner;
    ctx.container.intakeRepository.findByIdForLearner = async () => {
      throw new Error("Simulated transient DB failure");
    };

    try {
      const res = await ctx.app.request(`/api/v1/paths/${path.id}/steps/${step.id}/study-guide`, {
        method: "POST",
        headers: alice.cookieHeaders,
      });
      expect(res.status).toBe(500);
    }
    finally {
      ctx.container.intakeRepository.findByIdForLearner = origFind;
    }

    const quotas = await (await ctx.app.request("/api/v1/ai/quotas", {
      headers: alice.cookieHeaders,
    })).json() as { quotas: Array<{ operation: string; used: number }> };
    expect(quotas.quotas.find(q => q.operation === "study_guide")?.used).toBe(0);

    // Confirm lock was also released so a subsequent Study Guide generation succeeds
    const retryRes = await ctx.app.request(`/api/v1/paths/${path.id}/steps/${step.id}/study-guide`, {
      method: "POST",
      headers: alice.cookieHeaders,
    });
    expect(retryRes.status).toBe(200);
    await retryRes.text();
  });

  it("does not persist truncated Study Guide or Tutor reply when the request signal aborts mid-stream", async () => {
    const abortController1 = new AbortController();
    const abortController2 = new AbortController();
    const baseAi = createFakeAiAdapter();
    const abortingAi = {
      ...baseAi,
      async* streamStudyGuide() {
        yield "# Partial heading";
        abortController1.abort();
      },
      async* streamStepTutorReply() {
        yield "Partial tutor answer";
        abortController2.abort();
      },
    };

    const ctx = await createTestApp({}, { ai: abortingAi });
    cleanups.push(ctx.cleanup);
    const alice = await ctx.seedUser({ email: "abort-step-learning@example.com" });
    const { pathId, step1 } = await seedPathWithIntake(ctx, alice);

    const guideRes = await ctx.app.request(
      `/api/v1/paths/${pathId}/steps/${step1.id}/study-guide`,
      {
        method: "POST",
        headers: alice.cookieHeaders,
        signal: abortController1.signal,
      },
    );
    await guideRes.text();

    const stepRes = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}`, {
      headers: alice.cookieHeaders,
    });
    const stepView = await stepRes.json() as { studyGuideMarkdown: string | null };
    expect(stepView.studyGuideMarkdown).toBeNull();

    const tutorRes = await ctx.app.request(
      `/api/v1/paths/${pathId}/steps/${step1.id}/tutor/messages`,
      {
        method: "POST",
        headers: { ...alice.cookieHeaders, "content-type": "application/json" },
        body: JSON.stringify({ content: "Explain KeyShare" }),
        signal: abortController2.signal,
      },
    );
    await tutorRes.text();

    const threadRes = await ctx.app.request(
      `/api/v1/paths/${pathId}/steps/${step1.id}/tutor/messages`,
      { headers: alice.cookieHeaders },
    );
    const thread = await threadRes.json() as StepTutorThreadViewDto;
    expect(thread.messages).toHaveLength(0);
  });
});
