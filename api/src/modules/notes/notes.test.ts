import { afterEach, describe, expect, it } from "vitest";

import { createTestApp } from "../../../tests/helpers/test-app";

describe("notes routes", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  async function setupLearnerWithPath() {
    const testApp = await createTestApp();
    cleanups.push(testApp.cleanup);
    const learner = await testApp.seedUser({ email: "notes-learner@example.com" });

    const createdPath = await testApp.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "AppSec Path",
      description: "Web application security study plan.",
      chapters: [
        {
          orderIndex: 0,
          title: "Chapter 1: Foundations",
          description: "Core web vulnerabilities",
          steps: [
            {
              orderIndex: 0,
              title: "SQL Injection",
              studyBriefMarkdown: "Learn parameterized queries.",
              xp: 50,
              completionMode: "quiz",
              resources: [],
            },
            {
              orderIndex: 1,
              title: "Authentication",
              studyBriefMarkdown: "Understand session fixation and MFA.",
              xp: 50,
              completionMode: "quiz",
              resources: [],
            },
          ],
        },
        {
          orderIndex: 1,
          title: "Chapter 2: Server-Side Attacks",
          description: "SSRF and XXE",
          steps: [
            {
              orderIndex: 0,
              title: "SSRF",
              studyBriefMarkdown: "Coercing backend requests.",
              xp: 100,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
      ],
    });

    return { testApp, learner, createdPath };
  }

  it("reads an empty Step Note, upserts Markdown content, and updates it in place", async () => {
    const { testApp, learner, createdPath } = await setupLearnerWithPath();
    const stepId = createdPath.chapters[0].steps[0].id;

    const initialRes = await testApp.app.request(`/api/v1/steps/${stepId}/note`, {
      headers: learner.cookieHeaders,
    });
    expect(initialRes.status).toBe(200);
    expect(await initialRes.json()).toEqual({
      stepId,
      note: null,
    });

    const createRes = await testApp.app.request(`/api/v1/steps/${stepId}/note`, {
      method: "PUT",
      headers: {
        ...learner.cookieHeaders,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        contentMarkdown: "## Key takeaway\n\nAlways bind **SQL parameters**.",
      }),
    });
    expect(createRes.status).toBe(200);
    const createdBody = await createRes.json();
    expect(createdBody).toEqual({
      stepId,
      note: {
        contentMarkdown: "## Key takeaway\n\nAlways bind **SQL parameters**.",
        updatedAt: expect.any(String),
      },
    });

    const updateRes = await testApp.app.request(`/api/v1/steps/${stepId}/note`, {
      method: "PUT",
      headers: {
        ...learner.cookieHeaders,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        contentMarkdown: "Updated note with `prepared statements`.",
      }),
    });
    expect(updateRes.status).toBe(200);
    const updatedBody = await updateRes.json();
    expect(updatedBody.note.contentMarkdown).toBe("Updated note with `prepared statements`.");

    const reloadRes = await testApp.app.request(`/api/v1/steps/${stepId}/note`, {
      headers: learner.cookieHeaders,
    });
    expect(reloadRes.status).toBe(200);
    expect(await reloadRes.json()).toEqual(updatedBody);
  });

  it("clears a Step Note when empty or whitespace-only content is saved and excludes it from Path Notes", async () => {
    const { testApp, learner, createdPath } = await setupLearnerWithPath();
    const stepId = createdPath.chapters[0].steps[0].id;

    // Clearing a non-existent note is idempotent
    const clearBeforeRes = await testApp.app.request(`/api/v1/steps/${stepId}/note`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ contentMarkdown: "" }),
    });
    expect(clearBeforeRes.status).toBe(200);
    expect(await clearBeforeRes.json()).toEqual({ stepId, note: null });

    // Save a note, then clear it with whitespace-only content
    await testApp.app.request(`/api/v1/steps/${stepId}/note`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ contentMarkdown: "Temporary note" }),
    });

    const clearWhitespaceRes = await testApp.app.request(`/api/v1/steps/${stepId}/note`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ contentMarkdown: "   \n\t  " }),
    });
    expect(clearWhitespaceRes.status).toBe(200);
    expect(await clearWhitespaceRes.json()).toEqual({ stepId, note: null });

    const getRes = await testApp.app.request(`/api/v1/steps/${stepId}/note`, {
      headers: learner.cookieHeaders,
    });
    expect(getRes.status).toBe(200);
    expect(await getRes.json()).toEqual({ stepId, note: null });

    const rollupRes = await testApp.app.request(`/api/v1/paths/${createdPath.id}/notes`, {
      headers: learner.cookieHeaders,
    });
    expect(rollupRes.status).toBe(200);
    expect(await rollupRes.json()).toEqual({
      path: { id: createdPath.id, title: "AppSec Path" },
      totalNotes: 0,
      chapters: [],
    });
  });

  it("rolls up Path Notes grouped by Chapter and Step in order_index order, preserving real Chapter/Step numbers", async () => {
    const { testApp, learner, createdPath } = await setupLearnerWithPath();
    const ch1Step1 = createdPath.chapters[0].steps[0];
    const ch1Step2 = createdPath.chapters[0].steps[1];
    const ch2Step1 = createdPath.chapters[1].steps[0];

    // Empty initially
    const emptyRollup = await testApp.app.request(`/api/v1/paths/${createdPath.id}/notes`, {
      headers: learner.cookieHeaders,
    });
    expect(emptyRollup.status).toBe(200);
    expect(await emptyRollup.json()).toEqual({
      path: { id: createdPath.id, title: "AppSec Path" },
      totalNotes: 0,
      chapters: [],
    });

    // Write only Chapter 2 Step 1 first -> chapter.number should be 2 (not 1)
    await testApp.app.request(`/api/v1/steps/${ch2Step1.id}/note`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ contentMarkdown: "Block link-local metadata IPs." }),
    });

    const ch2OnlyRes = await testApp.app.request(`/api/v1/paths/${createdPath.id}/notes`, {
      headers: learner.cookieHeaders,
    });
    expect(ch2OnlyRes.status).toBe(200);
    const ch2Only = await ch2OnlyRes.json();
    expect(ch2Only.totalNotes).toBe(1);
    expect(ch2Only.chapters).toHaveLength(1);
    expect(ch2Only.chapters[0].number).toBe(2);
    expect(ch2Only.chapters[0].title).toBe("Chapter 2: Server-Side Attacks");
    expect(ch2Only.chapters[0].notes).toHaveLength(1);
    expect(ch2Only.chapters[0].notes[0]).toMatchObject({
      stepId: ch2Step1.id,
      stepNumber: 1,
      stepTitle: "SSRF",
      contentMarkdown: "Block link-local metadata IPs.",
    });

    // Write Chapter 1 Step 2, then Chapter 1 Step 1 (reverse order) -> roll-up must stay ordered by orderIndex
    await testApp.app.request(`/api/v1/steps/${ch1Step2.id}/note`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ contentMarkdown: "Rotate session tokens on login." }),
    });
    await testApp.app.request(`/api/v1/steps/${ch1Step1.id}/note`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ contentMarkdown: "Use parameterized queries everywhere." }),
    });

    const fullRollupRes = await testApp.app.request(`/api/v1/paths/${createdPath.id}/notes`, {
      headers: learner.cookieHeaders,
    });
    expect(fullRollupRes.status).toBe(200);
    const fullRollup = await fullRollupRes.json();
    expect(fullRollup.totalNotes).toBe(3);
    expect(fullRollup.chapters.map((c: { id: string; number: number }) => [c.id, c.number])).toEqual([
      [createdPath.chapters[0].id, 1],
      [createdPath.chapters[1].id, 2],
    ]);
    expect(
      fullRollup.chapters[0].notes.map((n: { stepId: string; stepNumber: number }) => [n.stepId, n.stepNumber]),
    ).toEqual([
      [ch1Step1.id, 1],
      [ch1Step2.id, 2],
    ]);
    expect(
      fullRollup.chapters[1].notes.map((n: { stepId: string; stepNumber: number }) => [n.stepId, n.stepNumber]),
    ).toEqual([
      [ch2Step1.id, 1],
    ]);
  });

  it("cascades step_note deletion when its Path is deleted", async () => {
    const { testApp, learner, createdPath } = await setupLearnerWithPath();
    const stepId = createdPath.chapters[0].steps[0].id;

    const saveRes = await testApp.app.request(`/api/v1/steps/${stepId}/note`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ contentMarkdown: "Note to cascade delete." }),
    });
    expect(saveRes.status).toBe(200);

    const deletePathRes = await testApp.app.request(`/api/v1/paths/${createdPath.id}`, {
      method: "DELETE",
      headers: learner.cookieHeaders,
    });
    expect(deletePathRes.status).toBe(200);

    // Step and Path no longer exist
    const afterStepRes = await testApp.app.request(`/api/v1/steps/${stepId}/note`, {
      headers: learner.cookieHeaders,
    });
    expect(afterStepRes.status).toBe(404);

    // Verify no orphaned step_note rows remain in the database
    const rows = await testApp.container.client.query<{ count: string | number }>("SELECT COUNT(*) as count FROM step_note");
    expect(Number(rows.rows[0]?.count ?? -1)).toBe(0);
  });

  it("enforces authentication (401) and cross-Learner isolation (404 on foreign Steps and Paths)", async () => {
    const { testApp, learner, createdPath } = await setupLearnerWithPath();
    const otherLearner = await testApp.seedUser({ email: "other-learner@example.com" });
    const stepId = createdPath.chapters[0].steps[0].id;

    await testApp.app.request(`/api/v1/steps/${stepId}/note`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ contentMarkdown: "Private learner note" }),
    });

    // Unauthenticated -> 401
    expect((await testApp.app.request(`/api/v1/steps/${stepId}/note`)).status).toBe(401);
    expect((await testApp.app.request(`/api/v1/paths/${createdPath.id}/notes`)).status).toBe(401);

    // Foreign Learner -> 404 on GET step note, PUT step note, and GET path notes
    const foreignGetStep = await testApp.app.request(`/api/v1/steps/${stepId}/note`, {
      headers: otherLearner.cookieHeaders,
    });
    expect(foreignGetStep.status).toBe(404);

    const foreignPutStep = await testApp.app.request(`/api/v1/steps/${stepId}/note`, {
      method: "PUT",
      headers: { ...otherLearner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ contentMarkdown: "Attempted hijack" }),
    });
    expect(foreignPutStep.status).toBe(404);

    const foreignClearStep = await testApp.app.request(`/api/v1/steps/${stepId}/note`, {
      method: "PUT",
      headers: { ...otherLearner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ contentMarkdown: "" }),
    });
    expect(foreignClearStep.status).toBe(404);

    const foreignGetPath = await testApp.app.request(`/api/v1/paths/${createdPath.id}/notes`, {
      headers: otherLearner.cookieHeaders,
    });
    expect(foreignGetPath.status).toBe(404);

    // Owner's note remains intact
    const ownerCheck = await testApp.app.request(`/api/v1/steps/${stepId}/note`, {
      headers: learner.cookieHeaders,
    });
    expect(ownerCheck.status).toBe(200);
    expect((await ownerCheck.json()).note.contentMarkdown).toBe("Private learner note");
  });

  it("rejects invalid PUT payloads with 422", async () => {
    const { testApp, learner, createdPath } = await setupLearnerWithPath();
    const stepId = createdPath.chapters[0].steps[0].id;

    const missingField = await testApp.app.request(`/api/v1/steps/${stepId}/note`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(missingField.status).toBe(422);

    const oversized = await testApp.app.request(`/api/v1/steps/${stepId}/note`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ contentMarkdown: "a".repeat(100_001) }),
    });
    expect(oversized.status).toBe(422);
  });
});
