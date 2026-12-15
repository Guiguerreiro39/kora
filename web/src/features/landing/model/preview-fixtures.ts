import type { StreakView } from "@/shared/api/generated/models/streakView";

export type PreviewToolTab = "study-guide" | "tutor" | "quiz" | "notes";

export interface PreviewBranchChapter {
  id: string;
  label: string;
  title: string;
  status: "complete" | "unlocked" | "locked";
  prerequisiteNote: string;
  summary: string;
}

export interface PreviewStudyGuide {
  heading: string;
  concept: string;
  workedExample: string;
  pitfall: string;
}

export interface PreviewTutorFollowUp {
  id: string;
  prompt: string;
  reply: string;
}

export interface PreviewTutorExchange {
  learnerQuestion: string;
  tutorReply: string;
  groundingNote: string;
  followUps: ReadonlyArray<PreviewTutorFollowUp>;
}

export interface PreviewQuizOption {
  id: string;
  label: string;
  correct: boolean;
  feedback: string;
}

export interface PreviewQuizQuestion {
  stem: string;
  options: ReadonlyArray<PreviewQuizOption>;
  passCriteria: string;
}

export interface PreviewMilestone {
  badgeName: string;
  chapterNumeral: number;
  glyph: "numeral" | "flag";
  lockedDescription: string;
  earnedDescription: string;
}

export interface WorkspacePreviewTopic {
  id: string;
  title: string;
  chapterTitle: string;
  chapterDone: number;
  chapterTotal: number;
  prerequisiteLabel: string;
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
    initialNote: string;
  };
  ledger: {
    pathXp: number;
    chaptersDone: number;
    chaptersTotal: number;
    verifiedResources: number;
    streak: StreakView;
    milestone: PreviewMilestone;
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
    chapterTitle: "Chapter 2: Server-Side Exploitation",
    chapterDone: 4,
    chapterTotal: 6,
    prerequisiteLabel: "Ch. 1",
    prerequisiteTitle: "HTTP & Auth Foundations",
    branches: [
      {
        id: "ch-2a",
        label: "Ch. 2a",
        title: "Server-Side Exploitation",
        status: "unlocked",
        prerequisiteNote: "Unlocked by Ch. 1",
        summary: "Active Branch: SSRF, deserialization sinks, and outbound egress isolation.",
      },
      {
        id: "ch-2b",
        label: "Ch. 2b",
        title: "Browser Trust Boundaries",
        status: "unlocked",
        prerequisiteNote: "Parallel Branch",
        summary: "Parallel Branch: SameSite cookies, CSP nonces, and postMessage origin checks.",
      },
    ],
    dependentChapter: {
      id: "ch-3",
      label: "Ch. 3",
      title: "Incident Triage & Hardening",
      status: "locked",
      prerequisiteNote: "1/2 Prerequisites complete",
      summary: "Unlocks after both Ch. 2a and Ch. 2b reach 100% Completion.",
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
          "Regex host filters miss octal and hex IP forms (0177.0.0.1) as well as IPv4-mapped IPv6 addresses (::ffff:127.0.0.1).",
      },
      tutor: {
        learnerQuestion:
          "Why is checking url.hostname against an allowlist not enough if I disable redirects?",
        tutorReply:
          "If an attacker controls DNS for an allowed domain, the first lookup can return a public IP during validation and a TTL=0 record can resolve to 169.254.169.254 when the HTTP client opens the TCP socket.",
        groundingNote: "Grounded in Study Guide and Notes, isolated from Quiz answers",
        followUps: [
          {
            id: "ssrf-imds",
            prompt: "Does IMDSv2 eliminate the need for egress IP validation?",
            reply:
              "IMDSv2 blocks simple GET requests to the AWS metadata endpoint by requiring a PUT session token, but your fetcher can still reach internal admin ports, Redis instances, or link-local services unless the socket dialer blocks private ranges.",
          },
          {
            id: "ssrf-proxy",
            prompt: "When should I route webhooks through a dedicated egress proxy instead?",
            reply:
              "Use a dedicated egress proxy in a separate network namespace whenever multiple services make user-supplied outbound requests. Centralizing DNS resolution and CIDR blocking prevents every new HTTP client from re-implementing dialer hooks.",
          },
        ],
      },
      quiz: {
        stem: "Which control stops both DNS rebinding and 302 redirect SSRF on a webhook fetcher?",
        options: [
          {
            id: "opt-block-literal",
            label: "Block the literal string 169.254.169.254 before calling fetch",
            correct: false,
            feedback:
              "String checks fail against alternate IP encodings, DNS rebinding after the pre-check, and 302 redirects to internal addresses.",
          },
          {
            id: "opt-dialer-check",
            label:
              "Enforce destination IP checks inside the socket dialer and reject cross-origin redirects",
            correct: true,
            feedback:
              "Validating the resolved IP at dial time closes the DNS rebinding window, and rejecting redirects stops a public host from bouncing the client onto an internal endpoint.",
          },
          {
            id: "opt-force-https",
            label: "Strip query parameters and force HTTPS on the initial URL",
            correct: false,
            feedback:
              "Forcing HTTPS on the first hop does not stop a valid TLS host from redirecting or resolving to a private network address.",
          },
        ],
        passCriteria: "Select the right control to record Step Completion (+50 XP).",
      },
      initialNote: `### SSRF defense checklist

- Validate resolved IP inside the **socket dialer**, not only before \`fetch()\`.
- Block \`127.0.0.0/8\`, \`169.254.0.0/16\`, RFC 1918 ranges, and IPv4-mapped IPv6 literals.
- Disable automatic \`3xx\` redirects on webhook clients.`,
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
      milestone: {
        badgeName: "Chapter 2 Badge",
        chapterNumeral: 2,
        glyph: "numeral",
        lockedDescription: "Finish all 6 Steps in Server-Side Exploitation to close this ring.",
        earnedDescription: "Server-Side Exploitation complete. Badge ring closed.",
      },
    },
  },
  {
    id: "rust-systems-programming",
    title: "Rust Systems Programming",
    chapterTitle: "Chapter 2: Ownership & Lifetimes",
    chapterDone: 3,
    chapterTotal: 5,
    prerequisiteLabel: "Ch. 1",
    prerequisiteTitle: "Stack, Heap & Moves",
    branches: [
      {
        id: "ch-2a",
        label: "Ch. 2a",
        title: "Ownership & Lifetimes",
        status: "unlocked",
        prerequisiteNote: "Unlocked by Ch. 1",
        summary: "Active Branch: non-lexical lifetimes, variance, and interior mutability guards.",
      },
      {
        id: "ch-2b",
        label: "Ch. 2b",
        title: "Traits & Zero-Cost Abstractions",
        status: "unlocked",
        prerequisiteNote: "Parallel Branch",
        summary: "Parallel Branch: monomorphization, trait objects, and associated type bounds.",
      },
    ],
    dependentChapter: {
      id: "ch-3",
      label: "Ch. 3",
      title: "Async Tokio & Lock-Free Channels",
      status: "locked",
      prerequisiteNote: "1/2 Prerequisites complete",
      summary: "Unlocks after both Ch. 2a and Ch. 2b reach 100% Completion.",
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
          "Rust allows multiple &T shared references or a single &mut T exclusive reference. Non-lexical lifetimes end a borrow at its last use rather than the closing brace.",
        workedExample:
          "Split struct fields into independent methods or wrap small Copy counters in Cell<usize> instead of holding a RefMut across helper calls.",
        pitfall:
          "Holding a RefCell::borrow_mut() guard across a callback that re-reads the same cell triggers a runtime panic.",
      },
      tutor: {
        learnerQuestion:
          "When should I pick Cell<T> instead of RefCell<T> for single-threaded shared state?",
        tutorReply:
          "Use Cell<T> when T is Copy and you only need get() or set() by value. It carries zero runtime borrow flags and cannot panic, unlike RefCell<T> which hands out interior references.",
        groundingNote: "Grounded in Study Guide and Notes, isolated from Quiz answers",
        followUps: [
          {
            id: "rust-reentrant",
            prompt: "How do I avoid borrow panics when a callback needs to mutate shared state?",
            reply:
              "Keep every borrow_mut() scope tight: clone or extract the small data you need, drop the RefMut guard explicitly before invoking any external callback, and re-borrow only after the callback returns.",
          },
          {
            id: "rust-send",
            prompt: "Why does the compiler reject sharing RefCell<T> across threads?",
            reply:
              "RefCell tracks its borrow counter with a plain non-atomic Cell<isize>. Concurrent updates from two threads would race on that counter, so RefCell is intentionally !Sync; use Mutex<T> or RwLock<T> across threads.",
          },
        ],
      },
      quiz: {
        stem: "Why does returning a reference derived from RefCell::borrow() require returning Ref<'_, T>?",
        options: [
          {
            id: "opt-heap-move",
            label: "Because RefCell moves the inner value onto the heap on every read",
            correct: false,
            feedback:
              "RefCell stores its value inline without heap allocation; the wrapper exists for lifetime-scoped borrow tracking.",
          },
          {
            id: "opt-ref-guard",
            label: "Because the Ref guard maintains the runtime shared-borrow count until dropped",
            correct: true,
            feedback:
              "Ref<'_, T> decrements the RefCell borrow flag in its Drop implementation, ensuring no mutable borrow can overlap while the reference is alive.",
          },
          {
            id: "opt-nll-disabled",
            label: "Because Rust disables non-lexical lifetimes inside generic structs",
            correct: false,
            feedback:
              "Non-lexical lifetimes still apply to generic structs; RefCell needs a RAII guard because its aliasing check happens at runtime.",
          },
        ],
        passCriteria: "Select the right invariant to record Step Completion (+50 XP).",
      },
      initialNote: `### Interior mutability rules

- Prefer \`Cell<T>\` for \`Copy\` counters: zero borrow flags, cannot panic.
- Drop \`RefMut\` guards **before** calling closures or trait callbacks.
- Switch to \`Mutex<T>\` or atomics once state crosses thread boundaries.`,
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
      milestone: {
        badgeName: "Chapter 2 Badge",
        chapterNumeral: 2,
        glyph: "numeral",
        lockedDescription: "Finish all 5 Steps in Ownership & Lifetimes to close this ring.",
        earnedDescription: "Ownership & Lifetimes complete. Badge ring closed.",
      },
    },
  },
  {
    id: "kubernetes-cloud-infrastructure",
    title: "Kubernetes & Cloud Infrastructure",
    chapterTitle: "Chapter 2: Pod Scheduling & Isolation",
    chapterDone: 2,
    chapterTotal: 5,
    prerequisiteLabel: "Ch. 1",
    prerequisiteTitle: "Control Plane & etcd",
    branches: [
      {
        id: "ch-2a",
        label: "Ch. 2a",
        title: "Pod Scheduling & Isolation",
        status: "unlocked",
        prerequisiteNote: "Unlocked by Ch. 1",
        summary: "Active Branch: cgroup limits, QoS eviction order, and PodDisruptionBudgets.",
      },
      {
        id: "ch-2b",
        label: "Ch. 2b",
        title: "Ingress, DNS & CNI Routing",
        status: "unlocked",
        prerequisiteNote: "Parallel Branch",
        summary:
          "Parallel Branch: kube-proxy eBPF datapaths, CoreDNS caching, and NetworkPolicies.",
      },
    ],
    dependentChapter: {
      id: "ch-3",
      label: "Ch. 3",
      title: "Zero-Downtime Rollouts & Observability",
      status: "locked",
      prerequisiteNote: "1/2 Prerequisites complete",
      summary: "Unlocks after both Ch. 2a and Ch. 2b reach 100% Completion.",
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
          "Set requests equal to limits for memory on stateful Pods (Guaranteed memory) while sizing CPU requests from p95 steady-state utilization.",
        pitfall:
          "A PodDisruptionBudget with minAvailable set to 100% blocks voluntary node drains indefinitely during cluster upgrades.",
      },
      tutor: {
        learnerQuestion:
          "Should I remove CPU limits completely if CFS quota throttling hurts tail latency?",
        tutorReply:
          "Only when noisy-neighbor contention is bounded by node-level sizing. Otherwise keep CPU requests accurate for scheduling and benchmark p99 latency with and without limits.",
        groundingNote: "Grounded in Study Guide and Notes, isolated from Quiz answers",
        followUps: [
          {
            id: "k8s-eviction",
            prompt: "How does kubelet decide which Pod to evict first under node memory pressure?",
            reply:
              "Kubelet evicts BestEffort Pods first, then Burstable Pods exceeding their memory request, and only evicts Guaranteed Pods if the system itself runs out of memory or a container exceeds its own limit.",
          },
          {
            id: "k8s-pdb",
            prompt:
              "What happens when a Deployment has 1 replica and a PDB sets maxUnavailable: 0?",
            reply:
              "Voluntary evictions such as kubectl drain stall forever because the Eviction API refuses to disrupt the single Pod. Leave at least one disruption slot or scale to two replicas for upgrade safety.",
          },
        ],
      },
      quiz: {
        stem: "Which resource configuration gives a Pod the Guaranteed QoS class?",
        options: [
          {
            id: "opt-guaranteed",
            label: "Every container sets identical CPU and memory requests and limits",
            correct: true,
            feedback:
              "Kubernetes assigns Guaranteed only when every container in the Pod defines both CPU and memory limits equal to their requests.",
          },
          {
            id: "opt-mem-only",
            label: "Only memory limits are set while CPU remains burstable",
            correct: false,
            feedback:
              "Setting memory limits without matching CPU requests and limits places the Pod in the Burstable QoS class instead of Guaranteed.",
          },
          {
            id: "opt-pdb-zero",
            label: "A PodDisruptionBudget specifies maxUnavailable: 0",
            correct: false,
            feedback:
              "PodDisruptionBudgets govern voluntary evictions like node drains; they do not change a Pod's QoS class.",
          },
        ],
        passCriteria: "Verify the QoS rule to record Step Completion (+50 XP).",
      },
      initialNote: `### Node resource guardrails

- **CPU** is compressible (throttled via \`cpu.max\`); **memory** is incompressible (kernel OOMKill at \`memory.max\`).
- Stateful services need \`requests == limits\` for predictable eviction priority.
- Never pair a 1-replica Deployment with \`minAvailable: 100%\`.`,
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
      milestone: {
        badgeName: "Chapter 2 Badge",
        chapterNumeral: 2,
        glyph: "numeral",
        lockedDescription: "Finish all 5 Steps in Pod Scheduling & Isolation to close this ring.",
        earnedDescription: "Pod Scheduling & Isolation complete. Badge ring closed.",
      },
    },
  },
  {
    id: "sql-database-internals",
    title: "SQL & Database Internals",
    chapterTitle: "Chapter 2: B-Tree Storage & MVCC",
    chapterDone: 5,
    chapterTotal: 6,
    prerequisiteLabel: "Ch. 1",
    prerequisiteTitle: "Pages, Slotted Buffers & WAL",
    branches: [
      {
        id: "ch-2a",
        label: "Ch. 2a",
        title: "B-Tree Storage & MVCC",
        status: "unlocked",
        prerequisiteNote: "Unlocked by Ch. 1",
        summary: "Final Step: finish Step 06 to complete Ch. 2a and unlock Ch. 3.",
      },
      {
        id: "ch-2b",
        label: "Ch. 2b",
        title: "Cost-Based Query Planning",
        status: "complete",
        prerequisiteNote: "Complete",
        summary: "Completed Branch: histogram selectivity, join reordering, and index-only scans.",
      },
    ],
    dependentChapter: {
      id: "ch-3",
      label: "Ch. 3",
      title: "Vacuum Tuning & Lock Contention",
      status: "locked",
      prerequisiteNote: "1/2 Prerequisites complete",
      summary: "Unlocks immediately once Step 06 finishes Ch. 2a.",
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
          "Why did lowering fillfactor not improve our HOT update rate on the orders table?",
        tutorReply:
          "Check whether the UPDATE touches any column referenced by a B-Tree or GIN index. Even a single indexed column forces new index entries and breaks HOT eligibility.",
        groundingNote: "Grounded in Study Guide and Notes, isolated from Quiz answers",
        followUps: [
          {
            id: "sql-stats",
            prompt: "Which catalog view lets me measure the live HOT update ratio?",
            reply:
              "Query pg_stat_user_tables and compare n_tup_hot_upd against n_tup_upd. A ratio well below 80% on an update-heavy table usually points to either full pages or an indexed column changing on every write.",
          },
          {
            id: "sql-fillfactor",
            prompt: "Does changing fillfactor rewrite existing heap pages immediately?",
            reply:
              "No. ALTER TABLE SET (fillfactor = 80) only affects future page splits and inserts until existing pages are rewritten by VACUUM FULL, CLUSTER, or pg_repack.",
          },
        ],
      },
      quiz: {
        stem: "Which condition prevents PostgreSQL from performing a Heap-Only Tuple (HOT) update?",
        options: [
          {
            id: "opt-same-page",
            label: "The updated row fits in free space on the same 8 KB heap page",
            correct: false,
            feedback:
              "Having free space on the same 8 KB heap page is a requirement that enables HOT updates rather than preventing them.",
          },
          {
            id: "opt-indexed-col",
            label: "The UPDATE modifies a column included in any index on the table",
            correct: true,
            feedback:
              "Modifying any indexed column requires inserting new index entries pointing to the updated tuple, which disqualifies the write from a HOT chain.",
          },
          {
            id: "opt-read-committed",
            label: "The transaction runs under READ COMMITTED isolation",
            correct: false,
            feedback:
              "HOT eligibility depends on same-page space and unchanged index keys, not on READ COMMITTED isolation.",
          },
        ],
        passCriteria: "Pass Step 06 to close Chapter 2, earn the Badge, and unlock Chapter 3.",
      },
      initialNote: `### PostgreSQL HOT update diagnostics

- Measure \`n_tup_hot_upd / n_tup_upd\` in \`pg_stat_user_tables\`.
- Keep \`fillfactor\` around \`80\` on high-churn tables so new tuple versions fit on the same 8 KB page.
- Audit indexes on \`updated_at\` and status columns before adding secondary B-Trees.`,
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
      milestone: {
        badgeName: "Chapter 2 Badge",
        chapterNumeral: 2,
        glyph: "numeral",
        lockedDescription: "1 Step left in B-Tree Storage & MVCC to close this ring.",
        earnedDescription: "B-Tree Storage & MVCC complete. Chapter 3 Prerequisites ready.",
      },
    },
  },
];
