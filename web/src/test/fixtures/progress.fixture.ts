import type { BadgeView } from "@/shared/api/generated/models/badgeView";
import type { PhaseView } from "@/shared/api/generated/models/phaseView";
import type { ProgressView } from "@/shared/api/generated/models/progressView";

/** Mockup 05-badges: First Step earned on 2 Nov 2026, the other seven locked in file order. */
export const badgesFixture: BadgeView[] = [
  {
    id: "first-step",
    name: "First Step",
    description: "Complete your first Step.",
    glyph: "flag",
    rule: { kind: "firstCompletion" },
    ruleLabel: "Unlocks when you complete your first Step.",
    earnedAt: "2026-11-02T12:00:00.000Z",
    progress: null,
  },
  {
    id: "learned-the-attacks",
    name: "Learned the attacks",
    description: "Complete all 28 Steps in phase 1.",
    glyph: "numeral",
    rule: { kind: "phaseComplete", phaseId: "p1-learn-the-attacks" },
    ruleLabel: "Unlocks when you complete all 28 Steps in phase 1.",
    earnedAt: null,
    progress: { done: 8, total: 28 },
  },
  {
    id: "proved-it",
    name: "Proved it",
    description: "Complete all 9 Steps in phase 2.",
    glyph: "numeral",
    rule: { kind: "phaseComplete", phaseId: "p2-prove-it" },
    ruleLabel: "Unlocks when you complete all 9 Steps in phase 2.",
    earnedAt: null,
    progress: { done: 0, total: 9 },
  },
  {
    id: "bscp-passed",
    name: "BSCP passed",
    description: "Complete “Pass the BSCP exam” in phase 2.",
    glyph: "award",
    rule: { kind: "stepComplete", stepId: "pass-bscp-exam" },
    ruleLabel: "Unlocks when you complete “Pass the BSCP exam”, phase 2.",
    earnedAt: null,
    progress: null,
  },
  {
    id: "first-report",
    name: "First report",
    description: "Complete “Submit your first bug bounty report” in phase 2.",
    glyph: "bug",
    rule: { kind: "stepComplete", stepId: "submit-first-bug-bounty-report" },
    ruleLabel: "Unlocks when you complete “Submit your first bug bounty report”, phase 2.",
    earnedAt: null,
    progress: null,
  },
  {
    id: "first-write-up",
    name: "First write-up",
    description: "Complete “Publish write-up #1” in phase 2.",
    glyph: "pen",
    rule: { kind: "stepComplete", stepId: "publish-write-up-1" },
    ruleLabel: "Unlocks when you complete “Publish write-up #1”, phase 2.",
    earnedAt: null,
    progress: null,
  },
  {
    id: "got-the-title",
    name: "Got the title",
    description: "Complete all 8 Steps in phase 3.",
    glyph: "numeral",
    rule: { kind: "phaseComplete", phaseId: "p3-get-the-title" },
    ruleLabel: "Unlocks when you complete all 8 Steps in phase 3.",
    earnedAt: null,
    progress: { done: 0, total: 8 },
  },
  {
    id: "kept-going",
    name: "Kept going",
    description: "Complete all 3 Steps in phase 4.",
    glyph: "numeral",
    rule: { kind: "phaseComplete", phaseId: "p4-if-still-blocked" },
    ruleLabel: "Unlocks when you complete all 3 Steps in phase 4.",
    earnedAt: null,
    progress: { done: 0, total: 3 },
  },
];

/** The same Badges before the first Completion: nothing earned, Phase 1 at 0/28. */
export const noBadgesEarnedFixture: BadgeView[] = badgesFixture.map((badge) => ({
  ...badge,
  earnedAt: null,
  progress: badge.id === "learned-the-attacks" ? { done: 0, total: 28 } : badge.progress,
}));

/** Mockup home state: first 8 apprentice Steps done, 400 XP, current is SSRF. */
export const progressFixture: ProgressView = {
  phases: [
    {
      id: "p1-learn-the-attacks",
      number: 1,
      title: "Learn the attacks",
      months: "0 to 3",
      xpTotal: 1400,
      done: 8,
      total: 28,
      isCurrent: true,
      steps: [
        {
          id: "apprentice-sql-injection",
          number: 1,
          title: "Apprentice labs: SQL injection",
          xp: 50,
          resources: [
            {
              title: "SQL injection",
              url: "https://portswigger.net/web-security/sql-injection",
              domain: "portswigger.net",
            },
          ],
          completedAt: "2026-11-19T12:00:00.000Z",
        },
        {
          id: "apprentice-authentication",
          number: 2,
          title: "Apprentice labs: Authentication",
          xp: 50,
          resources: [
            {
              title: "Authentication vulnerabilities",
              url: "https://portswigger.net/web-security/authentication",
              domain: "portswigger.net",
            },
          ],
          completedAt: "2026-11-19T12:00:00.000Z",
        },
        {
          id: "apprentice-path-traversal",
          number: 3,
          title: "Apprentice labs: Path traversal",
          xp: 50,
          resources: [
            {
              title: "Path traversal",
              url: "https://portswigger.net/web-security/file-path-traversal",
              domain: "portswigger.net",
            },
          ],
          completedAt: "2026-11-19T12:00:00.000Z",
        },
        {
          id: "apprentice-os-command-injection",
          number: 4,
          title: "Apprentice labs: OS command injection",
          xp: 50,
          resources: [
            {
              title: "OS command injection",
              url: "https://portswigger.net/web-security/os-command-injection",
              domain: "portswigger.net",
            },
          ],
          completedAt: "2026-11-19T12:00:00.000Z",
        },
        {
          id: "apprentice-business-logic",
          number: 5,
          title: "Apprentice labs: Business logic vulnerabilities",
          xp: 50,
          resources: [
            {
              title: "Business logic vulnerabilities",
              url: "https://portswigger.net/web-security/logic-flaws",
              domain: "portswigger.net",
            },
          ],
          completedAt: "2026-11-19T12:00:00.000Z",
        },
        {
          id: "apprentice-information-disclosure",
          number: 6,
          title: "Apprentice labs: Information disclosure",
          xp: 50,
          resources: [
            {
              title: "Information disclosure vulnerabilities",
              url: "https://portswigger.net/web-security/information-disclosure",
              domain: "portswigger.net",
            },
          ],
          completedAt: "2026-11-19T12:00:00.000Z",
        },
        {
          id: "apprentice-access-control",
          number: 7,
          title: "Apprentice labs: Access control",
          xp: 50,
          resources: [
            {
              title: "Access control vulnerabilities and privilege escalation",
              url: "https://portswigger.net/web-security/access-control",
              domain: "portswigger.net",
            },
          ],
          completedAt: "2026-11-19T12:00:00.000Z",
        },
        {
          id: "apprentice-file-upload",
          number: 8,
          title: "Apprentice labs: File upload vulnerabilities",
          xp: 50,
          resources: [
            {
              title: "File upload vulnerabilities",
              url: "https://portswigger.net/web-security/file-upload",
              domain: "portswigger.net",
            },
          ],
          completedAt: "2026-11-19T12:00:00.000Z",
        },
        {
          id: "apprentice-ssrf",
          number: 9,
          title: "Apprentice labs: SSRF",
          xp: 50,
          resources: [
            {
              title: "Server-side request forgery (SSRF)",
              url: "https://portswigger.net/web-security/ssrf",
              domain: "portswigger.net",
            },
          ],
          completedAt: null,
        },
        {
          id: "apprentice-xxe",
          number: 10,
          title: "Apprentice labs: XXE injection",
          xp: 50,
          resources: [
            {
              title: "XML external entity (XXE) injection",
              url: "https://portswigger.net/web-security/xxe",
              domain: "portswigger.net",
            },
          ],
          completedAt: null,
        },
        {
          id: "apprentice-xss",
          number: 11,
          title: "Apprentice labs: XSS",
          xp: 50,
          resources: [
            {
              title: "Cross-site scripting (XSS)",
              url: "https://portswigger.net/web-security/cross-site-scripting",
              domain: "portswigger.net",
            },
          ],
          completedAt: null,
        },
        {
          id: "apprentice-csrf",
          number: 12,
          title: "Apprentice labs: CSRF",
          xp: 50,
          resources: [
            {
              title: "Cross-site request forgery (CSRF)",
              url: "https://portswigger.net/web-security/csrf",
              domain: "portswigger.net",
            },
          ],
          completedAt: null,
        },
        {
          id: "apprentice-clickjacking",
          number: 13,
          title: "Apprentice labs: Clickjacking",
          xp: 50,
          resources: [
            {
              title: "Clickjacking",
              url: "https://portswigger.net/web-security/clickjacking",
              domain: "portswigger.net",
            },
          ],
          completedAt: null,
        },
        {
          id: "apprentice-cors",
          number: 14,
          title: "Apprentice labs: CORS",
          xp: 50,
          resources: [
            {
              title: "Cross-origin resource sharing (CORS)",
              url: "https://portswigger.net/web-security/cors",
              domain: "portswigger.net",
            },
          ],
          completedAt: null,
        },
        {
          id: "practitioner-xss",
          number: 15,
          title: "Practitioner labs: XSS",
          xp: 50,
          resources: [
            {
              title: "Cross-site scripting (XSS)",
              url: "https://portswigger.net/web-security/cross-site-scripting",
              domain: "portswigger.net",
            },
          ],
          completedAt: null,
        },
        {
          id: "practitioner-csrf",
          number: 16,
          title: "Practitioner labs: CSRF",
          xp: 50,
          resources: [
            {
              title: "Cross-site request forgery (CSRF)",
              url: "https://portswigger.net/web-security/csrf",
              domain: "portswigger.net",
            },
          ],
          completedAt: null,
        },
        {
          id: "practitioner-dom-based",
          number: 17,
          title: "Practitioner labs: DOM-based",
          xp: 50,
          resources: [
            {
              title: "DOM-based vulnerabilities",
              url: "https://portswigger.net/web-security/dom-based",
              domain: "portswigger.net",
            },
          ],
          completedAt: null,
        },
        {
          id: "practitioner-cors",
          number: 18,
          title: "Practitioner labs: CORS",
          xp: 50,
          resources: [
            {
              title: "Cross-origin resource sharing (CORS)",
              url: "https://portswigger.net/web-security/cors",
              domain: "portswigger.net",
            },
          ],
          completedAt: null,
        },
        {
          id: "practitioner-clickjacking",
          number: 19,
          title: "Practitioner labs: Clickjacking",
          xp: 50,
          resources: [
            {
              title: "Clickjacking",
              url: "https://portswigger.net/web-security/clickjacking",
              domain: "portswigger.net",
            },
          ],
          completedAt: null,
        },
        {
          id: "practitioner-jwt",
          number: 20,
          title: "Practitioner labs: JWT",
          xp: 50,
          resources: [
            {
              title: "JWT attacks",
              url: "https://portswigger.net/web-security/jwt",
              domain: "portswigger.net",
            },
          ],
          completedAt: null,
        },
        {
          id: "practitioner-oauth",
          number: 21,
          title: "Practitioner labs: OAuth",
          xp: 50,
          resources: [
            {
              title: "OAuth 2.0 authentication vulnerabilities",
              url: "https://portswigger.net/web-security/oauth",
              domain: "portswigger.net",
            },
          ],
          completedAt: null,
        },
        {
          id: "practitioner-prototype-pollution",
          number: 22,
          title: "Practitioner labs: Prototype pollution",
          xp: 50,
          resources: [
            {
              title: "Prototype pollution",
              url: "https://portswigger.net/web-security/prototype-pollution",
              domain: "portswigger.net",
            },
          ],
          completedAt: null,
        },
        {
          id: "practitioner-access-control",
          number: 23,
          title: "Practitioner labs: Access control",
          xp: 50,
          resources: [
            {
              title: "Access control vulnerabilities and privilege escalation",
              url: "https://portswigger.net/web-security/access-control",
              domain: "portswigger.net",
            },
          ],
          completedAt: null,
        },
        {
          id: "read-owasp-top-10-2025",
          number: 24,
          title: "Read OWASP Top 10:2025 and its cheat sheets",
          xp: 50,
          resources: [
            {
              title: "OWASP Top 10:2025",
              url: "https://owasp.org/Top10/2025/",
              domain: "owasp.org",
            },
            {
              title: "OWASP Cheat Sheet Series",
              url: "https://cheatsheetseries.owasp.org/",
              domain: "cheatsheetseries.owasp.org",
            },
          ],
          completedAt: null,
        },
        {
          id: "run-owasp-juice-shop",
          number: 25,
          title: "Run OWASP Juice Shop",
          xp: 50,
          resources: [
            {
              title: "OWASP Juice Shop",
              url: "https://owasp.org/www-project-juice-shop/",
              domain: "owasp.org",
            },
          ],
          completedAt: null,
        },
        {
          id: "audit-app-against-asvs",
          number: 26,
          title: "Audit one app you own against ASVS and write it up",
          xp: 100,
          resources: [
            {
              title: "OWASP ASVS",
              url: "https://owasp.org/www-project-application-security-verification-standard/",
              domain: "owasp.org",
            },
          ],
          completedAt: null,
        },
        {
          id: "attend-owasp-meetup",
          number: 27,
          title: "Go to an OWASP Porto or Lisboa meetup",
          xp: 25,
          resources: [
            {
              title: "OWASP Lisboa chapter",
              url: "https://www.meetup.com/owasp-lisboa-chapter/",
              domain: "www.meetup.com",
            },
            {
              title: "OWASP Porto events 2026",
              url: "https://owasp-porto.github.io/event-archive/2026.html",
              domain: "owasp-porto.github.io",
            },
          ],
          completedAt: null,
        },
        {
          id: "tell-manager-security-work",
          number: 28,
          title: "Tell your manager you want security work",
          xp: 25,
          resources: [],
          completedAt: null,
        },
      ],
    },
    {
      id: "p2-prove-it",
      number: 2,
      title: "Prove it",
      months: "3 to 6",
      xpTotal: 900,
      done: 0,
      total: 9,
      isCurrent: false,
      steps: [
        {
          id: "finish-practitioner-labs",
          number: 1,
          title: "Finish the remaining Practitioner labs",
          xp: 100,
          resources: [
            {
              title: "Web Security Academy: all topics and labs",
              url: "https://portswigger.net/web-security/all-topics",
              domain: "portswigger.net",
            },
          ],
          completedAt: null,
        },
        {
          id: "do-mystery-labs",
          number: 2,
          title: "Do the mystery labs",
          xp: 50,
          resources: [],
          completedAt: null,
        },
        {
          id: "buy-burp-suite-pro",
          number: 3,
          title: "Buy Burp Suite Professional",
          xp: 25,
          resources: [
            {
              title: "Burp Suite Professional",
              url: "https://portswigger.net/burp/pro",
              domain: "portswigger.net",
            },
          ],
          completedAt: null,
        },
        {
          id: "pass-bscp-exam",
          number: 4,
          title: "Pass the BSCP exam",
          xp: 250,
          resources: [
            {
              title: "Burp Suite Certified Practitioner",
              url: "https://portswigger.net/web-security/certification",
              domain: "portswigger.net",
            },
            {
              title: "How the BSCP exam works",
              url: "https://portswigger.net/web-security/certification/how-it-works",
              domain: "portswigger.net",
            },
          ],
          completedAt: null,
        },
        {
          id: "open-bug-bounty-accounts",
          number: 5,
          title: "Open Intigriti and YesWeHack accounts and pick one small in-scope program",
          xp: 25,
          resources: [
            {
              title: "Intigriti",
              url: "https://www.intigriti.com/",
              domain: "www.intigriti.com",
            },
            {
              title: "YesWeHack",
              url: "https://www.yeswehack.com/",
              domain: "www.yeswehack.com",
            },
          ],
          completedAt: null,
        },
        {
          id: "submit-first-bug-bounty-report",
          number: 6,
          title: "Submit your first bug bounty report",
          xp: 250,
          resources: [],
          completedAt: null,
        },
        {
          id: "publish-write-up-1",
          number: 7,
          title: "Publish write-up #1",
          xp: 50,
          resources: [],
          completedAt: null,
        },
        {
          id: "publish-write-up-2",
          number: 8,
          title: "Publish write-up #2",
          xp: 50,
          resources: [],
          completedAt: null,
        },
        {
          id: "write-first-semgrep-rules",
          number: 9,
          title: "Write your first Semgrep rules for React and Node patterns",
          xp: 100,
          resources: [
            {
              title: "Semgrep taint mode",
              url: "https://semgrep.dev/docs/writing-rules/data-flow/taint-mode",
              domain: "semgrep.dev",
            },
          ],
          completedAt: null,
        },
      ],
    },
    {
      id: "p3-get-the-title",
      number: 3,
      title: "Get the title",
      months: "6 to 12",
      xpTotal: 600,
      done: 0,
      total: 8,
      isCurrent: false,
      steps: [
        {
          id: "learn-python-or-java",
          number: 1,
          title: "Pick up Python or Java for code review",
          xp: 100,
          resources: [],
          completedAt: null,
        },
        {
          id: "threat-model-a-feature",
          number: 2,
          title: "Threat-model one real feature at work",
          xp: 100,
          resources: [],
          completedAt: null,
        },
        {
          id: "learn-aws-and-flaws",
          number: 3,
          title: "Learn AWS basics and finish flAWS",
          xp: 100,
          resources: [
            {
              title: "flAWS",
              url: "http://flaws.cloud/",
              domain: "flaws.cloud",
            },
          ],
          completedAt: null,
        },
        {
          id: "run-dependency-triage",
          number: 4,
          title: "Run dependency triage at work",
          xp: 50,
          resources: [],
          completedAt: null,
        },
        {
          id: "roll-out-csp",
          number: 5,
          title: "Roll out a CSP at work",
          xp: 100,
          resources: [],
          completedAt: null,
        },
        {
          id: "do-auth-review",
          number: 6,
          title: "Do an auth review at work",
          xp: 50,
          resources: [],
          completedAt: null,
        },
        {
          id: "apply-to-appsec-roles",
          number: 7,
          title: "Apply to the matching AppSec roles",
          xp: 50,
          resources: [],
          completedAt: null,
        },
        {
          id: "ask-for-internal-appsec-opening",
          number: 8,
          title: "Ask for an internal AppSec or platform security opening",
          xp: 50,
          resources: [],
          completedAt: null,
        },
      ],
    },
    {
      id: "p4-if-still-blocked",
      number: 4,
      title: "If still blocked",
      months: "12 to 15",
      xpTotal: 350,
      done: 0,
      total: 3,
      isCurrent: false,
      steps: [
        {
          id: "widen-the-search",
          number: 1,
          title:
            "Widen the search to DevSecOps, product security consultancies and remote EU roles",
          xp: 50,
          resources: [],
          completedAt: null,
        },
        {
          id: "earn-htb-cwes",
          number: 2,
          title: "Earn the HTB CWES",
          xp: 250,
          resources: [
            {
              title: "HTB Certified Web Exploitation Specialist",
              url: "https://academy.hackthebox.com/preview/certifications/htb-certified-web-exploitation-specialist",
              domain: "academy.hackthebox.com",
            },
          ],
          completedAt: null,
        },
        {
          id: "revisit-cloud-security",
          number: 3,
          title: "Revisit cloud security",
          xp: 50,
          resources: [],
          completedAt: null,
        },
      ],
    },
  ],
  totals: {
    xp: 400,
    done: 8,
    total: 48,
  },
  current: {
    phaseId: "p1-learn-the-attacks",
    stepId: "apprentice-ssrf",
  },
  streak: {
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
  },
  badges: badgesFixture,
};

export const emptyProgressFixture: ProgressView = {
  ...progressFixture,
  totals: { xp: 0, done: 0, total: progressFixture.totals.total },
  current: {
    phaseId: progressFixture.phases[0].id,
    stepId: progressFixture.phases[0].steps[0].id,
  },
  phases: progressFixture.phases.map((phase, index) => ({
    ...phase,
    done: 0,
    isCurrent: index === 0,
    steps: phase.steps.map((step) => ({ ...step, completedAt: null })),
  })),
  streak: {
    ...progressFixture.streak,
    current: 0,
    longest: 0,
    thisWeekCounted: false,
    weeks: progressFixture.streak.weeks.map((week) => ({ ...week, counted: false })),
  },
  badges: noBadgesEarnedFixture,
};

export const completeProgressFixture: ProgressView = {
  ...progressFixture,
  current: null,
  phases: progressFixture.phases.map((phase) => ({ ...phase, isCurrent: false })),
};

/**
 * Badges as the API derives them from the Steps' Completions: a Badge stays earned
 * (keeping its date) while its rule holds, and locks again once it stops holding.
 */
export function badgesFor(
  phases: PhaseView[],
  badges: BadgeView[],
  earnedAt = "2026-11-20T10:00:00.000Z",
): BadgeView[] {
  const steps = phases.flatMap((phase) => phase.steps);
  return badges.map((badge) => {
    const rule = badge.rule;
    const phase =
      rule.kind === "phaseComplete" ? phases.find((entry) => entry.id === rule.phaseId) : undefined;
    const held =
      rule.kind === "firstCompletion"
        ? steps.some((step) => step.completedAt)
        : rule.kind === "phaseComplete"
          ? phase?.steps.every((step) => step.completedAt) === true
          : steps.some((step) => step.id === rule.stepId && step.completedAt);
    return {
      ...badge,
      earnedAt: held ? (badge.earnedAt ?? earnedAt) : null,
      progress: phase
        ? { done: phase.steps.filter((step) => step.completedAt).length, total: phase.steps.length }
        : badge.progress,
    };
  });
}

/** The mockup Home state, but with exactly these Steps done and everything else open. */
export function progressWithDone(doneStepIds: readonly string[]): ProgressView {
  const done = new Set(doneStepIds);
  const phases = progressFixture.phases.map((phase) => {
    const steps = phase.steps.map((step) => ({
      ...step,
      completedAt: done.has(step.id) ? "2026-11-20T10:00:00.000Z" : null,
    }));
    return { ...phase, steps, done: steps.filter((step) => step.completedAt).length };
  });
  const open = phases
    .flatMap((phase) => phase.steps.map((step) => ({ phase, step })))
    .find(({ step }) => step.completedAt === null);
  const completed = phases.flatMap((phase) => phase.steps).filter((step) => step.completedAt);
  return {
    ...progressFixture,
    phases: phases.map((phase) => ({ ...phase, isCurrent: phase.id === open?.phase.id })),
    totals: {
      ...progressFixture.totals,
      done: completed.length,
      xp: completed.reduce((sum, step) => sum + step.xp, 0),
    },
    current: open ? { phaseId: open.phase.id, stepId: open.step.id } : null,
    badges: badgesFor(phases, noBadgesEarnedFixture),
  };
}

const allStepIds = progressFixture.phases.flatMap((phase) => phase.steps.map((step) => step.id));
const phaseOneIds = progressFixture.phases[0]?.steps.map((step) => step.id) ?? [];
const phaseTwoIds = progressFixture.phases[1]?.steps.map((step) => step.id) ?? [];

/** Mockup 04: 27 of 28 Phase 1 Steps done, one tick from "Learned the attacks". */
export const lastPhaseOneStepFixture: ProgressView = progressWithDone(phaseOneIds.slice(0, -1));

/** One tick from "Proved it" and "BSCP passed" at once: Pass the BSCP exam is the last open Step in phase 2. */
export const lastPhaseTwoStepFixture: ProgressView = progressWithDone(
  [...phaseOneIds, ...phaseTwoIds].filter((id) => id !== "pass-bscp-exam"),
);

/** One tick from finishing the whole Roadmap, and from the final Badge. */
export const lastStepOfRoadmapFixture: ProgressView = progressWithDone(allStepIds.slice(0, -1));
