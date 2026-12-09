import type { PathRepository } from "@/modules/paths/paths.repository";
import { afterEach, describe, expect, it } from "vitest";

export interface PathRepositoryHarness {
  repo: PathRepository;
  createLearner: (email: string) => Promise<string>;
  cleanup: () => Promise<void>;
}

export function definePathRepositoryContract(
  name: string,
  createHarness: () => Promise<PathRepositoryHarness>,
): void {
  describe(`PathRepository contract (${name})`, () => {
    const cleanups: Array<() => Promise<void>> = [];

    afterEach(async () => {
      while (cleanups.length > 0) {
        await cleanups.pop()?.();
      }
    });

    async function setup() {
      const harness = await createHarness();
      cleanups.push(harness.cleanup);
      return harness;
    }

    it("creates and reads a Path with ordered Chapters, Steps, and Resources isolated by learnerId", async () => {
      const { repo, createLearner } = await setup();
      const learnerA = await createLearner("a@example.com");
      const learnerB = await createLearner("b@example.com");

      const created = await repo.create({
        learnerId: learnerA,
        title: "AppSec",
        description: "Security track",
        chapters: [
          {
            orderIndex: 1,
            title: "Chapter 2",
            description: "Second",
            steps: [
              {
                orderIndex: 0,
                title: "Step 2.1",
                studyBriefMarkdown: "Brief 2.1",
                xp: 100,
                completionMode: "manual",
                resources: [],
              },
            ],
          },
          {
            orderIndex: 0,
            title: "Chapter 1",
            description: "First",
            steps: [
              {
                orderIndex: 1,
                title: "Step 1.2",
                studyBriefMarkdown: "Brief 1.2",
                xp: 50,
                completionMode: "quiz",
                resources: [],
              },
              {
                orderIndex: 0,
                title: "Step 1.1",
                studyBriefMarkdown: "Brief 1.1",
                xp: 50,
                completionMode: "quiz",
                resources: [
                  { orderIndex: 1, title: "Second Resource", url: "https://example.com/2", kind: "docs" },
                  {
                    orderIndex: 0,
                    title: "First Resource",
                    url: "https://example.com/1",
                    kind: "lab",
                    ogImageUrl: "https://cdn.example.com/first.png",
                  },
                ],
              },
            ],
          },
        ],
      });

      const foundForA = await repo.findByIdForLearner(learnerA, created.id);
      expect(foundForA).not.toBeNull();
      expect(foundForA?.chapters.map(c => c.title)).toEqual(["Chapter 1", "Chapter 2"]);
      expect(foundForA?.chapters[0].prerequisiteChapterIds).toEqual([]);
      expect(foundForA?.chapters[1].prerequisiteChapterIds).toEqual([foundForA!.chapters[0].id]);
      expect(foundForA?.chapters[0].steps.map(s => s.title)).toEqual(["Step 1.1", "Step 1.2"]);
      expect(foundForA?.chapters[0].steps[0].resources.map(r => r.title)).toEqual([
        "First Resource",
        "Second Resource",
      ]);
      expect(foundForA?.chapters[0].steps[0].resources.map(r => r.ogImageUrl)).toEqual([
        "https://cdn.example.com/first.png",
        null,
      ]);

      // Cross-learner isolation
      expect(await repo.findByIdForLearner(learnerB, created.id)).toBeNull();
      expect(await repo.listByLearner(learnerB)).toEqual([]);

      const stepId = foundForA!.chapters[0].steps[0].id;
      expect(await repo.findStepForLearner(learnerA, stepId)).toEqual({
        stepId,
        chapterId: foundForA!.chapters[0].id,
        pathId: created.id,
        learnerId: learnerA,
        completionMode: "quiz",
      });
      expect(await repo.findStepForLearner(learnerB, stepId)).toBeNull();
    });

    it("stores, updates, lists, and deletes completions strictly scoped to learnerId", async () => {
      const { repo, createLearner } = await setup();
      const learnerA = await createLearner("ca@example.com");
      const learnerB = await createLearner("cb@example.com");

      const pathA = await repo.create({
        learnerId: learnerA,
        title: "Path A",
        description: "",
        chapters: [
          {
            orderIndex: 0,
            title: "Ch 1",
            description: "",
            steps: [
              {
                orderIndex: 0,
                title: "St 1",
                studyBriefMarkdown: "Brief",
                xp: 50,
                completionMode: "manual",
                resources: [],
              },
            ],
          },
        ],
      });

      const stepA = pathA.chapters[0].steps[0].id;
      const firstAt = new Date("2026-11-10T10:00:00.000Z");
      const updatedAt = new Date("2026-11-12T10:00:00.000Z");

      await repo.upsertCompletion(learnerA, stepA, firstAt, "manual");
      expect(await repo.listCompletionsByLearner(learnerA)).toEqual([
        { learnerId: learnerA, stepId: stepA, method: "manual", completedAt: firstAt },
      ]);
      expect(await repo.listCompletionsByLearner(learnerB)).toEqual([]);

      await repo.upsertCompletion(learnerA, stepA, updatedAt, "override");
      expect(await repo.listCompletionsByLearner(learnerA)).toEqual([
        { learnerId: learnerA, stepId: stepA, method: "override", completedAt: updatedAt },
      ]);

      await repo.removeCompletion(learnerB, stepA);
      expect(await repo.listCompletionsByLearner(learnerA)).toHaveLength(1);

      await repo.removeCompletion(learnerA, stepA);
      expect(await repo.listCompletionsByLearner(learnerA)).toEqual([]);
    });

    it("updates Path status between active and archived strictly scoped to learnerId while preserving completions", async () => {
      const { repo, createLearner } = await setup();
      const learnerA = await createLearner("status-a@example.com");
      const learnerB = await createLearner("status-b@example.com");

      const pathA = await repo.create({
        learnerId: learnerA,
        title: "Network Security",
        description: "Packets and protocols",
        chapters: [
          {
            orderIndex: 0,
            title: "Ch 1",
            description: "",
            steps: [
              {
                orderIndex: 0,
                title: "Step 1",
                studyBriefMarkdown: "Brief",
                xp: 50,
                completionMode: "manual",
                resources: [],
              },
            ],
          },
        ],
      });

      const stepId = pathA.chapters[0].steps[0].id;
      const completedAt = new Date("2026-11-20T10:00:00.000Z");
      await repo.upsertCompletion(learnerA, stepId, completedAt, "manual");

      // Cross-learner update is rejected (returns false) and leaves status unchanged
      expect(await repo.updateStatusForLearner(learnerB, pathA.id, "archived")).toBe(false);
      expect((await repo.findByIdForLearner(learnerA, pathA.id))?.status).toBe("active");

      // Owner archives Path -> status updates, completions remain
      expect(await repo.updateStatusForLearner(learnerA, pathA.id, "archived")).toBe(true);
      expect((await repo.findByIdForLearner(learnerA, pathA.id))?.status).toBe("archived");
      expect(await repo.listCompletionsByLearner(learnerA)).toHaveLength(1);

      // Owner unarchives Path -> status returns to active
      expect(await repo.updateStatusForLearner(learnerA, pathA.id, "active")).toBe(true);
      expect((await repo.findByIdForLearner(learnerA, pathA.id))?.status).toBe("active");
      expect(await repo.listCompletionsByLearner(learnerA)).toHaveLength(1);

      // Unknown pathId returns false
      expect(await repo.updateStatusForLearner(learnerA, "missing-path-id", "archived")).toBe(false);
    });

    it("deletes a Path strictly scoped to learnerId and cascades across completions", async () => {
      const { repo, createLearner } = await setup();
      const learnerA = await createLearner("del-a@example.com");
      const learnerB = await createLearner("del-b@example.com");

      const pathA = await repo.create({
        learnerId: learnerA,
        title: "Temporary Path",
        description: "To be deleted",
        chapters: [
          {
            orderIndex: 0,
            title: "Ch 1",
            description: "",
            steps: [
              {
                orderIndex: 0,
                title: "Step 1",
                studyBriefMarkdown: "Brief",
                xp: 50,
                completionMode: "manual",
                resources: [
                  {
                    orderIndex: 0,
                    title: "Docs",
                    url: "https://example.com/docs",
                    kind: "docs",
                  },
                ],
              },
            ],
          },
        ],
      });

      const stepId = pathA.chapters[0].steps[0].id;
      await repo.upsertCompletion(learnerA, stepId, new Date("2026-11-20T10:00:00.000Z"), "manual");

      // Cross-learner delete returns false and preserves Path and completions
      expect(await repo.deleteForLearner(learnerB, pathA.id)).toBe(false);
      expect(await repo.findByIdForLearner(learnerA, pathA.id)).not.toBeNull();
      expect(await repo.listCompletionsByLearner(learnerA)).toHaveLength(1);

      // Owner deletes Path -> returns true, Path and completions are gone
      expect(await repo.deleteForLearner(learnerA, pathA.id)).toBe(true);
      expect(await repo.findByIdForLearner(learnerA, pathA.id)).toBeNull();
      expect(await repo.findStepForLearner(learnerA, stepId)).toBeNull();
      expect(await repo.listCompletionsByLearner(learnerA)).toEqual([]);

      // Deleting again returns false
      expect(await repo.deleteForLearner(learnerA, pathA.id)).toBe(false);
    });

    it("adds and deletes custom Resources strictly scoped to learnerId and stepId", async () => {
      const { repo, createLearner } = await setup();
      const learnerA = await createLearner("ra@example.com");
      const learnerB = await createLearner("rb@example.com");

      const pathA = await repo.create({
        learnerId: learnerA,
        title: "Path A",
        description: "",
        chapters: [
          {
            orderIndex: 0,
            title: "Ch 1",
            description: "",
            steps: [
              {
                orderIndex: 0,
                title: "Step 1",
                studyBriefMarkdown: "Brief",
                xp: 50,
                completionMode: "quiz",
                resources: [
                  { orderIndex: 0, title: "Initial", url: "https://example.com/init", kind: "docs" },
                ],
              },
              {
                orderIndex: 1,
                title: "Step 2",
                studyBriefMarkdown: "Brief 2",
                xp: 50,
                completionMode: "manual",
                resources: [],
              },
            ],
          },
        ],
      });

      const [step1, step2] = pathA.chapters[0].steps;

      // Cross-learner add returns null
      expect(
        await repo.addResourceForLearner(learnerB, step1.id, {
          title: "Hijack",
          url: "https://evil.example.com",
          kind: "article",
        }),
      ).toBeNull();

      // Owner add appends after existing orderIndex
      const added = await repo.addResourceForLearner(learnerA, step1.id, {
        title: "OWASP Cheat Sheet",
        url: "https://cheatsheetseries.owasp.org/",
        kind: "docs",
        ogImageUrl: "https://cheatsheetseries.owasp.org/assets/og.png",
      });
      expect(added).not.toBeNull();
      expect(added).toMatchObject({
        orderIndex: 1,
        title: "OWASP Cheat Sheet",
        url: "https://cheatsheetseries.owasp.org/",
        kind: "docs",
        ogImageUrl: "https://cheatsheetseries.owasp.org/assets/og.png",
      });

      // Cross-learner delete and wrong-step delete return false
      expect(await repo.deleteResourceForLearner(learnerB, step1.id, added!.id)).toBe(false);
      expect(await repo.deleteResourceForLearner(learnerA, step2.id, added!.id)).toBe(false);
      expect(await repo.deleteResourceForLearner(learnerA, step1.id, "missing-id")).toBe(false);

      // Owner delete succeeds
      expect(await repo.deleteResourceForLearner(learnerA, step1.id, added!.id)).toBe(true);
      const reloaded = await repo.findByIdForLearner(learnerA, pathA.id);
      expect(reloaded?.chapters[0].steps[0].resources.map(r => r.title)).toEqual(["Initial"]);
    });

    it("creates and hydrates branching diamond/multi-root Paths and rejects invalid prerequisite graphs", async () => {
      const { repo, createLearner } = await setup();
      const learner = await createLearner("dag@example.com");

      const diamond = await repo.create({
        learnerId: learner,
        title: "Branching Track",
        description: "Multi-root diamond DAG",
        chapters: [
          {
            key: "web-basics",
            orderIndex: 0,
            title: "Web Basics",
            description: "",
            prerequisiteKeys: [],
            steps: [
              {
                orderIndex: 0,
                title: "HTTP basics",
                studyBriefMarkdown: "Brief",
                xp: 50,
                completionMode: "manual",
                resources: [],
              },
            ],
          },
          {
            key: "cloud-basics",
            orderIndex: 1,
            title: "Cloud Basics",
            description: "",
            prerequisiteKeys: [],
            steps: [
              {
                orderIndex: 0,
                title: "IAM basics",
                studyBriefMarkdown: "Brief",
                xp: 50,
                completionMode: "manual",
                resources: [],
              },
            ],
          },
          {
            key: "appsec",
            orderIndex: 2,
            title: "AppSec",
            description: "",
            prerequisiteKeys: ["web-basics"],
            steps: [
              {
                orderIndex: 0,
                title: "XSS & SQLi",
                studyBriefMarkdown: "Brief",
                xp: 50,
                completionMode: "manual",
                resources: [],
              },
            ],
          },
          {
            key: "capstone",
            orderIndex: 3,
            title: "Capstone",
            description: "",
            prerequisiteKeys: ["appsec", "cloud-basics"],
            steps: [
              {
                orderIndex: 0,
                title: "Threat model",
                studyBriefMarkdown: "Brief",
                xp: 100,
                completionMode: "manual",
                resources: [],
              },
            ],
          },
        ],
      });

      const byTitle = new Map(diamond.chapters.map(c => [c.title, c]));
      expect(byTitle.get("Web Basics")?.prerequisiteChapterIds).toEqual([]);
      expect(byTitle.get("Cloud Basics")?.prerequisiteChapterIds).toEqual([]);
      expect(byTitle.get("AppSec")?.prerequisiteChapterIds).toEqual([byTitle.get("Web Basics")!.id]);
      expect(byTitle.get("Capstone")?.prerequisiteChapterIds).toEqual([
        byTitle.get("Cloud Basics")!.id,
        byTitle.get("AppSec")!.id,
      ]);

      // Reject dangling prerequisite key
      await expect(
        repo.create({
          learnerId: learner,
          title: "Broken Dangling",
          description: "",
          chapters: [
            {
              key: "root",
              orderIndex: 0,
              title: "Root",
              description: "",
              prerequisiteKeys: ["ghost"],
              steps: [],
            },
          ],
        }),
      ).rejects.toThrow(/unknown prerequisite key/i);

      // Reject cycle
      await expect(
        repo.create({
          learnerId: learner,
          title: "Broken Cycle",
          description: "",
          chapters: [
            {
              id: "cyc-a",
              orderIndex: 0,
              title: "A",
              description: "",
              prerequisiteChapterIds: ["cyc-b"],
              steps: [],
            },
            {
              id: "cyc-b",
              orderIndex: 1,
              title: "B",
              description: "",
              prerequisiteChapterIds: ["cyc-a"],
              steps: [],
            },
          ],
        }),
      ).rejects.toThrow(/root|cycle/i);
    });
  });
}
