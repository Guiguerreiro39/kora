import type { StreakView } from "@/shared/api/generated/models/streakView";

export type PreviewToolTab = "study-guide" | "tutor" | "quiz";

export interface PreviewBranchChapter {
  id: string;
  label: string;
  title: string;
  status: "complete" | "unlocked" | "locked";
  prerequisiteNote: string;
}

export interface PreviewStudyGuide {
  heading: string;
  concept: string;
  workedExample: string;
  pitfall: string;
}

export interface PreviewTutorExchange {
  learnerQuestion: string;
  tutorReply: string;
  groundingNote: string;
}

export interface PreviewQuizQuestion {
  stem: string;
  options: ReadonlyArray<{ label: string; selected?: boolean }>;
  passCriteria: string;
}

export interface WorkspacePreviewTopic {
  id: string;
  title: string;
  chapterTitle: string;
  chapterDone: number;
  chapterTotal: number;
  prerequisiteTitle: string;
  branches: ReadonlyArray<PreviewBranchChapter>;
  dependentChapter: PreviewBranchChapter;
  nextStep: {
    number: string;
    title: string;
    mode: "Quiz check" | "Hands-on";
    xp: number;
    studyBrief: string;
    resourceDomain: string;
    resourceTitle: string;
  };
  tools: {
    studyGuide: PreviewStudyGuide;
    tutor: PreviewTutorExchange;
    quiz: PreviewQuizQuestion;
  };
  ledger: {
    pathXp: number;
    chaptersDone: number;
    chaptersTotal: number;
    verifiedResources: number;
    streak: StreakView;
  };
}

function buildWeeks(countedFlags: ReadonlyArray<boolean>) {
  const startDates = [
    "2026-09-28",
    "2026-10-05",
    "2026-10-12",
    "2026-10-19",
    "2026-10-26",
    "2026-11-02",
    "2026-11-09",
    "2026-11-16",
    "2026-11-23",
    "2026-11-30",
    "2026-12-07",
    "2026-12-14",
  ];
  return startDates.map((weekStart, index) => ({
    weekStart,
    counted: countedFlags[index] ?? false,
  }));
}

export const WORKSPACE_PREVIEW_TOPICS: ReadonlyArray<WorkspacePreviewTopic> = [
  {
    id: "web-application-security",
    title: "Web Application Security",
    chapterTitle: "Chapter 2 — Server-Side Exploitation",
    chapterDone: 4,
    chapterTotal: 6,
    prerequisiteTitle: "Ch. 1 — HTTP & Auth Foundations",
    branches: [
      {
        id: "ch-2a",
        label: "Ch. 2a",
        title: "Server-Side Exploitation",
        status: "unlocked",
        prerequisiteNote: "Unlocked by Ch. 1",
      },
      {
        id: "ch-2b",
        label: "Ch. 2b",
        title: "Browser Trust Boundaries",
        status: "unlocked",
        prerequisiteNote: "Parallel Branch",
      },
    ],
    dependentChapter: {
      id: "ch-3",
      label: "Ch. 3",
      title: "Incident Triage & Hardening",
      status: "locked",
      prerequisiteNote: "1/2 Prerequisites complete",
    },
    nextStep: {
      number: "05",
      title: "Prevent Server-Side Request Forgery across cloud metadata endpoints",
      mode: "Quiz check",
      xp: 50,
      studyBrief:
        "Trace how DNS rebinding, HTTP redirects, and IPv6-mapped IPv4 literals bypass naive hostname allowlists before isolating egress through an explicit proxy.",
      resourceDomain: "portswigger.net",
      resourceTitle: "SSRF defense & IP parsing edge cases",
    },
    tools: {
      studyGuide: {
        heading: "Core invariant: validate resolved IP after final socket dial",
        concept:
          "Checking a URL string before fetch leaves a time-of-check to time-of-use window when DNS records rotate or redirects target 169.254.169.254.",
        workedExample:
          "Pin an egress resolver hook that rejects loopback, link-local, and RFC 1918 ranges on the connected socket and disables automatic 3xx redirects.",
        pitfall:
          "Regex host filters miss octal/hex IP forms (0177.0.0.1) and IPv4-mapped IPv6 addresses (::ffff:127.0.0.1).",
      },
      tutor: {
        learnerQuestion:
          "Why isn’t checking url.hostname against an allowlist enough if I disable redirects?",
        tutorReply:
          "If an attacker controls DNS for an allowed domain, the first lookup can return a public IP during validation and TTL=0 can resolve to 169.254.169.254 when the HTTP client opens the TCP socket.",
        groundingNote: "Grounded in Study Guide & Resource — isolated from Quiz answers",
      },
      quiz: {
        stem: "Which control stops both DNS rebinding and 302 redirect SSRF on a webhook fetcher?",
        options: [
          { label: "Block the literal string 169.254.169.254 before calling fetch" },
          {
            label:
              "Enforce destination IP checks inside the socket dialer and reject cross-origin redirects",
            selected: true,
          },
          { label: "Strip query parameters and force HTTPS on the initial URL" },
        ],
        passCriteria: "Pass 4/5 questions to record Completion (+50 XP)",
      },
    },
    ledger: {
      pathXp: 450,
      chaptersDone: 1,
      chaptersTotal: 4,
      verifiedResources: 14,
      streak: {
        current: 4,
        longest: 6,
        thisWeekCounted: false,
        weekClosesAt: "2026-12-20T23:59:59Z",
        weeks: buildWeeks([
          false,
          true,
          true,
          false,
          true,
          false,
          false,
          true,
          true,
          true,
          true,
          false,
        ]),
      },
    },
  },
  {
    id: "rust-systems-programming",
    title: "Rust Systems Programming",
    chapterTitle: "Chapter 2 — Ownership & Lifetimes",
    chapterDone: 3,
    chapterTotal: 5,
    prerequisiteTitle: "Ch. 1 — Stack, Heap & Moves",
    branches: [
      {
        id: "ch-2a",
        label: "Ch. 2a",
        title: "Ownership & Lifetimes",
        status: "unlocked",
        prerequisiteNote: "Unlocked by Ch. 1",
      },
      {
        id: "ch-2b",
        label: "Ch. 2b",
        title: "Traits & Zero-Cost Abstractions",
        status: "unlocked",
        prerequisiteNote: "Parallel Branch",
      },
    ],
    dependentChapter: {
      id: "ch-3",
      label: "Ch. 3",
      title: "Async Tokio & Lock-Free Channels",
      status: "locked",
      prerequisiteNote: "1/2 Prerequisites complete",
    },
    nextStep: {
      number: "04",
      title: "Eliminate aliasing bugs with non-lexical lifetimes and interior mutability",
      mode: "Quiz check",
      xp: 50,
      studyBrief:
        "Distinguish compile-time borrow-checker proofs from runtime RefCell borrow flags so shared state never panics across re-entrant call paths.",
      resourceDomain: "doc.rust-lang.org",
      resourceTitle: "The Rustonomicon: Subtyping and Variance",
    },
    tools: {
      studyGuide: {
        heading: "Core invariant: aliasing XOR mutability",
        concept:
          "Rust allows multiple &T shared references or a single &mut T exclusive reference. Non-lexical lifetimes end a borrow at its last use rather than lexical scope end.",
        workedExample:
          "Split struct fields into independent methods or wrap small Copy counters in Cell<usize> instead of holding a RefMut across helper calls.",
        pitfall:
          "Holding a RefCell::borrow_mut() guard across a callback that re-reads the same cell triggers a runtime panic.",
      },
      tutor: {
        learnerQuestion:
          "When should I pick Cell<T> instead of RefCell<T> for single-threaded shared state?",
        tutorReply:
          "Use Cell<T> when T is Copy and you only need get() or set() by value—it has zero runtime borrow flags and cannot panic, unlike RefCell<T> which hands out interior references.",
        groundingNote: "Grounded in Study Guide & Notes — isolated from Quiz answers",
      },
      quiz: {
        stem: "Why does returning a reference derived from RefCell::borrow() require returning Ref<'_, T>?",
        options: [
          { label: "Because RefCell moves the inner value onto the heap on every read" },
          {
            label: "Because the Ref guard maintains the runtime shared-borrow count until dropped",
            selected: true,
          },
          { label: "Because Rust disables non-lexical lifetimes inside generic structs" },
        ],
        passCriteria: "Pass 4/5 questions to record Completion (+50 XP)",
      },
    },
    ledger: {
      pathXp: 350,
      chaptersDone: 1,
      chaptersTotal: 4,
      verifiedResources: 11,
      streak: {
        current: 3,
        longest: 5,
        thisWeekCounted: false,
        weekClosesAt: "2026-12-20T23:59:59Z",
        weeks: buildWeeks([
          true,
          false,
          true,
          true,
          false,
          false,
          true,
          false,
          true,
          true,
          true,
          false,
        ]),
      },
    },
  },
  {
    id: "kubernetes-cloud-infrastructure",
    title: "Kubernetes & Cloud Infrastructure",
    chapterTitle: "Chapter 2 — Pod Scheduling & Isolation",
    chapterDone: 2,
    chapterTotal: 5,
    prerequisiteTitle: "Ch. 1 — Control Plane & etcd",
    branches: [
      {
        id: "ch-2a",
        label: "Ch. 2a",
        title: "Pod Scheduling & Isolation",
        status: "unlocked",
        prerequisiteNote: "Unlocked by Ch. 1",
      },
      {
        id: "ch-2b",
        label: "Ch. 2b",
        title: "Ingress, DNS & CNI Routing",
        status: "unlocked",
        prerequisiteNote: "Parallel Branch",
      },
    ],
    dependentChapter: {
      id: "ch-3",
      label: "Ch. 3",
      title: "Zero-Downtime Rollouts & Observability",
      status: "locked",
      prerequisiteNote: "1/2 Prerequisites complete",
    },
    nextStep: {
      number: "03",
      title: "Separate CPU throttling from OOMKills using QoS classes and PodDisruptionBudgets",
      mode: "Hands-on",
      xp: 50,
      studyBrief:
        "Inspect cgroup memory.max vs cpu.max enforcement on a live node and pair Guaranteed memory limits with realistic PDB minAvailable budgets.",
      resourceDomain: "kubernetes.io",
      resourceTitle: "Configure Quality of Service for Pods",
    },
    tools: {
      studyGuide: {
        heading: "Core invariant: compressible CPU vs incompressible memory",
        concept:
          "Exceeding a CPU limit throttles CFS quota without killing the container, whereas exceeding memory.max triggers an immediate kernel OOMKill.",
        workedExample:
          "Set requests == limits for memory on stateful Pods (Guaranteed memory) while sizing CPU requests from p95 steady-state utilization.",
        pitfall:
          "A PodDisruptionBudget with minAvailable: 100% blocks voluntary node drains indefinitely during cluster upgrades.",
      },
      tutor: {
        learnerQuestion:
          "Should I remove CPU limits completely if CFS quota throttling hurts tail latency?",
        tutorReply:
          "Only when noisy-neighbor contention is bounded by node-level sizing; otherwise keep CPU requests accurate for scheduling and benchmark p99 latency with and without limits.",
        groundingNote: "Grounded in Study Guide & Resource — isolated from Quiz answers",
      },
      quiz: {
        stem: "Which resource configuration gives a Pod the Guaranteed QoS class?",
        options: [
          {
            label: "Every container sets identical CPU and memory requests and limits",
            selected: true,
          },
          { label: "Only memory limits are set while CPU remains burstable" },
          { label: "A PodDisruptionBudget specifies maxUnavailable: 0" },
        ],
        passCriteria: "Pass 4/5 questions or tick off lab deliverable (+50 XP)",
      },
    },
    ledger: {
      pathXp: 300,
      chaptersDone: 1,
      chaptersTotal: 4,
      verifiedResources: 12,
      streak: {
        current: 5,
        longest: 5,
        thisWeekCounted: false,
        weekClosesAt: "2026-12-20T23:59:59Z",
        weeks: buildWeeks([
          false,
          false,
          true,
          false,
          true,
          false,
          true,
          true,
          true,
          true,
          true,
          false,
        ]),
      },
    },
  },
  {
    id: "sql-database-internals",
    title: "SQL & Database Internals",
    chapterTitle: "Chapter 2 — B-Tree Storage & MVCC",
    chapterDone: 5,
    chapterTotal: 6,
    prerequisiteTitle: "Ch. 1 — Pages, Slotted Buffers & WAL",
    branches: [
      {
        id: "ch-2a",
        label: "Ch. 2a",
        title: "B-Tree Storage & MVCC",
        status: "unlocked",
        prerequisiteNote: "Unlocked by Ch. 1",
      },
      {
        id: "ch-2b",
        label: "Ch. 2b",
        title: "Cost-Based Query Planning",
        status: "unlocked",
        prerequisiteNote: "Parallel Branch",
      },
    ],
    dependentChapter: {
      id: "ch-3",
      label: "Ch. 3",
      title: "Vacuum Tuning & Lock Contention",
      status: "locked",
      prerequisiteNote: "1/2 Prerequisites complete",
    },
    nextStep: {
      number: "06",
      title: "Diagnose write amplification in secondary B-Tree indexes and HOT updates",
      mode: "Quiz check",
      xp: 50,
      studyBrief:
        "Follow how PostgreSQL tuple versions stay on the same heap page with Heap-Only Tuple (HOT) chains only when no indexed column changes.",
      resourceDomain: "postgresql.org",
      resourceTitle: "Heap-Only Tuples (HOT) & page fillfactor",
    },
    tools: {
      studyGuide: {
        heading: "Core invariant: MVCC updates append new tuple versions",
        concept:
          "Because PostgreSQL keeps old row versions visible to concurrent snapshots, every update writes a new heap tuple and must update every index unless HOT applies.",
        workedExample:
          "Lower table fillfactor to 80 on update-heavy tables and drop redundant indexes on frequently mutated status columns to keep HOT ratios high.",
        pitfall:
          "Indexing a frequently updated updated_at column disables HOT updates across every unrelated column in that row.",
      },
      tutor: {
        learnerQuestion:
          "Why didn’t lowering fillfactor improve our HOT update rate on the orders table?",
        tutorReply:
          "Check whether the UPDATE touches any column referenced by a B-Tree or GIN index—even a single indexed column forces new index entries and breaks HOT eligibility.",
        groundingNote: "Grounded in Study Guide & Resource — isolated from Quiz answers",
      },
      quiz: {
        stem: "Which condition prevents PostgreSQL from performing a Heap-Only Tuple (HOT) update?",
        options: [
          { label: "The updated row fits in free space on the same 8 KB heap page" },
          {
            label: "The UPDATE modifies a column included in any index on the table",
            selected: true,
          },
          { label: "The transaction runs under READ COMMITTED isolation" },
        ],
        passCriteria: "Pass 4/5 questions to record Completion (+50 XP)",
      },
    },
    ledger: {
      pathXp: 550,
      chaptersDone: 1,
      chaptersTotal: 4,
      verifiedResources: 16,
      streak: {
        current: 6,
        longest: 6,
        thisWeekCounted: false,
        weekClosesAt: "2026-12-20T23:59:59Z",
        weeks: buildWeeks([
          false,
          true,
          false,
          true,
          false,
          true,
          true,
          true,
          true,
          true,
          true,
          false,
        ]),
      },
    },
  },
];
