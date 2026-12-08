// THROWAWAY PROTOTYPE (#98): Realistic branching Path fixtures and #96 derived state engine.
// Vocabulary strictly follows GLOSSARY.md (Path, Chapter, Step, Prerequisite, Branch, Quiz, Completion, XP, Chapter Summary).

export type SkillTreeVariantKey = "A" | "B" | "C";
export type SkillTreePresetKey = "diamond" | "dual-root" | "linear";

export const SKILL_TREE_VARIANTS = [
  { key: "A", name: "Top-Down Tree + Inspector" },
  { key: "B", name: "Horizontal Rail + Ledger" },
  { key: "C", name: "Tier Ledger + Inline" },
] as const;

export interface PrototypeStep {
  id: string;
  number: string;
  title: string;
  kind: "quiz" | "manual";
  xp: number;
  summary: string;
  estimatedMinutes: number;
}

export interface PrototypeChapter {
  id: string;
  title: string;
  description: string;
  orderIndex: number;
  prerequisiteChapterIds: string[];
  branchLabel?: string;
  summaryPreview: string;
  steps: PrototypeStep[];
}

export interface SkillTreePreset {
  key: SkillTreePresetKey;
  label: string;
  pathTitle: string;
  pathDescription: string;
  defaultCompletedStepIds: string[];
  chapters: PrototypeChapter[];
}

export type ChapterStatus = "completed" | "in-progress" | "available" | "locked";

export interface DerivedStep extends PrototypeStep {
  completed: boolean;
  lockState: "unlocked" | "locked";
  preservedWhileLocked: boolean;
}

export interface DerivedChapter {
  id: string;
  title: string;
  description: string;
  orderIndex: number;
  prerequisiteChapterIds: string[];
  unlocksChapterIds: string[];
  branchLabel?: string;
  summaryPreview: string;
  lockState: "unlocked" | "locked";
  status: ChapterStatus;
  done: number;
  total: number;
  xpEarned: number;
  xpTotal: number;
  satisfiedPrereqCount: number;
  totalPrereqCount: number;
  missingPrereqIds: string[];
  summaryAvailable: boolean;
  activeStepId: string | null;
  steps: DerivedStep[];
}

export interface DerivedSkillTreeState {
  preset: SkillTreePreset;
  chapters: DerivedChapter[];
  chapterById: Record<string, DerivedChapter>;
  totals: {
    done: number;
    total: number;
    xpEarned: number;
    xpTotal: number;
    completedChapters: number;
    unlockedChapters: number;
    inProgressChapters: number;
    lockedChapters: number;
  };
  /** Number of Chapters whose Steps are complete while downstream Chapters wait. */
  hasUpstreamUntickPreservation: boolean;
}

export const SKILL_TREE_PRESETS: Record<SkillTreePresetKey, SkillTreePreset> = {
  diamond: {
    key: "diamond",
    label: "Diamond + Branches",
    pathTitle: "Web Application Security",
    pathDescription:
      "Master core browser, cryptographic, and server injection mechanics, then combine them in full-stack threat reviews.",
    defaultCompletedStepIds: [
      "st-found-1",
      "st-found-2",
      "st-found-3",
      "st-crypto-1",
      "st-crypto-2",
    ],
    chapters: [
      {
        id: "ch-foundations",
        title: "HTTP, Sessions & Trust Boundaries",
        description: "Trace requests, cookies, and server-side state across modern web apps.",
        orderIndex: 0,
        prerequisiteChapterIds: [],
        summaryPreview:
          "Key takeaways: HTTP is stateless by default, so cookie flags (HttpOnly, SameSite, Secure) and explicit server-side session binding define every trust boundary.",
        steps: [
          {
            id: "st-found-1",
            number: "01",
            title: "Map request lifecycles & proxies",
            kind: "quiz",
            xp: 50,
            estimatedMinutes: 18,
            summary: "Follow headers and host trust across CDNs, reverse proxies, and app servers.",
          },
          {
            id: "st-found-2",
            number: "02",
            title: "Audit session cookie flags locally",
            kind: "manual",
            xp: 60,
            estimatedMinutes: 25,
            summary: "Inspect DevTools cookies to verify HttpOnly, Secure, and SameSite behavior.",
          },
          {
            id: "st-found-3",
            number: "03",
            title: "Classify client vs. server trust boundaries",
            kind: "quiz",
            xp: 50,
            estimatedMinutes: 20,
            summary: "Distinguish untrusted browser inputs from authoritative server claims.",
          },
        ],
      },
      {
        id: "ch-crypto",
        title: "Applied Cryptography & Signing",
        description: "Verify HMACs, JWT signatures, password hashing, and key rotation.",
        orderIndex: 1,
        prerequisiteChapterIds: ["ch-foundations"],
        branchLabel: "Cryptography Branch",
        summaryPreview:
          "Key takeaways: Never roll custom primitives; verify algorithms explicitly on JWT headers and isolate signing keys from verification paths.",
        steps: [
          {
            id: "st-crypto-1",
            number: "01",
            title: "Symmetric AEAD vs. HMAC integrity",
            kind: "quiz",
            xp: 60,
            estimatedMinutes: 22,
            summary: "Choose authenticated encryption and understand nonce reuse failure modes.",
          },
          {
            id: "st-crypto-2",
            number: "02",
            title: "Verify JWT signature checks in lab fixture",
            kind: "manual",
            xp: 75,
            estimatedMinutes: 30,
            summary: "Patch an algorithm-confusion bug and confirm signature enforcement.",
          },
          {
            id: "st-crypto-3",
            number: "03",
            title: "Argon2id & key rotation trade-offs",
            kind: "quiz",
            xp: 60,
            estimatedMinutes: 20,
            summary: "Configure memory-hard password hashing and dual-key grace periods.",
          },
        ],
      },
      {
        id: "ch-cors",
        title: "CORS, Same-Origin Policy & Browser Defenses",
        description: "Control cross-origin reads, preflight rules, and CSP directives.",
        orderIndex: 2,
        prerequisiteChapterIds: ["ch-foundations"],
        branchLabel: "Browser Security Branch",
        summaryPreview:
          "Key takeaways: SOP blocks cross-origin reads, not simple writes; misconfigured Access-Control-Allow-Origin reflection with credentials leaks sensitive state.",
        steps: [
          {
            id: "st-cors-1",
            number: "01",
            title: "Same-Origin Policy vs. CORS headers",
            kind: "quiz",
            xp: 55,
            estimatedMinutes: 20,
            summary: "Differentiate simple requests, preflighted verbs, and credentialed reads.",
          },
          {
            id: "st-cors-2",
            number: "02",
            title: "Exploit reflected origin & null trust",
            kind: "manual",
            xp: 75,
            estimatedMinutes: 28,
            summary: "Test wildcard regex flaws and sandboxed iframe null-origin bypasses.",
          },
          {
            id: "st-cors-3",
            number: "03",
            title: "Author strict CSP & framing policies",
            kind: "quiz",
            xp: 55,
            estimatedMinutes: 22,
            summary: "Combine nonces, frame-ancestors, and trusted types cleanly.",
          },
        ],
      },
      {
        id: "ch-injection",
        title: "SQL, Query & Auth Injection",
        description: "Eliminate parser confusion across SQL builders, ORMs, and auth claims.",
        orderIndex: 3,
        prerequisiteChapterIds: ["ch-foundations"],
        branchLabel: "Server Injection Branch",
        summaryPreview:
          "Key takeaways: Parameterized queries separate data from AST structure; dynamic identifiers and JSON operators still need strict allowlists.",
        steps: [
          {
            id: "st-inj-1",
            number: "01",
            title: "Parameterized queries vs. identifier escape",
            kind: "quiz",
            xp: 60,
            estimatedMinutes: 20,
            summary: "Spot where bind parameters stop working—ORDER BY, table names, and LIKE.",
          },
          {
            id: "st-inj-2",
            number: "02",
            title: "Harden dynamic filter builder",
            kind: "manual",
            xp: 80,
            estimatedMinutes: 35,
            summary: "Replace string-concatenated sort keys with a typed schema allowlist.",
          },
          {
            id: "st-inj-3",
            number: "03",
            title: "OAuth state, redirect URI & token injection",
            kind: "quiz",
            xp: 60,
            estimatedMinutes: 25,
            summary: "Prevent open-redirect chains and PKCE downgrade attacks.",
          },
        ],
      },
      {
        id: "ch-chaining",
        title: "Cross-Origin Token & Crypto Attacks",
        description: "Chain browser origin flaws with weak signing and token leakage.",
        orderIndex: 4,
        prerequisiteChapterIds: ["ch-crypto", "ch-cors"],
        summaryPreview:
          "Key takeaways: Token leakage through CORS or Referer headers turns weak short-lived signing assumptions into persistent account takeover.",
        steps: [
          {
            id: "st-chain-1",
            number: "01",
            title: "Trace token exfiltration over loose CORS",
            kind: "quiz",
            xp: 70,
            estimatedMinutes: 25,
            summary: "Combine credentialed cross-origin reads with bearer token replay.",
          },
          {
            id: "st-chain-2",
            number: "02",
            title: "Reproduce postMessage origin spoofing",
            kind: "manual",
            xp: 90,
            estimatedMinutes: 35,
            summary: "Intercept signed payload messages when targetOrigin uses a wildcard.",
          },
          {
            id: "st-chain-3",
            number: "03",
            title: "Design token binding & rotation controls",
            kind: "quiz",
            xp: 70,
            estimatedMinutes: 25,
            summary: "Bound blast radius when browser isolation fails.",
          },
        ],
      },
      {
        id: "ch-hardening",
        title: "Defense-in-Depth & API Hardening",
        description: "Layer rate limits, schema validation, and least-privilege DB roles.",
        orderIndex: 5,
        prerequisiteChapterIds: ["ch-injection"],
        summaryPreview:
          "Key takeaways: Runtime schema boundaries, least-privilege DB roles, and anomaly logging turn single bugs into contained failures.",
        steps: [
          {
            id: "st-hard-1",
            number: "01",
            title: "Least-privilege DB roles & row scoping",
            kind: "manual",
            xp: 75,
            estimatedMinutes: 30,
            summary: "Separate migration roles from runtime app queries.",
          },
          {
            id: "st-hard-2",
            number: "02",
            title: "Idempotency & abuse rate limiting",
            kind: "quiz",
            xp: 65,
            estimatedMinutes: 22,
            summary: "Protect auth and mutation endpoints without breaking legitimate retries.",
          },
        ],
      },
      {
        id: "ch-capstone",
        title: "End-to-End Application Threat Review",
        description: "Audit a multi-service web architecture and prioritize remediation.",
        orderIndex: 6,
        prerequisiteChapterIds: ["ch-chaining", "ch-hardening"],
        summaryPreview:
          "Key takeaways: Threat modeling connects browser, crypto, and data-layer findings into ranked engineering fixes.",
        steps: [
          {
            id: "st-cap-1",
            number: "01",
            title: "Draft attack tree across client & API",
            kind: "manual",
            xp: 100,
            estimatedMinutes: 40,
            summary: "Document realistic exploit chains and verification criteria.",
          },
          {
            id: "st-cap-2",
            number: "02",
            title: "Capstone security review synthesis",
            kind: "quiz",
            xp: 120,
            estimatedMinutes: 30,
            summary: "Validate mitigation sequencing and regression tests.",
          },
        ],
      },
    ],
  },
  "dual-root": {
    key: "dual-root",
    label: "Dual-Root Entry",
    pathTitle: "Cloud & Container Security",
    pathDescription:
      "Start from either Linux isolation primitives or cloud IAM policies, then converge on Kubernetes workload security.",
    defaultCompletedStepIds: ["st-iam-1", "st-iam-2", "st-lin-1"],
    chapters: [
      {
        id: "ch-linux",
        title: "Linux Kernel & Namespaces",
        description: "Isolate processes with cgroups, seccomp, and capability drops.",
        orderIndex: 0,
        prerequisiteChapterIds: [],
        branchLabel: "Host Track",
        summaryPreview:
          "Namespaces isolate visibility; cgroups bound resources; seccomp filters syscalls.",
        steps: [
          {
            id: "st-lin-1",
            number: "01",
            title: "PID, mount, and network namespaces",
            kind: "quiz",
            xp: 60,
            estimatedMinutes: 20,
            summary: "Inspect kernel isolation boundaries from inside a container.",
          },
          {
            id: "st-lin-2",
            number: "02",
            title: "Drop Linux capabilities in pod spec",
            kind: "manual",
            xp: 75,
            estimatedMinutes: 25,
            summary: "Verify minimal CAP_DROP ALL with selective grants.",
          },
        ],
      },
      {
        id: "ch-iam",
        title: "IAM & Cloud Identity Policies",
        description:
          "Evaluate policy evaluation order, trust policies, and short-lived credentials.",
        orderIndex: 1,
        prerequisiteChapterIds: [],
        branchLabel: "Identity Track",
        summaryPreview: "Explicit denies always win; scope assume-role trust conditions tightly.",
        steps: [
          {
            id: "st-iam-1",
            number: "01",
            title: "Policy evaluation & explicit deny precedence",
            kind: "quiz",
            xp: 55,
            estimatedMinutes: 18,
            summary: "Trace permission boundaries vs. session policies.",
          },
          {
            id: "st-iam-2",
            number: "02",
            title: "Audit cross-account assume-role trust",
            kind: "manual",
            xp: 70,
            estimatedMinutes: 25,
            summary: "Lock down ExternalId and confused-deputy conditions.",
          },
        ],
      },
      {
        id: "ch-runtime",
        title: "Container Runtime Hardening",
        description: "Lock root filesystems, image provenance, and runtime syscall profiles.",
        orderIndex: 2,
        prerequisiteChapterIds: ["ch-linux"],
        summaryPreview:
          "Read-only rootfs and signed images prevent trivial post-exploit persistence.",
        steps: [
          {
            id: "st-run-1",
            number: "01",
            title: "Verify distroless & SBOM signatures",
            kind: "manual",
            xp: 75,
            estimatedMinutes: 30,
            summary: "Enforce admission checks on image digests.",
          },
          {
            id: "st-run-2",
            number: "02",
            title: "Seccomp & AppArmor enforcement",
            kind: "quiz",
            xp: 65,
            estimatedMinutes: 20,
            summary: "Block risky syscalls without breaking app startup.",
          },
        ],
      },
      {
        id: "ch-k8s",
        title: "Kubernetes RBAC & Workload Identity",
        description: "Bind OIDC service accounts to scoped cloud roles without static secrets.",
        orderIndex: 3,
        prerequisiteChapterIds: ["ch-linux", "ch-iam"],
        summaryPreview: "Avoid automounted tokens where pods need no API server access.",
        steps: [
          {
            id: "st-k8s-1",
            number: "01",
            title: "Least-privilege ClusterRole bindings",
            kind: "quiz",
            xp: 70,
            estimatedMinutes: 22,
            summary: "Spot privilege escalation via secrets or pods/exec verbs.",
          },
          {
            id: "st-k8s-2",
            number: "02",
            title: "Configure OIDC workload identity federation",
            kind: "manual",
            xp: 85,
            estimatedMinutes: 35,
            summary: "Replace static cloud keys with short-lived projected tokens.",
          },
        ],
      },
      {
        id: "ch-ir",
        title: "Multi-Cluster Incident Response",
        description: "Contain compromised pods, revoke federated sessions, and preserve forensics.",
        orderIndex: 4,
        prerequisiteChapterIds: ["ch-runtime", "ch-k8s"],
        summaryPreview:
          "Isolate network egress first, snapshot volatile state, then rotate workload identity.",
        steps: [
          {
            id: "st-ir-1",
            number: "01",
            title: "Quarantine pod with NetworkPolicy",
            kind: "manual",
            xp: 90,
            estimatedMinutes: 30,
            summary: "Cut C2 egress while keeping forensic logs intact.",
          },
          {
            id: "st-ir-2",
            number: "02",
            title: "Post-incident containment review",
            kind: "quiz",
            xp: 90,
            estimatedMinutes: 25,
            summary: "Sequence credential revocation and cluster admission hardening.",
          },
        ],
      },
    ],
  },
  linear: {
    key: "linear",
    label: "Linear Legacy",
    pathTitle: "Network Fundamentals",
    pathDescription:
      "A single-chain linear Path expressed cleanly as a special case of the unified DAG model.",
    defaultCompletedStepIds: ["st-net-1", "st-net-2", "st-net-3"],
    chapters: [
      {
        id: "ch-net-1",
        title: "Packet Framing & Addressing",
        description: "Understand Ethernet frames, IPv4/IPv6 subnets, and routing tables.",
        orderIndex: 0,
        prerequisiteChapterIds: [],
        summaryPreview: "Routers forward by longest-prefix match; ARP resolves local L2 neighbors.",
        steps: [
          {
            id: "st-net-1",
            number: "01",
            title: "CIDR subnetting & routing lookups",
            kind: "quiz",
            xp: 50,
            estimatedMinutes: 18,
            summary: "Compute network boundaries and default gateway hops.",
          },
          {
            id: "st-net-2",
            number: "02",
            title: "Capture local ARP & ICMP traffic",
            kind: "manual",
            xp: 60,
            estimatedMinutes: 22,
            summary: "Inspect packet headers in a local capture.",
          },
        ],
      },
      {
        id: "ch-net-2",
        title: "TCP, UDP & TLS Handshakes",
        description: "Trace reliable streams, congestion control, and encrypted session setup.",
        orderIndex: 1,
        prerequisiteChapterIds: ["ch-net-1"],
        summaryPreview: "TLS 1.3 completes encrypted key exchange in 1-RTT with forward secrecy.",
        steps: [
          {
            id: "st-net-3",
            number: "01",
            title: "Three-way handshake & state machine",
            kind: "quiz",
            xp: 55,
            estimatedMinutes: 20,
            summary: "Diagnose SYN retries, TIME_WAIT, and resets.",
          },
          {
            id: "st-net-4",
            number: "02",
            title: "Verify TLS 1.3 certificate chain",
            kind: "manual",
            xp: 65,
            estimatedMinutes: 25,
            summary: "Check SAN matching and ALPN negotiation.",
          },
          {
            id: "st-net-5",
            number: "03",
            title: "QUIC & UDP trade-offs",
            kind: "quiz",
            xp: 55,
            estimatedMinutes: 18,
            summary: "Compare head-of-line blocking in HTTP/2 vs. HTTP/3.",
          },
        ],
      },
      {
        id: "ch-net-3",
        title: "DNS Resolution & BGP Security",
        description: "Follow recursive lookups, DNSSEC validation, and prefix hijacking defenses.",
        orderIndex: 2,
        prerequisiteChapterIds: ["ch-net-2"],
        summaryPreview: "RPKI route origin validation stops accidental and malicious prefix leaks.",
        steps: [
          {
            id: "st-net-6",
            number: "01",
            title: "Recursive vs. authoritative DNS caching",
            kind: "quiz",
            xp: 60,
            estimatedMinutes: 20,
            summary: "Trace TTL behavior and cache poisoning protections.",
          },
          {
            id: "st-net-7",
            number: "02",
            title: "Inspect DNSSEC trust chain",
            kind: "manual",
            xp: 70,
            estimatedMinutes: 25,
            summary: "Validate DS and RRSIG records on a live domain.",
          },
        ],
      },
      {
        id: "ch-net-4",
        title: "Zero-Trust Segmentation & Firewalls",
        description: "Design stateful egress rules, mutual TLS meshes, and bastionless access.",
        orderIndex: 3,
        prerequisiteChapterIds: ["ch-net-3"],
        summaryPreview: "Verify identity at every hop rather than trusting flat internal subnets.",
        steps: [
          {
            id: "st-net-8",
            number: "01",
            title: "Default-deny egress & mTLS enforcement",
            kind: "quiz",
            xp: 75,
            estimatedMinutes: 24,
            summary: "Replace IP allowlists with authenticated service identities.",
          },
        ],
      },
    ],
  },
};

export function getUpstreamUntickDemoStepIds(): string[] {
  // Complete Foundations (3), Crypto (missing st-crypto-2 manual!), CORS (3), AND Step 1 of Chaining!
  // This demonstrates #96's upstream-untick invariant: ch-chaining re-locks (1/2 prereqs),
  // while st-chain-1 remains completed & unlocked ("Preserved").
  return [
    "st-found-1",
    "st-found-2",
    "st-found-3",
    "st-crypto-1",
    "st-crypto-3",
    "st-cors-1",
    "st-cors-2",
    "st-cors-3",
    "st-chain-1",
  ];
}

export function deriveSkillTreeState(
  preset: SkillTreePreset,
  completedStepIds: ReadonlySet<string>,
): DerivedSkillTreeState {
  const unlocksByChapter = new Map<string, string[]>();
  for (const ch of preset.chapters) {
    unlocksByChapter.set(ch.id, []);
  }
  for (const ch of preset.chapters) {
    for (const prereqId of ch.prerequisiteChapterIds) {
      unlocksByChapter.get(prereqId)?.push(ch.id);
    }
  }

  // First pass: per-chapter raw completion counts
  const rawCompletion = new Map<string, { done: number; total: number; isComplete: boolean }>();
  for (const ch of preset.chapters) {
    const done = ch.steps.filter((s) => completedStepIds.has(s.id)).length;
    const total = ch.steps.length;
    rawCompletion.set(ch.id, { done, total, isComplete: total > 0 && done === total });
  }

  // Second pass: #96 strict AND prerequisites & step lock derivations
  const chapterById: Record<string, DerivedChapter> = {};
  const derivedChapters: DerivedChapter[] = [];

  let totalDone = 0;
  let totalSteps = 0;
  let totalXpEarned = 0;
  let totalXp = 0;
  let completedChapters = 0;
  let unlockedChapters = 0;
  let inProgressChapters = 0;
  let lockedChapters = 0;
  let hasUpstreamUntickPreservation = false;

  for (const ch of preset.chapters) {
    const missingPrereqIds = ch.prerequisiteChapterIds.filter(
      (prereqId) => !rawCompletion.get(prereqId)?.isComplete,
    );
    const totalPrereqCount = ch.prerequisiteChapterIds.length;
    const satisfiedPrereqCount = totalPrereqCount - missingPrereqIds.length;
    const lockState: "unlocked" | "locked" = missingPrereqIds.length === 0 ? "unlocked" : "locked";

    const done = ch.steps.filter((s) => completedStepIds.has(s.id)).length;
    const total = ch.steps.length;
    const xpEarned = ch.steps.reduce((acc, s) => acc + (completedStepIds.has(s.id) ? s.xp : 0), 0);
    const xpTotal = ch.steps.reduce((acc, s) => acc + s.xp, 0);

    let status: ChapterStatus;
    if (lockState === "locked") {
      status = "locked";
      lockedChapters += 1;
    } else if (done === total && total > 0) {
      status = "completed";
      completedChapters += 1;
      unlockedChapters += 1;
    } else if (done > 0) {
      status = "in-progress";
      inProgressChapters += 1;
      unlockedChapters += 1;
    } else {
      status = "available";
      unlockedChapters += 1;
    }

    let firstIncompleteAssigned = false;
    let activeStepId: string | null = null;
    const derivedSteps: DerivedStep[] = ch.steps.map((step) => {
      const completed = completedStepIds.has(step.id);
      let stepLockState: "unlocked" | "locked";
      if (completed) {
        // #96 invariant: completed Steps stay unlocked & readable even if upstream untick re-locked the Chapter
        stepLockState = "unlocked";
      } else if (lockState === "locked") {
        stepLockState = "locked";
      } else if (!firstIncompleteAssigned) {
        firstIncompleteAssigned = true;
        stepLockState = "unlocked";
        activeStepId = step.id;
      } else {
        stepLockState = "locked";
      }

      const preservedWhileLocked = lockState === "locked" && completed;
      if (preservedWhileLocked) {
        hasUpstreamUntickPreservation = true;
      }

      return {
        ...step,
        completed,
        lockState: stepLockState,
        preservedWhileLocked,
      };
    });

    totalDone += done;
    totalSteps += total;
    totalXpEarned += xpEarned;
    totalXp += xpTotal;

    const derived: DerivedChapter = {
      id: ch.id,
      title: ch.title,
      description: ch.description,
      orderIndex: ch.orderIndex,
      prerequisiteChapterIds: ch.prerequisiteChapterIds,
      unlocksChapterIds: unlocksByChapter.get(ch.id) ?? [],
      branchLabel: ch.branchLabel,
      summaryPreview: ch.summaryPreview,
      lockState,
      status,
      done,
      total,
      xpEarned,
      xpTotal,
      satisfiedPrereqCount,
      totalPrereqCount,
      missingPrereqIds,
      summaryAvailable: lockState === "unlocked" || done > 0,
      activeStepId,
      steps: derivedSteps,
    };

    derivedChapters.push(derived);
    chapterById[ch.id] = derived;
  }

  return {
    preset,
    chapters: derivedChapters,
    chapterById,
    totals: {
      done: totalDone,
      total: totalSteps,
      xpEarned: totalXpEarned,
      xpTotal: totalXp,
      completedChapters,
      unlockedChapters,
      inProgressChapters,
      lockedChapters,
    },
    hasUpstreamUntickPreservation,
  };
}
