// THROWAWAY PROTOTYPE (#95): Three radically different layouts of the upgraded Step Workspace,
// switchable via ?variant=A|B|C on /prototype/step-workspace and /paths/$pathId/steps/$stepId.

import type { ResourceView } from "@/shared/api/generated/models/resourceView";
import type { StepDetailView } from "@/shared/api/generated/models/stepDetailView";

export type PrototypeVariantKey = "A" | "B" | "C";
export type PrototypeScenario = "quiz" | "manual" | "locked" | "completed";
export type PrototypeGuideState = "ready" | "empty" | "streaming";

export interface PrototypeTutorMessage {
  id: string;
  role: "assistant" | "user";
  content: string;
  createdAt: string;
}

export interface StepScenarioFixture {
  scenario: PrototypeScenario;
  detail: StepDetailView;
  studyGuideMarkdown: string;
  studyGuideGeneratedAt: string;
  starterChips: readonly string[];
  initialTutorMessages: readonly PrototypeTutorMessage[];
  initialNoteMarkdown: string;
  selfCheckPrompts: readonly string[];
}

export const PROTOTYPE_VARIANTS = [
  { key: "A", name: "Companion Rail" },
  { key: "B", name: "Calm Reader + Sheet" },
  { key: "C", name: "Studio Dock" },
] as const;

export const MOCK_ACTIVE_PATHS = [
  { id: "path-web-sec", title: "Web Application Security", done: 3, total: 12 },
  { id: "path-cloud-iam", title: "Cloud IAM Hardening", done: 5, total: 8 },
] as const;

const SHARED_RESOURCES_QUIZ: ResourceView[] = [
  {
    id: "res-1",
    orderIndex: 0,
    title: "SQL Injection Explained with Parameterized Queries",
    url: "https://www.youtube.com/watch?v=_jKylhJtPmI",
    kind: "video",
    domain: "youtube.com",
    ogImageUrl: null,
  },
  {
    id: "res-2",
    orderIndex: 1,
    title: "SQL Injection Prevention Cheat Sheet",
    url: "https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html",
    kind: "docs",
    domain: "cheatsheetseries.owasp.org",
    ogImageUrl: null,
  },
  {
    id: "res-3",
    orderIndex: 2,
    title: "PortSwigger Web Security Academy: SQL Injection",
    url: "https://portswigger.net/web-security/sql-injection",
    kind: "article",
    domain: "portswigger.net",
    ogImageUrl: null,
  },
];

const SHARED_RESOURCES_MANUAL: ResourceView[] = [
  {
    id: "res-m-1",
    orderIndex: 0,
    title: "PortSwigger Lab: SQL injection vulnerability in WHERE clause",
    url: "https://portswigger.net/web-security/sql-injection/lab-retrieve-hidden-data",
    kind: "lab",
    domain: "portswigger.net",
    ogImageUrl: null,
  },
  {
    id: "res-m-2",
    orderIndex: 1,
    title: "PostgreSQL node-postgres Parameterized Queries",
    url: "https://node-postgres.com/features/queries",
    kind: "docs",
    domain: "node-postgres.com",
    ogImageUrl: null,
  },
];

const QUIZ_STUDY_GUIDE = `## How to approach this Step

Read the **Core Concepts** and **Worked Example** carefully, paying attention to *when* SQL syntax is parsed versus *when* values are bound. Before opening the **Quiz**, try answering the three **Quick Self-Check** prompts in your own words without looking back at the code snippet.

## Core Concepts & Mental Models

SQL injection happens when untrusted input crosses the boundary between **data** and **query structure**. When an application concatenates strings to build SQL, the database parser receives a single flat string and cannot tell which characters came from the developer and which came from an attacker.

**Parameterized queries** (also called prepared statements) separate compilation from binding:

1. **Parse & plan first:** The database compiles the SQL template containing placeholders (such as \`$1\` in PostgreSQL or \`?\` in MySQL/SQLite) and locks in the syntax tree.
2. **Bind values second:** User input is transmitted in a separate protocol slot typed as a literal scalar value—never re-parsed as SQL keywords, quotes, or comments.
3. **Zero escape ambiguity:** Even if the bound value contains \`' OR 1=1 --\`, the engine treats every character as literal text inside the parameter value.

> Think of parameterization as shipping a pre-stamped form with fixed boxes: the user can write anything inside the box, but they cannot draw new boxes on the form.

## Worked Example: Vulnerable vs. Parameterized

Consider an API handler looking up a user profile by email address.

\`\`\`typescript
// Vulnerable: attacker input can alter the WHERE clause AST
const sql = \`SELECT id, email, role FROM users WHERE email = '\${email}'\`;
const result = await db.query(sql);
\`\`\`

If \`email\` is \`' OR role = 'admin' --\`, the parser sees two boolean predicates and a trailing SQL comment, bypassing the filter.

\`\`\`typescript
// Parameterized: $1 is compiled as a literal value slot, never SQL syntax
const result = await db.query(
  "SELECT id, email, role FROM users WHERE email = $1",
  [email],
);
\`\`\`

With \`$1\`, passing \`' OR role = 'admin' --\` simply looks for a row whose literal \`email\` column equals that exact 26-character string and returns zero rows.

## Common Pitfalls

- **Parameterizing identifiers:** Placeholders only bind *values* (literals in \`WHERE\`, \`INSERT\`, \`UPDATE\`). Column names, table names, and \`ORDER BY\` directions cannot be bound with \`$1\` and require a strict allowlist map.
- **String-building inside ORMs:** Calling \`.raw()\`, \`sql.raw()\`, or template interpolation inside query builders re-introduces string concatenation even when the rest of the codebase uses an ORM.
- **Relying on regex blacklists:** Stripping \`'\` or \`OR\` breaks legitimate inputs (like \`O'Connor\`) and still fails on encoding tricks, stacked queries, or numeric contexts without quotes.

## Quick Self-Check

- Why does escaping single quotes fail in numeric \`WHERE id = $input\` contexts where parameterization succeeds?
- If an endpoint lets the user pick a sort column (\`?sort=created_at\`), why can't you pass that column name as a \`$1\` parameter, and what should you do instead?
- In a two-phase prepared statement, at what exact point is the SQL abstract syntax tree locked in?`;

const MANUAL_STUDY_GUIDE = `## Deliverable & Approach

Inspect a sample login endpoint that builds an authentication query via string interpolation, reproduce the authentication bypass locally, and refactor the query to use parameterized bindings plus an explicit column allowlist where dynamic sorting is needed.

## Key Concepts & Pitfalls

- **Authentication bypass payload:** Classic \`admin@example.com' --\` short-circuits password verification when both email and password checks sit in a single concatenated query.
- **ORM escape hatches:** Audit every \`.execute()\`, \`sql.raw()\`, or raw string interpolation—not just direct driver calls.
- **Fail-closed validation:** Reject unexpected types (for example, an array or object parsed from JSON body) before binding values to the driver.

## Verification Checklist

- [x] Reproduce the bypass against the unpatched login handler in local test suite
- [ ] Replace string template SQL with positional parameter placeholders (\`$1\`, \`$2\`)
- [ ] Add a regression test asserting \`' OR 1=1 --\` returns \`401 Unauthorized\`
- [ ] Confirm zero raw SQL interpolations remain in the auth module

## Stuck? Next Moves

If your regression test still passes the attacker payload through, inspect the exact SQL query logged by the driver—check whether an abstraction wrapper is still calling string formatting before passing arguments to \`db.query\`.`;

const LOCKED_STUDY_GUIDE = `## How to approach this Step

This Step unlocks after you complete earlier Steps in sequence.`;

const COMPLETED_STUDY_GUIDE = `## How to approach this Step

You already completed this Step. Revisit the **Worked Example** below or open a **Practice Quiz** anytime to test retention.

## Core Concepts & Mental Models

Every HTTP exchange pairs a **request line + headers + optional body** with a **status line + response headers + body**. Security testing begins by reading raw wire messages rather than relying on browser DevTools summaries.

## Worked Example: Inspecting a Raw POST Request

\`\`\`http
POST /api/v1/auth/login HTTP/1.1
Host: kora.local:9999
Content-Type: application/json

{"email":"learner@kora.dev"}
\`\`\`

## Quick Self-Check

- Which header determines how the server parses the request body bytes?
- Why can a \`302 Found\` response still leak sensitive data in its body?`;

const BASE_PATH_METADATA = {
  id: "path-web-sec",
  intakeId: "intake-web-sec",
  title: "Web Application Security",
  description: "Hands-on defensive and offensive web security fundamentals.",
  status: "active" as const,
  createdAt: "2026-12-01T10:00:00Z",
  updatedAt: "2026-12-08T18:20:00Z",
};

const CHAPTER_2_SUMMARY = {
  id: "ch-2",
  number: 2,
  totalChapters: 4,
  title: "Injection & Server-Side Flaws",
  description: "Understand and eliminate SQL, command, and template injection flaws.",
  done: 1,
  total: 4,
};

const CHAPTER_3_SUMMARY = {
  id: "ch-3",
  number: 3,
  totalChapters: 4,
  title: "Chained & Second-Order Attacks",
  description: "Identify stored and multi-hop injection paths across background jobs.",
  done: 0,
  total: 3,
};

export const SCENARIO_FIXTURES: Record<PrototypeScenario, StepScenarioFixture> = {
  quiz: {
    scenario: "quiz",
    detail: {
      path: BASE_PATH_METADATA,
      chapter: CHAPTER_2_SUMMARY,
      step: {
        id: "step-4",
        number: 4,
        orderIndex: 3,
        title: "How Parameterized Queries Stop SQL Injection",
        studyBriefMarkdown:
          "Understand why string concatenation blurs the boundary between SQL code and user data, and how prepared statements compile query structure separately from bound parameter values.",
        xp: 50,
        completionMode: "quiz",
        lockState: "unlocked",
        resources: SHARED_RESOURCES_QUIZ,
        completedAt: null,
        completionMethod: null,
      },
      previousStep: {
        id: "step-3",
        number: 3,
        chapterNumber: 2,
        title: "Reading Raw HTTP Requests & Responses",
      },
      nextStep: {
        id: "step-5",
        number: 5,
        chapterNumber: 2,
        title: "Audit & Patch a Vulnerable Login Endpoint",
      },
    },
    studyGuideMarkdown: QUIZ_STUDY_GUIDE,
    studyGuideGeneratedAt: "2026-12-08T18:20:00Z",
    starterChips: [
      "Give me a real-world analogy for prepared statements",
      "Quiz me on when $1 parameters don't work",
      "Walk through a bypass on an unquoted numeric ID",
    ],
    initialTutorMessages: [
      {
        id: "t-1",
        role: "user",
        content:
          "Wait—if parameterized queries escape quotes, why do people say they don't rely on escaping?",
        createdAt: "2026-12-08T18:24:00Z",
      },
      {
        id: "t-2",
        role: "assistant",
        content: `Great question—this is the most common misconception about prepared statements.

Parameterized queries **do not escape quotes at all**. Instead, they send the SQL template and the parameter value in **separate protocol slots**:

1. The database parses \`SELECT * FROM users WHERE email = $1\` first and builds the syntax tree.
2. Then it drops your string into slot \`$1\` as a typed scalar value—so quotes inside the value are never seen by the SQL parser.

**Quick check:** Given that separation, what do you think happens if you try to put a *table name* or an \`ORDER BY\` column inside \`$1\`?`,
        createdAt: "2026-12-08T18:24:12Z",
      },
    ],
    initialNoteMarkdown: `## SQLi defense takeaways

- Prepared statements separate **AST compilation** from **value binding** (not quote escaping).
- Never interpolate \`ORDER BY\` columns or table identifiers—use a strict \`Record<string, string>\` allowlist.`,
    selfCheckPrompts: [
      "Why does escaping single quotes fail in numeric WHERE id = $input contexts where parameterization succeeds?",
      "If an endpoint lets the user pick a sort column (?sort=created_at), why can't you pass that column name as a $1 parameter, and what should you do instead?",
      "In a two-phase prepared statement, at what exact point is the SQL abstract syntax tree locked in?",
    ],
  },
  manual: {
    scenario: "manual",
    detail: {
      path: BASE_PATH_METADATA,
      chapter: CHAPTER_2_SUMMARY,
      step: {
        id: "step-5",
        number: 5,
        orderIndex: 4,
        title: "Audit & Patch a Vulnerable Login Endpoint",
        studyBriefMarkdown:
          "Apply parameterized queries to a real authentication handler, reproduce an injection bypass locally, and verify the patch with a regression test.",
        xp: 75,
        completionMode: "manual",
        lockState: "unlocked",
        resources: SHARED_RESOURCES_MANUAL,
        completedAt: null,
        completionMethod: null,
      },
      previousStep: {
        id: "step-4",
        number: 4,
        chapterNumber: 2,
        title: "How Parameterized Queries Stop SQL Injection",
      },
      nextStep: {
        id: "step-6",
        number: 6,
        chapterNumber: 2,
        title: "Blind & Time-Based SQL Injection Signals",
      },
    },
    studyGuideMarkdown: MANUAL_STUDY_GUIDE,
    studyGuideGeneratedAt: "2026-12-08T19:05:00Z",
    starterChips: [
      "Help me plan the patch in 3 concrete steps",
      "What edge cases should my regression test assert?",
      "How do I check an ORM for hidden raw SQL?",
    ],
    initialTutorMessages: [
      {
        id: "t-m-1",
        role: "user",
        content: "What edge cases should my regression test assert after patching?",
        createdAt: "2026-12-08T19:07:00Z",
      },
      {
        id: "t-m-2",
        role: "assistant",
        content: `Aim for three focused assertions in your test file:

- **Valid credentials** still return \`200\` with a session cookie.
- **Classic quote bypass** (\`' OR 1=1 --\`) returns \`401\`—never \`200\` and never a \`500\` database syntax error.
- **Malformed JSON types** (e.g. \`{"email": {"$ne": null}}\`) fail closed with \`400\` before reaching \`db.query\`.`,
        createdAt: "2026-12-08T19:07:10Z",
      },
    ],
    initialNoteMarkdown: `## Patch checklist

- Verified \`db.query\` call in \`auth/login.ts\` uses \`$1\`, \`$2\`.
- Next: add negative test for non-string \`email\` payloads.`,
    selfCheckPrompts: [],
  },
  locked: {
    scenario: "locked",
    detail: {
      path: BASE_PATH_METADATA,
      chapter: CHAPTER_3_SUMMARY,
      step: {
        id: "step-7",
        number: 7,
        orderIndex: 6,
        title: "Second-Order SQL Injection",
        studyBriefMarkdown:
          "Trace how payloads safely stored via parameterized INSERTs can still trigger SQL injection later when a downstream job interpolates stored database values into a second query.",
        xp: 60,
        completionMode: "quiz",
        lockState: "locked",
        resources: SHARED_RESOURCES_QUIZ.slice(1),
        completedAt: null,
        completionMethod: null,
      },
      previousStep: {
        id: "step-6",
        number: 6,
        chapterNumber: 2,
        title: "Blind & Time-Based SQL Injection Signals",
      },
      nextStep: null,
    },
    studyGuideMarkdown: LOCKED_STUDY_GUIDE,
    studyGuideGeneratedAt: "2026-12-08T18:00:00Z",
    starterChips: [],
    initialTutorMessages: [],
    initialNoteMarkdown: "",
    selfCheckPrompts: [],
  },
  completed: {
    scenario: "completed",
    detail: {
      path: BASE_PATH_METADATA,
      chapter: CHAPTER_2_SUMMARY,
      step: {
        id: "step-3",
        number: 3,
        orderIndex: 2,
        title: "Reading Raw HTTP Requests & Responses",
        studyBriefMarkdown:
          "Inspect raw HTTP/1.1 request lines, headers, and status responses so you can spot injection boundaries, content-type mismatches, and redirect bodies directly on the wire.",
        xp: 50,
        completionMode: "quiz",
        lockState: "unlocked",
        resources: SHARED_RESOURCES_QUIZ.slice(0, 2),
        completedAt: "2026-12-06T16:40:00Z",
        completionMethod: "quiz",
      },
      previousStep: {
        id: "step-2",
        number: 2,
        chapterNumber: 1,
        title: "How Browsers & Proxies Framing Works",
      },
      nextStep: {
        id: "step-4",
        number: 4,
        chapterNumber: 2,
        title: "How Parameterized Queries Stop SQL Injection",
      },
    },
    studyGuideMarkdown: COMPLETED_STUDY_GUIDE,
    studyGuideGeneratedAt: "2026-12-06T16:15:00Z",
    starterChips: [
      "Give me a quick 2-question refresher on HTTP headers",
      "How does Transfer-Encoding differ from Content-Length?",
    ],
    initialTutorMessages: [],
    initialNoteMarkdown:
      "Completed via Quiz (100%). Key takeaway: check `Content-Type` vs. actual body.",
    selfCheckPrompts: [
      "Which header determines how the server parses the request body bytes?",
      "Why can a 302 Found response still leak sensitive data in its body?",
    ],
  },
};

export function generateStubTutorReply(prompt: string, stepTitle: string): string {
  const lower = prompt.toLowerCase();
  if (
    lower.includes("order by") ||
    lower.includes("sort") ||
    lower.includes("column") ||
    lower.includes("$1")
  ) {
    return `You cannot bind an identifier like a column name with \`$1\` because the database locks the query's AST *before* binding parameters—and columns change which index or sort key the plan uses.

Use an explicit allowlist map instead:

\`\`\`typescript
const SORT_COLUMNS: Record<string, string> = {
  newest: "created_at DESC",
  email: "email ASC",
};
const orderClause = SORT_COLUMNS[req.sort] ?? "created_at DESC";
\`\`\`

Try rewriting one dynamic query in your **Notes** using that pattern, or ask if you want a harder edge case.`;
  }

  if (lower.includes("numeric") || lower.includes("unquoted")) {
    return `In an unquoted numeric filter like:

\`\`\`sql
SELECT * FROM orders WHERE id = \${input}
\`\`\`

there are **no quotes** for a quote-escaper to catch! Passing \`1 OR 1=1\` contains zero \`'\` characters, so an escaping filter passes it straight through—whereas \`WHERE id = $1\` forces \`$1\` to parse as an integer literal and immediately rejects \`"1 OR 1=1"\`.`;
  }

  if (lower.includes("analogy") || lower.includes("prepared")) {
    return `Think of a prepared statement like a **bank check template**: the payee line and amount box are fixed by the bank before you ever pick up a pen. Even if someone writes *"Pay to Bob AND empty the vault"* inside the memo box, the teller only reads that box as a memo string—never as a new instruction.`;
  }

  return `Good focus on **${stepTitle}**.

In short: separate **structure** (compiled SQL syntax / protocol framing) from **data** (typed parameter slots), and validate identifiers like table or column names against an explicit allowlist.

Would you like to walk through a concrete example, or test yourself with a quick follow-up question?`;
}
