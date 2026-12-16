import type { BadgeView } from "@/shared/api/generated/models/badgeView";
import type { ChapterView } from "@/shared/api/generated/models/chapterView";
import type { HomeView } from "@/shared/api/generated/models/homeView";
import type { PathListView } from "@/shared/api/generated/models/pathListView";
import type { PathProgressView } from "@/shared/api/generated/models/pathProgressView";
import type { StepLockState } from "@/shared/api/generated/models/stepLockState";
import type { StreakView } from "@/shared/api/generated/models/streakView";

export const defaultStreakFixture: StreakView = {
  current: 4,
  longest: 4,
  thisWeekCounted: false,
  weekClosesAt: "2026-12-07T00:00:00.000Z",
  weeks: [
    { weekStart: "2026-09-14", counted: false },
    { weekStart: "2026-09-21", counted: false },
    { weekStart: "2026-09-28", counted: false },
    { weekStart: "2026-10-05", counted: false },
    { weekStart: "2026-10-12", counted: true },
    { weekStart: "2026-10-19", counted: false },
    { weekStart: "2026-10-26", counted: false },
    { weekStart: "2026-11-02", counted: true },
    { weekStart: "2026-11-09", counted: true },
    { weekStart: "2026-11-16", counted: true },
    { weekStart: "2026-11-23", counted: true },
    { weekStart: "2026-11-30", counted: false },
  ],
};

export const zeroStreakFixture: StreakView = {
  ...defaultStreakFixture,
  current: 0,
  longest: 0,
  thisWeekCounted: false,
  weeks: defaultStreakFixture.weeks.map((week) => ({ ...week, counted: false })),
};

export type ChapterViewInput = Omit<ChapterView, "lockState" | "prerequisiteChapterIds"> & {
  lockState?: ChapterView["lockState"];
  prerequisiteChapterIds?: string[];
};

export function withSequentialLockState(chapters: readonly ChapterViewInput[]): ChapterView[] {
  let foundFirstUncompleted = false;
  let allPriorDone = true;
  return chapters.map((chapter, index) => {
    const prevChapter = index > 0 ? chapters[index - 1] : undefined;
    const prerequisiteChapterIds =
      chapter.prerequisiteChapterIds ?? (prevChapter ? [prevChapter.id] : []);
    const lockState = allPriorDone ? ("unlocked" as const) : ("locked" as const);
    const steps = chapter.steps.map((step) => {
      let stepLockState: StepLockState;
      if (step.completedAt !== null) {
        stepLockState = "unlocked";
      } else if (!foundFirstUncompleted) {
        foundFirstUncompleted = true;
        stepLockState = "unlocked";
      } else {
        stepLockState = "locked";
      }
      return { ...step, lockState: stepLockState };
    });
    if (steps.some((step) => step.completedAt === null)) {
      allPriorDone = false;
    }
    return {
      ...chapter,
      lockState,
      prerequisiteChapterIds,
      steps,
    };
  });
}

export function badgesForChapters(chapters: readonly ChapterView[]): BadgeView[] {
  const allSteps = chapters.flatMap((chapter) => chapter.steps);
  const doneSteps = allSteps.filter((step) => step.completedAt !== null);

  const earliest = (dates: string[]): string | null =>
    dates.length > 0 ? ([...dates].sort()[0] ?? null) : null;
  const latest = (dates: string[]): string | null =>
    dates.length > 0 ? ([...dates].sort().at(-1) ?? null) : null;

  const stepLabel = (count: number) => `${count} ${count === 1 ? "Step" : "Steps"}`;

  const badges: BadgeView[] = [
    {
      id: "first-step",
      name: "First Step",
      description: "Complete your first Step in this Path.",
      glyph: "flag",
      rule: { kind: "firstCompletion" },
      ruleLabel: "Unlocks when you complete your first Step.",
      earnedAt: earliest(doneSteps.map((s) => s.completedAt as string)),
      progress: null,
    },
  ];

  for (const chapter of chapters) {
    const chapterDone = chapter.steps.filter((s) => s.completedAt !== null);
    const total = chapter.steps.length;
    const done = chapterDone.length;
    badges.push({
      id: `chapter-${chapter.id}`,
      name: chapter.title,
      description: `Complete all ${stepLabel(total)} in ${chapter.title}.`,
      glyph: "numeral",
      rule: { kind: "chapterComplete", chapterId: chapter.id },
      ruleLabel: `Unlocks when you complete all ${stepLabel(total)} in ${chapter.title}.`,
      earnedAt:
        total > 0 && done === total
          ? latest(chapterDone.map((s) => s.completedAt as string))
          : null,
      progress: { done, total },
    });
  }

  const totalSteps = allSteps.length;
  badges.push({
    id: "path-complete",
    name: "Path Complete",
    description: `Complete all ${stepLabel(totalSteps)} in this Path.`,
    glyph: "award",
    rule: { kind: "pathComplete" },
    ruleLabel: "Unlocks when you complete every Step in this Path.",
    earnedAt:
      totalSteps > 0 && doneSteps.length === totalSteps
        ? latest(doneSteps.map((s) => s.completedAt as string))
        : null,
    progress: { done: doneSteps.length, total: totalSteps },
  });

  return badges;
}

const appSecChapters: ChapterView[] = withSequentialLockState([
  {
    id: "ch-learn-attacks",
    number: 1,
    orderIndex: 0,
    title: "Learn the attacks",
    description: "Months 0 to 3 — Master core OWASP web vulnerabilities through hands-on labs.",
    xpTotal: 250,
    done: 2,
    total: 5,
    isCurrent: true,
    summaryGeneratedAt: null,
    steps: [
      {
        id: "apprentice-sql-injection",
        number: 1,
        orderIndex: 0,
        title: "Apprentice labs: SQL injection",
        studyBriefMarkdown:
          "Understand how untrusted input alters SQL query structure and how **parameterized queries** prevent injection.\n\n- Separate data from SQL syntax\n- Avoid string concatenation in queries",
        xp: 50,
        completionMode: "quiz",
        lockState: "unlocked",
        resources: [
          {
            id: "res-sqli",
            orderIndex: 0,
            title: "SQL injection",
            url: "https://portswigger.net/web-security/sql-injection",
            kind: "lab",
            domain: "portswigger.net",
            ogImageUrl: null,
          },
        ],
        completedAt: "2026-11-02T12:00:00.000Z",
        completionMethod: "quiz",
      },
      {
        id: "apprentice-authentication",
        number: 2,
        orderIndex: 1,
        title: "Apprentice labs: Authentication",
        studyBriefMarkdown:
          "Spot username enumeration, weak password policies, and broken MFA verification flows.",
        xp: 50,
        completionMode: "quiz",
        lockState: "unlocked",
        resources: [
          {
            id: "res-auth",
            orderIndex: 0,
            title: "Authentication vulnerabilities",
            url: "https://portswigger.net/web-security/authentication",
            kind: "lab",
            domain: "portswigger.net",
            ogImageUrl: null,
          },
        ],
        completedAt: "2026-11-19T12:00:00.000Z",
        completionMethod: "override",
      },
      {
        id: "apprentice-ssrf",
        number: 3,
        orderIndex: 2,
        title: "Apprentice labs: SSRF",
        studyBriefMarkdown:
          "Learn how server-side request forgery coerces backends into calling internal services and metadata endpoints.",
        xp: 50,
        completionMode: "quiz",
        lockState: "unlocked",
        resources: [
          {
            id: "res-ssrf",
            orderIndex: 0,
            title: "Server-side request forgery (SSRF)",
            url: "https://portswigger.net/web-security/ssrf",
            kind: "lab",
            domain: "portswigger.net",
            ogImageUrl: null,
          },
        ],
        completedAt: null,
        completionMethod: null,
      },
      {
        id: "apprentice-xxe",
        number: 4,
        orderIndex: 3,
        title: "Apprentice labs: XXE injection",
        studyBriefMarkdown:
          "Understand XML DTD external entities and how disabling DTD resolution mitigates file read and SSRF.",
        xp: 50,
        completionMode: "quiz",
        lockState: "locked",
        resources: [
          {
            id: "res-xxe",
            orderIndex: 0,
            title: "XML external entity (XXE) injection",
            url: "https://portswigger.net/web-security/xxe",
            kind: "lab",
            domain: "portswigger.net",
            ogImageUrl: null,
          },
        ],
        completedAt: null,
        completionMethod: null,
      },
      {
        id: "run-owasp-juice-shop",
        number: 5,
        orderIndex: 4,
        title: "Run OWASP Juice Shop",
        studyBriefMarkdown:
          "Run OWASP Juice Shop locally behind Burp Proxy and solve challenges without lab hints.",
        xp: 50,
        completionMode: "manual",
        lockState: "locked",
        resources: [],
        completedAt: null,
        completionMethod: null,
      },
    ],
  },
  {
    id: "ch-prove-it",
    number: 2,
    orderIndex: 1,
    title: "Prove it",
    description:
      "Months 3 to 6 — Validate practical skill with BSCP certification and Semgrep rules.",
    xpTotal: 350,
    done: 0,
    total: 2,
    isCurrent: false,
    summaryGeneratedAt: null,
    steps: [
      {
        id: "pass-bscp-exam",
        number: 1,
        orderIndex: 0,
        title: "Pass the BSCP exam",
        studyBriefMarkdown: "Complete the 4-hour hands-on Burp Suite Certified Practitioner exam.",
        xp: 250,
        completionMode: "manual",
        lockState: "locked",
        resources: [
          {
            id: "res-bscp",
            orderIndex: 0,
            title: "Burp Suite Certified Practitioner",
            url: "https://portswigger.net/web-security/certification",
            kind: "certification",
            domain: "portswigger.net",
            ogImageUrl: null,
          },
        ],
        completedAt: null,
        completionMethod: null,
      },
      {
        id: "write-first-semgrep-rules",
        number: 2,
        orderIndex: 1,
        title: "Write your first Semgrep rules",
        studyBriefMarkdown:
          "Author custom Semgrep taint-mode rules for React and Node security footguns.",
        xp: 100,
        completionMode: "manual",
        lockState: "locked",
        resources: [
          {
            id: "res-semgrep",
            orderIndex: 0,
            title: "Semgrep taint mode",
            url: "https://semgrep.dev/docs/writing-rules/data-flow/taint-mode",
            kind: "docs",
            domain: "semgrep.dev",
            ogImageUrl: null,
          },
        ],
        completedAt: null,
        completionMethod: null,
      },
    ],
  },
]);

export const badgesFixture: BadgeView[] = badgesForChapters(appSecChapters);

export const noBadgesEarnedFixture: BadgeView[] = badgesForChapters(
  withSequentialLockState(
    appSecChapters.map((chapter) => ({
      ...chapter,
      done: 0,
      steps: chapter.steps.map((step) => ({
        ...step,
        completedAt: null,
        completionMethod: null,
      })),
    })),
  ),
);

/** Primary AppSec Path fixture: 2 of 7 Steps done, 100 XP, current is SSRF (quiz). */
export const progressFixture: PathProgressView = {
  path: {
    id: "path-appsec",
    intakeId: null,
    title: "Application Security",
    description:
      "From core OWASP web vulnerabilities through Burp Suite certification and an AppSec role.",
    status: "active",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-11-19T12:00:00.000Z",
  },
  chapters: appSecChapters,
  totals: {
    xp: 100,
    xpTotal: 600,
    done: 2,
    total: 7,
  },
  learnerTotals: {
    xp: 100,
    activePathCount: 1,
    archivedPathCount: 0,
  },
  current: {
    chapterId: "ch-learn-attacks",
    stepId: "apprentice-ssrf",
  },
  activeFrontiers: [
    {
      chapterId: "ch-learn-attacks",
      stepId: "apprentice-ssrf",
    },
  ],
  streak: defaultStreakFixture,
  badges: badgesFixture,
};

const rustChapters: ChapterView[] = withSequentialLockState([
  {
    id: "ch-rust-ownership",
    number: 1,
    orderIndex: 0,
    title: "Ownership & Borrowing",
    description: "Master Rust's memory model without a garbage collector.",
    xpTotal: 150,
    done: 1,
    total: 2,
    isCurrent: true,
    summaryGeneratedAt: null,
    steps: [
      {
        id: "rust-stack-heap",
        number: 1,
        orderIndex: 0,
        title: "Stack vs Heap and Move Semantics",
        studyBriefMarkdown: "Understand ownership transfer, Copy types, and drop order in Rust.",
        xp: 50,
        completionMode: "quiz",
        lockState: "unlocked",
        resources: [
          {
            id: "res-rust-book",
            orderIndex: 0,
            title: "The Rust Book: Ownership",
            url: "https://doc.rust-lang.org/book/ch04-01-what-is-ownership.html",
            kind: "docs",
            domain: "doc.rust-lang.org",
            ogImageUrl: null,
          },
        ],
        completedAt: "2026-11-18T10:00:00.000Z",
        completionMethod: "quiz",
      },
      {
        id: "rust-echo-server",
        number: 2,
        orderIndex: 1,
        title: "Build an Async TCP Echo Server",
        studyBriefMarkdown:
          "Implement a concurrent TCP echo server using Tokio tasks and buffered I/O.",
        xp: 100,
        completionMode: "manual",
        lockState: "unlocked",
        resources: [],
        completedAt: null,
        completionMethod: null,
      },
    ],
  },
]);

/** Secondary active Path fixture for testing multi-Path switching and global XP. */
export const rustPathFixture: PathProgressView = {
  path: {
    id: "path-rust",
    intakeId: null,
    title: "Rust Systems",
    description: "Hands-on systems programming in Rust.",
    status: "active",
    createdAt: "2026-10-15T00:00:00.000Z",
    updatedAt: "2026-11-18T10:00:00.000Z",
  },
  chapters: rustChapters,
  totals: {
    xp: 50,
    xpTotal: 150,
    done: 1,
    total: 2,
  },
  learnerTotals: {
    xp: 150,
    activePathCount: 2,
    archivedPathCount: 0,
  },
  current: {
    chapterId: "ch-rust-ownership",
    stepId: "rust-echo-server",
  },
  activeFrontiers: [
    {
      chapterId: "ch-rust-ownership",
      stepId: "rust-echo-server",
    },
  ],
  streak: defaultStreakFixture,
  badges: badgesForChapters(rustChapters),
};

export const emptyProgressFixture: PathProgressView = {
  ...progressFixture,
  totals: {
    xp: 0,
    xpTotal: progressFixture.totals.xpTotal,
    done: 0,
    total: progressFixture.totals.total,
  },
  learnerTotals: { xp: 0, activePathCount: 1, archivedPathCount: 0 },
  current: {
    chapterId: progressFixture.chapters[0].id,
    stepId: progressFixture.chapters[0].steps[0].id,
  },
  activeFrontiers: [
    {
      chapterId: progressFixture.chapters[0].id,
      stepId: progressFixture.chapters[0].steps[0].id,
    },
  ],
  chapters: withSequentialLockState(
    progressFixture.chapters.map((chapter, index) => ({
      ...chapter,
      done: 0,
      isCurrent: index === 0,
      steps: chapter.steps.map((step) => ({
        ...step,
        completedAt: null,
        completionMethod: null,
      })),
    })),
  ),
  streak: zeroStreakFixture,
  badges: noBadgesEarnedFixture,
};

export function toPathListFixture(views: readonly PathProgressView[]): PathListView {
  const xp = views.reduce((sum, v) => sum + v.totals.xp, 0);
  const activePathCount = views.filter((v) => v.path.status === "active").length;
  const archivedPathCount = views.filter((v) => v.path.status === "archived").length;
  const streak = views[0]?.streak ?? zeroStreakFixture;

  return {
    paths: views
      .filter((v) => v.path.status === "active")
      .map((v) => {
        const currentStep = v.current
          ? (v.chapters.flatMap((c) => c.steps).find((s) => s.id === v.current?.stepId)?.title ??
            null)
          : null;
        return {
          ...v.path,
          done: v.totals.done,
          total: v.totals.total,
          xp: v.totals.xp,
          xpTotal: v.totals.xpTotal,
          chapterCount: v.chapters.length,
          currentStepTitle: currentStep,
          openBranchCount: v.activeFrontiers.length,
        };
      }),
    totals: {
      xp,
      activePathCount,
      archivedPathCount,
    },
    streak,
  };
}

export const defaultPathListFixture: PathListView = toPathListFixture([progressFixture]);
export const emptyPathListFixture: PathListView = toPathListFixture([]);

function withAllStepsDoneExcept(skipStepIds: ReadonlySet<string>): PathProgressView {
  let current: PathProgressView["current"] = null;
  const chapters = progressFixture.chapters.map((chapter) => {
    const steps = chapter.steps.map((step) => {
      const done = !skipStepIds.has(step.id);
      const method = done
        ? (step.completionMethod ?? (step.completionMode === "quiz" ? "override" : "manual"))
        : null;
      return {
        ...step,
        completedAt: done ? (step.completedAt ?? "2026-11-19T12:00:00.000Z") : null,
        completionMethod: method,
      };
    });
    if (current === null) {
      const next = steps.find((step) => step.completedAt === null);
      if (next) current = { chapterId: chapter.id, stepId: next.id };
    }
    return { ...chapter, steps, done: steps.filter((s) => s.completedAt !== null).length };
  });

  const hydratedChapters = withSequentialLockState(
    chapters.map((chapter) => ({
      ...chapter,
      isCurrent: chapter.id === current?.chapterId,
    })),
  );
  const allSteps = hydratedChapters.flatMap((c) => c.steps);
  const xp = allSteps.reduce((sum, s) => sum + (s.completedAt ? s.xp : 0), 0);
  const done = allSteps.filter((s) => s.completedAt !== null).length;

  return {
    ...progressFixture,
    chapters: hydratedChapters,
    current,
    activeFrontiers: current ? [current] : [],
    totals: {
      xp,
      xpTotal: progressFixture.totals.xpTotal,
      done,
      total: allSteps.length,
    },
    learnerTotals: {
      ...progressFixture.learnerTotals,
      xp,
    },
    badges: badgesForChapters(hydratedChapters),
  };
}

export const completeProgressFixture: PathProgressView = withAllStepsDoneExcept(new Set());

export const lastChapterOneStepFixture: PathProgressView = withAllStepsDoneExcept(
  new Set(["run-owasp-juice-shop", ...progressFixture.chapters[1].steps.map((step) => step.id)]),
);

export const lastStepOfPathFixture: PathProgressView = withAllStepsDoneExcept(
  new Set(["write-first-semgrep-rules"]),
);

const branchingChaptersRaw: ChapterView[] = [
  {
    id: "ch-http-basics",
    number: 1,
    orderIndex: 0,
    title: "HTTP Security Foundations",
    description: "Requests, headers, and trust boundaries.",
    xpTotal: 100,
    done: 2,
    total: 2,
    isCurrent: false,
    lockState: "unlocked",
    prerequisiteChapterIds: [],
    summaryGeneratedAt: null,
    steps: [
      {
        id: "step-http-headers",
        number: 1,
        orderIndex: 0,
        title: "Inspect security headers",
        studyBriefMarkdown: "Check HSTS, X-Content-Type-Options, and cookie policies.",
        xp: 50,
        completionMode: "quiz",
        completedAt: "2026-11-18T10:00:00.000Z",
        completionMethod: "quiz",
        lockState: "unlocked",
        resources: [
          {
            id: "res-http-headers",
            orderIndex: 0,
            title: "MDN HTTP Security Headers",
            url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers",
            kind: "docs",
            domain: "developer.mozilla.org",
            ogImageUrl: null,
          },
        ],
      },
      {
        id: "step-cookie-flags",
        number: 2,
        orderIndex: 1,
        title: "Harden session cookie flags",
        studyBriefMarkdown: "Enforce HttpOnly, Secure, and SameSite=Lax on session cookies.",
        xp: 50,
        completionMode: "manual",
        completedAt: "2026-11-19T10:00:00.000Z",
        completionMethod: "manual",
        lockState: "unlocked",
        resources: [],
      },
    ],
  },
  {
    id: "ch-xss-defense",
    number: 2,
    orderIndex: 1,
    title: "Frontend XSS Defense",
    description: "Prevent script injection with CSP and context encoding.",
    xpTotal: 100,
    done: 1,
    total: 2,
    isCurrent: true,
    lockState: "unlocked",
    prerequisiteChapterIds: ["ch-http-basics"],
    summaryGeneratedAt: null,
    steps: [
      {
        id: "step-xss-encoding",
        number: 1,
        orderIndex: 0,
        title: "Contextual output encoding",
        studyBriefMarkdown: "Escape user data separately for HTML text, attributes, and URLs.",
        xp: 50,
        completionMode: "quiz",
        completedAt: "2026-11-20T11:00:00.000Z",
        completionMethod: "override",
        lockState: "unlocked",
        resources: [],
      },
      {
        id: "step-csp-policy",
        number: 2,
        orderIndex: 1,
        title: "Enforce Content Security Policy",
        studyBriefMarkdown: "Configure strict nonce-based CSP headers without unsafe-inline.",
        xp: 50,
        completionMode: "manual",
        completedAt: null,
        completionMethod: null,
        lockState: "unlocked",
        resources: [
          {
            id: "res-csp",
            orderIndex: 0,
            title: "MDN Content Security Policy",
            url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP",
            kind: "docs",
            domain: "developer.mozilla.org",
            ogImageUrl: null,
          },
        ],
      },
    ],
  },
  {
    id: "ch-sqli-defense",
    number: 3,
    orderIndex: 2,
    title: "Backend API Hardening",
    description: "Parameterized queries and authorization boundaries.",
    xpTotal: 100,
    done: 0,
    total: 2,
    isCurrent: false,
    lockState: "unlocked",
    prerequisiteChapterIds: ["ch-http-basics"],
    summaryGeneratedAt: null,
    steps: [
      {
        id: "step-sqli-params",
        number: 1,
        orderIndex: 0,
        title: "Parameterize SQL queries",
        studyBriefMarkdown: "Bind untrusted query parameters safely to prevent injection.",
        xp: 50,
        completionMode: "quiz",
        completedAt: null,
        completionMethod: null,
        lockState: "unlocked",
        resources: [],
      },
      {
        id: "step-authz-checks",
        number: 2,
        orderIndex: 1,
        title: "Enforce resource ownership checks",
        studyBriefMarkdown: "Verify object-level authorization inside every mutation handler.",
        xp: 50,
        completionMode: "manual",
        completedAt: null,
        completionMethod: null,
        lockState: "locked",
        resources: [],
      },
    ],
  },
  {
    id: "ch-security-capstone",
    number: 4,
    orderIndex: 3,
    title: "Security Review Capstone",
    description: "Threat-model a full-stack release.",
    xpTotal: 150,
    done: 0,
    total: 2,
    isCurrent: false,
    lockState: "locked",
    prerequisiteChapterIds: ["ch-xss-defense", "ch-sqli-defense"],
    summaryGeneratedAt: null,
    steps: [
      {
        id: "step-capstone-audit",
        number: 1,
        orderIndex: 0,
        title: "Perform full-stack threat review",
        studyBriefMarkdown: "Combine client CSP validation and server query audits.",
        xp: 100,
        completionMode: "manual",
        completedAt: null,
        completionMethod: null,
        lockState: "locked",
        resources: [],
      },
      {
        id: "step-capstone-quiz",
        number: 2,
        orderIndex: 1,
        title: "Architecture defense check",
        studyBriefMarkdown: "Verify defense-in-depth trade-offs under adversarial scenarios.",
        xp: 50,
        completionMode: "quiz",
        completedAt: null,
        completionMethod: null,
        lockState: "locked",
        resources: [],
      },
    ],
  },
];

export const branchingProgressFixture: PathProgressView = {
  path: {
    id: "path-branching",
    intakeId: null,
    title: "AppSec Architecture",
    description: "Parallel browser and server security tracks.",
    status: "active",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-11-20T12:00:00.000Z",
  },
  chapters: branchingChaptersRaw,
  totals: {
    xp: 150,
    xpTotal: 450,
    done: 3,
    total: 8,
  },
  learnerTotals: {
    xp: 250,
    activePathCount: 2,
    archivedPathCount: 0,
  },
  current: {
    chapterId: "ch-xss-defense",
    stepId: "step-csp-policy",
  },
  activeFrontiers: [
    {
      chapterId: "ch-xss-defense",
      stepId: "step-csp-policy",
    },
    {
      chapterId: "ch-sqli-defense",
      stepId: "step-sqli-params",
    },
  ],
  streak: defaultStreakFixture,
  badges: badgesForChapters(branchingChaptersRaw),
};

export const defaultHomeFixture: HomeView = {
  totals: {
    xp: progressFixture.learnerTotals.xp,
    activePathCount: 1,
    archivedPathCount: 0,
    activeStepsDone: progressFixture.totals.done,
    activeStepsTotal: progressFixture.totals.total,
    activeBadgesEarned: badgesFixture.filter((badge) => badge.earnedAt !== null).length,
    activeBadgesTotal: badgesFixture.length,
    stepsCompletedThisWeek: 0,
  },
  streak: defaultStreakFixture,
  paths: [
    {
      ...progressFixture.path,
      done: progressFixture.totals.done,
      total: progressFixture.totals.total,
      xp: progressFixture.totals.xp,
      xpTotal: progressFixture.totals.xpTotal,
      chapterCount: progressFixture.chapters.length,
      currentStepTitle: "Apprentice labs: SSRF",
      openBranchCount: 1,
      lastActivityAt: progressFixture.path.updatedAt,
    },
  ],
  continueStudying: {
    pathId: progressFixture.path.id,
    pathTitle: progressFixture.path.title,
    chapterId: "ch-learn-attacks",
    chapterTitle: "Learn the attacks",
    chapterDone: 2,
    chapterTotal: 5,
    stepId: "apprentice-ssrf",
    stepNumber: 3,
    stepTitle: "Apprentice labs: SSRF",
    studyBriefMarkdown:
      "Learn how server-side request forgery coerces backends into calling internal services and metadata endpoints.",
    xp: 50,
    completionMode: "quiz",
    openBranchCount: 1,
  },
  allActivePathsComplete: false,
  closestBadge: {
    pathId: progressFixture.path.id,
    pathTitle: progressFixture.path.title,
    chapterNumber: 1,
    badge: badgesFixture[1] as BadgeView,
  },
  attention: {
    failedQuizzes: [],
    pendingChapterSummaries: [],
  },
  recentActivity: [
    {
      kind: "completed_step",
      pathId: progressFixture.path.id,
      pathTitle: progressFixture.path.title,
      stepId: "apprentice-authentication",
      stepTitle: "Apprentice labs: Authentication",
      method: "override",
      xp: 50,
      occurredAt: "2026-11-19T12:00:00.000Z",
    },
    {
      kind: "completed_step",
      pathId: progressFixture.path.id,
      pathTitle: progressFixture.path.title,
      stepId: "apprentice-sql-injection",
      stepTitle: "Apprentice labs: SQL injection",
      method: "quiz",
      xp: 50,
      occurredAt: "2026-11-02T12:00:00.000Z",
    },
    {
      kind: "earned_badge",
      pathId: progressFixture.path.id,
      pathTitle: progressFixture.path.title,
      badgeId: "first-step",
      badgeTitle: "First Step",
      occurredAt: "2026-11-02T12:00:00.000Z",
    },
  ],
};
