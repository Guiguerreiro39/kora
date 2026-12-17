import { expect, test } from "@playwright/test";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const seededLearnerEmail = requireEnv("E2E_LEARNER_EMAIL");
const seededLearnerPassword = requireEnv("E2E_LEARNER_PASSWORD");

const topic = "Distributed Consensus";
const noteMarker =
  "Quorum takeaway: Raft elects one leader per term with a majority vote.";

const deterministicQuestionAnswers: ReadonlyArray<ReadonlyArray<string>> = [
  ["Understanding core mechanics and verifying assumptions systematically"],
  [
    "Testing edge cases and boundary conditions deliberately",
    "Documenting trade-offs and failure modes in your Notes",
  ],
  ["Reproduce the failure minimally and inspect the violated invariant"],
  [
    "Key failure modes are handled explicitly and predictably",
    "Behavior is verified against the objectives in the Study Brief",
  ],
  [
    "It establishes a foundational concept reused by later Steps in the Chapter",
  ],
  [
    "Choosing explicit invariants and observable diagnostics over silent fallbacks",
    "Scoping the fix to the failure mode described in the Study Brief before optimizing further",
  ],
];

const deterministicKeyboardKeys: ReadonlyArray<ReadonlyArray<string>> = [
  ["1"],
  ["1", "3"],
  ["2"],
  ["2", "4"],
  ["1"],
  ["2", "3"],
];

test("the Learner completes guided 3-stage Intake, async Draft Path background generation, two-column Intake layouts, interactive Resources with YouTube player, stepped Quiz runner, reload persistence, URL-synced Chapters, and Chapter Summary", async ({
  page,
}, testInfo) => {
  const isMobile = testInfo.project.name === "mobile";
  const freshEmail = `kora-e2e-${testInfo.project.name}-${Date.now()}@example.com`;
  const consoleErrors: string[] = [];
  const failedApiResponses: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const locationUrl = msg.location().url ?? "";
      consoleErrors.push(`${msg.text()} (${locationUrl})`);
    }
  });
  page.on("response", (res) => {
    if (res.status() >= 400) {
      failedApiResponses.push(`${res.status()} ${res.url()}`);
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  // Fulfill external YouTube/preview assets offline so Docker E2E never makes external network calls or logs console errors
  await page.route("https://i.ytimg.com/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9" viewBox="0 0 16 9"><rect width="16" height="9" fill="#fafafa"/></svg>',
    });
  });
  await page.route("https://www.youtube-nocookie.com/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><html><body>YouTube player mock</body></html>",
    });
  });
  await page.route("https://cdn.example.com/raft-og.svg", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="56" viewBox="0 0 96 56"><rect width="96" height="56" fill="#fafafa"/></svg>',
    });
  });

  // 1. Unauthenticated root serves dark-only public Landing page -> zero Appearance radios, interactive HeroBranchingPath simulation, interactive Tutor/Quiz Completion demo, dark animated editorial illustrations -> Create account
  await page.goto("/");
  await expect(page.locator('[data-slot="landing-page"]')).toHaveAttribute("data-theme", "dark");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Turn any topic into a Path you actually finish.",
    }),
  ).toBeVisible();
  await expect(page.getByRole("banner").getByRole("radio")).toHaveCount(0);

  const heroBranchingPath = page.locator('[data-slot="hero-branching-path"]');
  await expect(heroBranchingPath).toBeVisible();
  await heroBranchingPath.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(heroBranchingPath).toHaveAttribute("data-stage", "merge");
  await expect(heroBranchingPath).toContainText(
    "Both Branches finished (2/2). Capstone Chapter unlocks.",
  );

  const landingOverflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(landingOverflow.scrollWidth).toBeLessThanOrEqual(landingOverflow.innerWidth);

  const previewSection = page.locator("#try-it");
  await previewSection.scrollIntoViewIfNeeded();
  await expect(previewSection).toBeVisible();
  await expect(
    previewSection.getByRole("heading", { level: 3, name: "Your Path" }),
  ).toBeVisible();
  await expect(previewSection.getByRole("textbox")).toHaveCount(0);
  await expect(previewSection).toContainText("3/4");

  const toolTablist = previewSection.getByRole("tablist", { name: "Step workspace tools" });
  await toolTablist.getByRole("tab", { name: "Tutor" }).click();
  const previewTutorPanel = previewSection.getByRole("tabpanel", { name: "Tutor" });
  await expect(previewTutorPanel).toContainText(/isolated from Quiz answers/i);
  await previewTutorPanel.getByRole("button", { name: "Ask for a simpler analogy" }).click();
  await expect(previewTutorPanel).toContainText(/Think of it like learning a recipe/i);

  await toolTablist.getByRole("tab", { name: "Quiz" }).click();
  const previewQuizPanel = previewSection.getByRole("tabpanel", { name: "Quiz" });
  await previewQuizPanel
    .getByText("Completing every Prerequisite Chapter before it", { exact: true })
    .click();
  await expect(previewQuizPanel).toContainText("Step complete.");
  await expect(previewSection).toContainText("4/4");
  await expect(previewSection).toContainText("+50");
  await expect(previewSection).toContainText("Unlocked");

  const contrastSection = page.locator("#why-kora");
  await contrastSection.scrollIntoViewIfNeeded();
  await expect(contrastSection).toBeVisible();
  const contrastIllustrations = contrastSection.locator("img.kora-art-blend-dark");
  const contrastOverlays = contrastSection.locator('svg[aria-hidden="true"]');
  await expect(contrastIllustrations).toHaveCount(2);
  await expect(contrastOverlays).toHaveCount(2);
  await contrastIllustrations.nth(0).scrollIntoViewIfNeeded();
  await expect(contrastIllustrations.nth(0)).toBeVisible();
  await expect(contrastOverlays.nth(0)).toBeVisible();
  await contrastIllustrations.nth(1).scrollIntoViewIfNeeded();
  await expect(contrastIllustrations.nth(1)).toBeVisible();
  await expect(contrastOverlays.nth(1)).toBeVisible();

  const closingSection = page.locator('[data-slot="landing-starter-topics"]');
  await closingSection.scrollIntoViewIfNeeded();
  if (isMobile) {
    const footerSignIn = page.locator("footer").getByRole("link", { name: "Sign in" });
    await footerSignIn.scrollIntoViewIfNeeded();
    const box = await footerSignIn.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    await closingSection.scrollIntoViewIfNeeded();
  }
  await closingSection.getByRole("link", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Create account" }),
  ).toBeVisible();

  await page.getByLabel("Name").fill("Kora Learner");
  await page.getByLabel("Email").fill(freshEmail);
  const passwordInput = page.getByLabel("Password", { exact: true });
  await passwordInput.fill(seededLearnerPassword);

  const showPasswordButton = page.getByRole("button", {
    name: "Show password",
  });
  await showPasswordButton.click();
  await expect(passwordInput).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(passwordInput).toHaveAttribute("type", "password");

  await page.getByRole("button", { name: "Create account" }).click();

  // Zero-active-Path Home: personalized greeting, 3-step overview, inline Intake composer, zero hardcoded starter topic chips
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Welcome, Kora" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: "How Kora works" }),
  ).toBeVisible();
  await expect(page.getByText("Or start from a topic")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "SQL & Database Internals" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Web Application Security" }),
  ).toHaveCount(0);

  // 2. Guided 3-stage New Path Intake (secondary Customize link -> Stage 1 starter-topic-free composer, context chips, Turn 1 auto-opener, live Intake Brief, no turn-4 auto-trigger, explicit convergence, Stage 3 Q&A & revision, Start Path)
  await page
    .getByRole("link", { name: "Customize pace & level first" })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: "New Path" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/new$/);

  const stepper = page.getByRole("navigation", { name: "Intake progress" });
  await expect(
    stepper.locator('li[aria-current="step"]'),
  ).toContainText("Topic & goals");

  // Confirm hardcoded starter topic chips are also removed on /new Stage 1
  await expect(page.getByText("Or start from a topic")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "PostgreSQL query tuning" }),
  ).toHaveCount(0);

  const topicInput = page.getByLabel("What do you want to learn?");
  await topicInput.fill(topic);

  // Select Stage 1 optional context chips (sent on Intake creation so Kora tailors its Turn 1 opener)
  const intermediateChip = page.getByRole("button", {
    name: "Intermediate",
    exact: true,
  });
  const paceChip = page.getByRole("button", { name: "5–8h", exact: true });
  const focusChip = page.getByRole("button", {
    name: "Balanced",
    exact: true,
  });
  await intermediateChip.click();
  await paceChip.click();
  await focusChip.click();
  await expect(intermediateChip).toHaveAttribute("aria-pressed", "true");
  await expect(paceChip).toHaveAttribute("aria-pressed", "true");
  await expect(focusChip).toHaveAttribute("aria-pressed", "true");

  const createIntakePromise = page.waitForResponse(
    (res) =>
      res.url().endsWith("/api/v1/intakes") &&
      res.request().method() === "POST",
  );
  const openerResponsePromise = page.waitForResponse(
    (res) =>
      res.url().includes("/api/v1/intakes/") &&
      res.url().endsWith("/opener") &&
      res.request().method() === "POST",
  );

  await page.getByRole("button", { name: "Start Intake" }).click();

  const createIntakeResponse = await createIntakePromise;
  expect(createIntakeResponse.status()).toBe(201);
  const createdIntake = (await createIntakeResponse.json()) as {
    id: string;
    messages: unknown[];
    brief: {
      experience: string | null;
      pace: string | null;
      focus: string | null;
    } | null;
  };
  expect(createdIntake.messages).toHaveLength(0);
  expect(createdIntake.brief?.experience).toBe("Intermediate");
  expect(createdIntake.brief?.pace).toBe("5–8h");
  expect(createdIntake.brief?.focus).toBe("Balanced");

  const openerResponse = await openerResponsePromise;
  expect(openerResponse.status()).toBe(200);

  await expect(
    page.getByRole("heading", { level: 1, name: `Intake: ${topic}` }),
  ).toBeVisible();
  await expect(
    stepper.locator('li[aria-current="step"]'),
  ).toContainText("Clarify");

  // Sidebar Drafts: Clarify-stage Intake immediately surfaces under Drafts with data-status="clarifying",
  // and clicking it from another route navigates to /new?intakeId=<id> to resume
  if (isMobile) {
    await page.getByRole("button", { name: "Switch Path" }).click();
    const mobileSheet = page.locator('[data-slot="mobile-path-sheet"]');
    await expect(mobileSheet).toBeVisible();
    await expect(mobileSheet).toContainText("Drafts");
    const mobileDraftLink = mobileSheet.getByRole("link", {
      name: new RegExp(topic),
    });
    await expect(mobileDraftLink).toBeVisible();
    await expect(mobileDraftLink).toContainText("Clarifying");
    await expect(
      mobileDraftLink.locator('[data-status="clarifying"]'),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(mobileSheet).toBeHidden();

    await page
      .getByRole("navigation", { name: "Primary" })
      .getByRole("link", { name: "Settings" })
      .click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Settings" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Switch Path" }).click();
    await expect(mobileSheet).toBeVisible();
    await mobileSheet.getByRole("link", { name: new RegExp(topic) }).click();
    await expect(mobileSheet).toBeHidden();
  } else {
    const pathsNav = page.getByRole("navigation", { name: "Paths" });
    await expect(
      pathsNav.getByRole("heading", { level: 2, name: "Drafts" }),
    ).toBeVisible();
    const sidebarDraftLink = pathsNav.getByRole("link", {
      name: new RegExp(topic),
    });
    await expect(sidebarDraftLink).toBeVisible();
    await expect(
      sidebarDraftLink.locator('[data-status="clarifying"]'),
    ).toBeVisible();

    await page.getByRole("link", { name: "Settings", exact: true }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Settings" }),
    ).toBeVisible();
    await pathsNav.getByRole("link", { name: new RegExp(topic) }).click();
  }

  await expect(page).toHaveURL(new RegExp(`/new\\?intakeId=${createdIntake.id}$`));
  await expect(
    page.getByRole("heading", { level: 1, name: `Intake: ${topic}` }),
  ).toBeVisible();

  // Stage 1 Intake Brief values shown in desktop right rail or mobile "Brief & actions" sheet
  if (isMobile) {
    await page.getByRole("button", { name: "Brief & actions" }).click();
    const clarifySheet = page.getByRole("dialog", { name: "Brief & actions" });
    await expect(clarifySheet).toBeVisible();
    const mobileBrief = clarifySheet.getByRole("region", {
      name: "Intake Brief",
    });
    await expect(mobileBrief).toContainText("Intermediate");
    await expect(mobileBrief).toContainText("5–8h");
    await expect(mobileBrief).toContainText("Balanced");
    await clarifySheet
      .getByRole("button", { name: "Close brief and actions" })
      .click();
    await expect(clarifySheet).toBeHidden();
  } else {
    const intakeBrief = page.getByRole("region", {
      name: "Intake Brief",
    });
    await expect(intakeBrief).toContainText("Intermediate");
    await expect(intakeBrief).toContainText("5–8h");
    await expect(intakeBrief).toContainText("Balanced");
  }
  await expect(
    page.getByText(
      /tailored for Intermediate experience, 5–8h per week, and a Balanced focus/i,
    ),
  ).toBeVisible();
  await expect(
    page.getByText(
      /What is your current background with it, and what concrete outcome do you want to reach\?/i,
    ),
  ).toBeVisible();

  // Desktop Stage 2 Clarify uses viewport-locked two-column layout (main chat column + bottom-anchored scrollable right rail)
  if (!isMobile) {
    const clarifyLayout = page.locator('[data-slot="clarify-layout"]');
    const chatContainer = page.locator('[data-slot="clarify-chat-container"]');
    const clarifyRail = page.locator('[data-slot="clarify-rail"]');
    const clarifyRailInner = clarifyRail.locator("> div").first();
    await expect(clarifyLayout).toBeVisible();
    await expect(chatContainer).toBeVisible();
    await expect(clarifyRail).toBeVisible();
    const chatBox = await chatContainer.boundingBox();
    const railBox = await clarifyRail.boundingBox();
    const railInnerBox = await clarifyRailInner.boundingBox();
    expect(chatBox).not.toBeNull();
    expect(railBox).not.toBeNull();
    expect(railInnerBox).not.toBeNull();
    expect(railBox!.x).toBeGreaterThanOrEqual(chatBox!.x + chatBox!.width);
    // Bottom-anchored: when shorter than viewport, inner block sits flush at bottom of rail
    expect(railInnerBox!.y).toBeGreaterThan(railBox!.y);
    expect(
      Math.abs(railInnerBox!.y + railInnerBox!.height - (railBox!.y + railBox!.height)),
    ).toBeLessThanOrEqual(4);
  }

  // Stage 2 clarifying turns: verify live Intake Brief updates via SSE and NO turn-4 silent auto-trigger
  const stage2GenerateRequests: string[] = [];
  const trackStage2Generate = (req: import("@playwright/test").Request) => {
    if (
      req.method() === "POST" &&
      /\/api\/v1\/intakes\/[^/]+\/generate$/.test(req.url())
    ) {
      stage2GenerateRequests.push(req.url());
    }
  };
  page.on("request", trackStage2Generate);

  const composerInput = page.getByRole("textbox", { name: "Your reply" });
  const composerSend = page.getByRole("button", { name: "Send" });
  const sendStage2Turn = async (text: string) => {
    const msgResponsePromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/v1/intakes/${createdIntake.id}/messages`) &&
        res.request().method() === "POST",
    );
    await composerInput.fill(text);
    await composerSend.click();
    const msgResponse = await msgResponsePromise;
    expect(msgResponse.status()).toBe(200);
    await expect(composerInput).toBeEnabled();
    return msgResponse;
  };

  // Turn 1: Baseline -> live update in Intake Brief
  const baselineText =
    "I have 3 years of backend Go experience and never used consensus protocols.";
  await sendStage2Turn(baselineText);
  if (!isMobile) {
    await expect(
      page.getByRole("region", { name: "Intake Brief" }),
    ).toContainText(baselineText);
  }
  await expect(
    page.getByText(/Which specific subtopics or skills in Distributed Consensus/i),
  ).toBeVisible();

  // Turn 2: Goal + In scope + Out of scope -> brief.readyToGenerate flips to true, promoting inline Scope ready CTA
  const goalAndScopeText =
    "I want to understand Raft leader election and log replication, and avoid Paxos proofs.";
  await sendStage2Turn(goalAndScopeText);
  const readyCta = page.locator('[data-slot="intake-ready-cta"]');
  await expect(readyCta).toBeVisible();
  await expect(readyCta).toContainText("Scope ready");
  await expect(
    readyCta.getByRole("button", { name: "Generate Draft Path" }),
  ).toBeVisible();

  if (!isMobile) {
    const desktopBrief = page.getByRole("region", { name: "Intake Brief" });
    await expect(desktopBrief).toContainText(goalAndScopeText);
    await expect(desktopBrief).toContainText("Raft leader election");
    await expect(desktopBrief).toContainText("log replication");
    await expect(desktopBrief).toContainText("Paxos proofs");
    await expect(desktopBrief).toContainText("Ready");

    const desktopActions = page.getByRole("region", { name: "Intake actions" });
    await expect(
      desktopActions.getByRole("button", { name: "Generate Draft Path" }),
    ).toHaveClass(/bg-accent/);
  }

  // Turn 3: Preferred formats -> live update in Intake Brief
  await sendStage2Turn("I prefer official docs and interactive labs.");
  if (!isMobile) {
    const desktopBrief = page.getByRole("region", { name: "Intake Brief" });
    await expect(desktopBrief).toContainText("docs");
    await expect(desktopBrief).toContainText("labs");
  }

  // Turn 4: Constraints (including raw Markdown syntax to verify Learner text stays plain text) -> still NO silent auto-trigger
  const rawLearnerTurn4 =
    "Use free resources only, evenings only, and keep **bold** raw with `inline` literal.";
  const turn4Response = await sendStage2Turn(rawLearnerTurn4);
  const turn4SseBody = await turn4Response.text();
  expect(turn4SseBody).toContain('"generationStatus":"idle"');
  expect(turn4SseBody).toContain('"draftPath":null');
  expect(stage2GenerateRequests).toEqual([]);
  await expect(
    page.locator('[data-slot="draft-path-generating"]'),
  ).toHaveCount(0);

  if (isMobile) {
    await page.getByRole("button", { name: "Brief & actions" }).click();
    const clarifySheet = page.getByRole("dialog", { name: "Brief & actions" });
    await expect(clarifySheet).toBeVisible();
    const mobileBrief = clarifySheet.getByRole("region", {
      name: "Intake Brief",
    });
    await expect(mobileBrief).toContainText(baselineText);
    await expect(mobileBrief).toContainText(goalAndScopeText);
    await expect(mobileBrief).toContainText("Raft leader election");
    await expect(mobileBrief).toContainText("Paxos proofs");
    await expect(mobileBrief).toContainText("Ready");
    await expect(mobileBrief).toContainText("docs");
    await expect(mobileBrief).toContainText("labs");
    await expect(mobileBrief).toContainText("free resources only");
    await expect(mobileBrief).toContainText("evenings only");
    await expect(clarifySheet.locator("dl > div > dd").first()).toHaveText("9");
    await expect(
      clarifySheet
        .getByRole("region", { name: "Intake actions" })
        .getByRole("button", { name: "Generate Draft Path" }),
    ).toHaveClass(/bg-accent/);
    await clarifySheet
      .getByRole("button", { name: "Close brief and actions" })
      .click();
    await expect(clarifySheet).toBeHidden();
  } else {
    const desktopBrief = page.getByRole("region", { name: "Intake Brief" });
    await expect(desktopBrief).toContainText("free resources only");
    await expect(desktopBrief).toContainText("evenings only");
    await expect(
      page.locator('[data-slot="clarify-rail"] dl > div > dd').first(),
    ).toHaveText("9");
  }
  page.off("request", trackStage2Generate);

  // Stage 2 Clarify geometry & Markdown check with overflowing message pane & overflowing right rail:
  // zero outer document scroll, bottom-anchored right rail scrolls without top clipping on overflow,
  // pinned composer (above mobile tab bar on <768px), inline ready CTA,
  // formatted assistant Markdown HTML (<strong>, <ul>/<li>, <code>) vs plain-text Learner replies.
  const clarifyChatSection = page.locator('[data-slot="clarify-chat-container"]');
  const clarifyOverflowRoute = new RegExp(`/api/v1/intakes/${createdIntake.id}$`);
  await page.route(clarifyOverflowRoute, async (route) => {
    if (route.request().method() !== "GET") {
      await route.continue();
      return;
    }
    const res = await route.fetch();
    const json = (await res.json()) as {
      messages?: Array<{
        id: string;
        role: string;
        content: string;
        orderIndex: number;
        createdAt: string;
      }>;
      brief?: {
        inScope?: string[];
        outOfScope?: string[];
        constraints?: string[];
      } | null;
    };
    const baseMessages = json.messages ?? [];
    const extraMessages = Array.from({ length: 12 }, (_, idx) => ({
      id: `overflow-clarify-${idx}`,
      role: idx % 2 === 0 ? "assistant" : "user",
      content:
        idx === 0
          ? "Focus on **quorum safety** and `RequestVote`:\n\n- Leader election invariants\n- Log replication safety"
          : `Overflow scoping message ${idx + 1} keeping chat scrollable inside the bounded pane while **markers** stay literal for Learner turns.`,
      orderIndex: baseMessages.length + idx,
      createdAt: "2026-12-01T10:10:00.000Z",
    }));
    json.messages = [...baseMessages, ...extraMessages];
    if (json.brief) {
      json.brief = {
        ...json.brief,
        inScope: [
          ...(json.brief.inScope ?? []),
          ...Array.from({ length: 12 }, (_, i) => `Consensus subtopic ${i + 1}`),
        ],
        outOfScope: [
          ...(json.brief.outOfScope ?? []),
          ...Array.from({ length: 6 }, (_, i) => `Excluded area ${i + 1}`),
        ],
        constraints: [
          ...(json.brief.constraints ?? []),
          ...Array.from({ length: 6 }, (_, i) => `Study constraint ${i + 1}`),
        ],
      };
    }
    await route.fulfill({ response: res, json });
  });

  await page.reload();
  await expect(readyCta).toBeVisible();
  if (!isMobile) {
    const clarifyRail = page.locator('[data-slot="clarify-rail"]');
    await expect
      .poll(() =>
        clarifyRail.evaluate((el) => el.scrollHeight > el.clientHeight),
      )
      .toBe(true);
    // Overflowing bottom-anchored rail must not clip its top items (Messages row stays reachable at scrollTop=0)
    const railOverflowGeometry = await clarifyRail.evaluate((el) => {
      el.scrollTop = 0;
      const railRect = el.getBoundingClientRect();
      const firstRow = el.querySelector("dl > div");
      const firstRect = firstRow?.getBoundingClientRect() ?? null;
      el.scrollTop = el.scrollHeight;
      const discardBtn = Array.from(el.querySelectorAll("button")).find(
        (btn) => btn.textContent?.trim() === "Discard draft",
      );
      const discardRect = discardBtn?.getBoundingClientRect() ?? null;
      return {
        firstTopWithinRail: firstRect ? firstRect.top >= railRect.top - 1 : false,
        discardBottomWithinRail: discardRect
          ? discardRect.bottom <= railRect.bottom + 1
          : false,
      };
    });
    expect(railOverflowGeometry).toEqual({
      firstTopWithinRail: true,
      discardBottomWithinRail: true,
    });
  }
  const clarifyMessageScroll = clarifyChatSection.locator(
    '[data-slot="intake-message-scroll"]',
  );
  await expect
    .poll(() =>
      clarifyMessageScroll.evaluate(
        (el) => el.scrollHeight > el.clientHeight,
      ),
    )
    .toBe(true);

  const clarifyOuterScroll = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
  }));
  expect(clarifyOuterScroll.scrollHeight).toBeLessThanOrEqual(
    clarifyOuterScroll.innerHeight,
  );

  // Assistant Markdown renders formatted HTML elements while Learner text stays plain text
  await expect(clarifyChatSection.locator("strong", { hasText: "quorum safety" })).toBeVisible();
  await expect(clarifyChatSection.locator("code", { hasText: "RequestVote" })).toBeVisible();
  await expect(
    clarifyChatSection.locator("ul li", { hasText: "Leader election invariants" }),
  ).toBeVisible();
  const rawLearnerPara = clarifyChatSection.locator("p", {
    hasText: rawLearnerTurn4,
  });
  await expect(rawLearnerPara).toBeVisible();
  expect(await rawLearnerPara.locator("strong, code").count()).toBe(0);

  // Composer stays pinned near bottom edge (above mobile tab bar on <768px) with ready CTA inline above it
  const clarifyComposerForm = composerInput.locator("xpath=ancestor::form[1]");
  const composerFormBox = await clarifyComposerForm.boundingBox();
  const readyCtaBox = await readyCta.boundingBox();
  expect(composerFormBox).not.toBeNull();
  expect(readyCtaBox).not.toBeNull();
  expect(readyCtaBox!.y + readyCtaBox!.height).toBeLessThanOrEqual(
    composerFormBox!.y + 1,
  );
  if (isMobile) {
    const mobileTabBarBox = await page
      .getByRole("navigation", { name: "Primary" })
      .boundingBox();
    expect(mobileTabBarBox).not.toBeNull();
    expect(composerFormBox!.y + composerFormBox!.height).toBeLessThanOrEqual(
      mobileTabBarBox!.y + 1,
    );
    expect(composerFormBox!.y + composerFormBox!.height).toBeGreaterThanOrEqual(
      mobileTabBarBox!.y - 48,
    );
  } else {
    const viewportHeight = page.viewportSize()!.height;
    expect(composerFormBox!.y + composerFormBox!.height).toBeLessThanOrEqual(
      viewportHeight + 1,
    );
    expect(composerFormBox!.y + composerFormBox!.height).toBeGreaterThanOrEqual(
      viewportHeight - 64,
    );
  }

  await page.unroute(clarifyOverflowRoute);
  await page.reload();
  await expect(readyCta).toBeVisible();

  // Step through live 1.5s polled multi-pass Draft Path generation progress transitions
  // (planning_blueprint -> expanding_chapters -> verifying_resources -> repairing_chapters)
  // so offline AI_MODE=fake deterministically exercises blueprint outline, URL counts, repair explanation,
  // Intake Brief recap, sidebar Drafts transition, and off-screen HUD "Review" notification.
  let holdGenerating = true;
  let detailPollCount = 0;
  const intakePollPattern = /\/api\/v1\/intakes(?:\/[^/]+)?(?:\?.*)?$/;
  await page.route(intakePollPattern, async (route) => {
    const req = route.request();
    if (!holdGenerating || req.method() !== "GET") {
      await route.continue();
      return;
    }
    const res = await route.fetch();
    const json = (await res.json()) as Record<string, unknown>;
    if (Array.isArray(json.intakes)) {
      json.intakes = (json.intakes as Array<Record<string, unknown>>).map(
        (item) => ({
          ...item,
          generationStatus: "generating",
          generationStage: "expanding_chapters",
          generationChaptersCompleted: 1,
          generationChaptersTotal: 2,
          hasDraftPath: false,
          draftPathTitle: null,
        }),
      );
    } else if ("generationStatus" in json) {
      detailPollCount += 1;
      json.generationStatus = "generating";
      json.draftPath = null;
      if (detailPollCount === 1) {
        json.generationStage = "expanding_chapters";
        json.generationChaptersCompleted = 1;
        json.generationChaptersTotal = 2;
        json.generationProgress = {
          draftTitle: topic,
          sourcesFound: 6,
          totalUrls: null,
          verifiedUrls: null,
          keptUrls: null,
          droppedUrls: null,
          blueprintRetryReason: null,
          repairingChapterCount: null,
          repairReason: null,
          chapters: [
            {
              key: "core-mental-models",
              title: "Core Mental Models",
              targetStepCount: 2,
              stepCount: 2,
              status: "expanded",
            },
            {
              key: "applied-practice",
              title: "Applied Practice",
              targetStepCount: 3,
              stepCount: null,
              status: "expanding",
            },
          ],
          updatedAt: "2026-12-01T10:15:01.000Z",
        };
      } else if (detailPollCount === 2) {
        json.generationStage = "verifying_resources";
        json.generationChaptersCompleted = 2;
        json.generationChaptersTotal = 2;
        json.generationProgress = {
          draftTitle: topic,
          sourcesFound: 9,
          totalUrls: 6,
          verifiedUrls: 4,
          keptUrls: 3,
          droppedUrls: 1,
          blueprintRetryReason: null,
          repairingChapterCount: null,
          repairReason: null,
          chapters: [
            {
              key: "core-mental-models",
              title: "Core Mental Models",
              targetStepCount: 2,
              stepCount: 2,
              status: "ready",
            },
            {
              key: "applied-practice",
              title: "Applied Practice",
              targetStepCount: 3,
              stepCount: 3,
              status: "expanded",
            },
          ],
          updatedAt: "2026-12-01T10:15:03.000Z",
        };
      } else {
        json.generationStage = "repairing_chapters";
        json.generationChaptersCompleted = 1;
        json.generationChaptersTotal = 2;
        json.generationProgress = {
          draftTitle: topic,
          sourcesFound: 11,
          totalUrls: 8,
          verifiedUrls: 7,
          keptUrls: 6,
          droppedUrls: 1,
          blueprintRetryReason: null,
          repairingChapterCount: 1,
          repairReason: "verification_quality",
          chapters: [
            {
              key: "core-mental-models",
              title: "Core Mental Models",
              targetStepCount: 2,
              stepCount: 2,
              status: "ready",
            },
            {
              key: "applied-practice",
              title: "Applied Practice",
              targetStepCount: 3,
              stepCount: 3,
              status: "repairing",
            },
          ],
          updatedAt: "2026-12-01T10:15:05.000Z",
        };
      }
    }
    await route.fulfill({ response: res, json });
  });

  // Explicit convergence: click inline Scope ready -> Generate Draft Path CTA -> 202 Accepted
  const generateResponsePromise = page.waitForResponse(
    (res) =>
      res.url().includes("/api/v1/intakes/") &&
      res.url().endsWith("/generate") &&
      res.request().method() === "POST",
  );
  await readyCta
    .getByRole("button", { name: "Generate Draft Path" })
    .click();
  const generateResponse = await generateResponsePromise;
  expect(generateResponse.status()).toBe(202);
  const generateBody = (await generateResponse.json()) as {
    generationStatus: string;
  };
  expect(generateBody.generationStatus).toBe("generating");

  const generatingView = page.locator('[data-slot="draft-path-generating"]');
  await expect(generatingView).toBeVisible();
  await expect(generatingView).toContainText("Building your Draft Path…");
  await expect(generatingView).toContainText(
    "This usually takes a few minutes — you can leave this page and check the sidebar anytime.",
  );

  // Observe Intake Brief recap beside generating ledger on desktop or stacked below on mobile
  const briefRecap = page.locator('[data-slot="draft-path-brief-recap"]');
  await expect(briefRecap).toBeVisible();
  await expect(briefRecap).toContainText("Intermediate");
  await expect(briefRecap).toContainText("5–8h");
  await expect(briefRecap).toContainText("Balanced");
  const genBox = await generatingView.boundingBox();
  const recapBox = await briefRecap.boundingBox();
  expect(genBox).not.toBeNull();
  expect(recapBox).not.toBeNull();
  if (isMobile) {
    expect(recapBox!.y).toBeGreaterThanOrEqual(genBox!.y + genBox!.height - 1);
  } else {
    expect(recapBox!.x).toBeGreaterThanOrEqual(genBox!.x + genBox!.width - 1);
  }

  // Verify live 1.5s polling transitions through blueprint outline, sources, URL verification, and Chapter repair
  await expect(generatingView).toContainText("Expanding Chapters & Study Briefs");
  await expect(generatingView).toContainText("1 of 2 Chapters");
  await expect(generatingView).toContainText("6 sources found");
  const blueprintOutline = generatingView.locator('[data-slot="draft-path-blueprint-outline"]');
  await expect(blueprintOutline).toBeVisible();
  await expect(
    blueprintOutline.locator('[data-slot="draft-path-blueprint-title"]'),
  ).toHaveText(topic);
  await expect(
    blueprintOutline.locator('[data-chapter-key="core-mental-models"]'),
  ).toHaveAttribute("data-chapter-status", "expanded");
  await expect(
    blueprintOutline.locator('[data-chapter-key="applied-practice"]'),
  ).toHaveAttribute("data-chapter-status", "expanding");

  await expect(generatingView).toContainText("Verifying Resource links");
  await expect(generatingView).toContainText("Verified 4 / 6 links");
  await expect(generatingView).toContainText("3 kept, 1 dropped");

  await expect(generatingView).toContainText("Repairing Chapter links");
  await expect(generatingView).toContainText("Repairing 1 Chapter");
  await expect(generatingView).toContainText(
    /unreachable or homepage-only links/i,
  );

  // Navigate away while generating -> Settings
  if (isMobile) {
    await page
      .getByRole("navigation", { name: "Primary" })
      .getByRole("link", { name: "Settings" })
      .click();
  } else {
    await page.getByRole("link", { name: "Settings", exact: true }).click();
  }
  await expect(
    page.getByRole("heading", { level: 1, name: "Settings" }),
  ).toBeVisible();

  // Observe Drafts status in sidebar (desktop) or Switch Path sheet (mobile)
  if (isMobile) {
    await page.getByRole("button", { name: "Switch Path" }).click();
    const mobileSheet = page.locator('[data-slot="mobile-path-sheet"]');
    await expect(mobileSheet).toBeVisible();
    await expect(mobileSheet).toContainText("Drafts");
    await expect(mobileSheet).toContainText(topic);
    await expect(mobileSheet).toContainText("Generating");
    await page.keyboard.press("Escape");
    await expect(mobileSheet).toBeHidden();
  } else {
    const pathsNav = page.getByRole("navigation", { name: "Paths" });
    await expect(
      pathsNav.getByRole("heading", { level: 2, name: "Drafts" }),
    ).toBeVisible();
    const sidebarDraftLink = pathsNav.getByRole("link", {
      name: new RegExp(topic),
    });
    await expect(sidebarDraftLink).toBeVisible();
    await expect(
      sidebarDraftLink.locator('[data-status="generating"]'),
    ).toBeVisible();
  }

  // Release hold so the 3s conditional poll picks up the ready Draft Path from the real API
  holdGenerating = false;
  await page.unroute(intakePollPattern);

  const hud = page.locator('[data-slot="hud"]');
  await expect(hud).toContainText(`Draft Path ready: ${topic}`, {
    timeout: 10_000,
  });
  if (!isMobile) {
    const pathsNav = page.getByRole("navigation", { name: "Paths" });
    await expect(
      pathsNav
        .getByRole("link", { name: new RegExp(topic) })
        .locator('[data-status="ready"]'),
    ).toBeVisible();
  }

  await hud.getByRole("button", { name: "Review" }).click();

  await expect(
    stepper.locator('li[aria-current="step"]'),
  ).toContainText("Review Draft Path");

  const draftPreview = page.getByRole("region", { name: "Draft Path preview" });
  await expect(
    draftPreview.getByRole("heading", { level: 2, name: topic }),
  ).toBeVisible();

  // Editable Draft Path header shows only "Discard draft" (omitting duplicate "Refine with chat"),
  // while sticky footer retains plain "Refine with chat".
  const draftHeader = page.locator("main > header").first();
  await expect(
    draftHeader.getByRole("button", { name: "Discard draft" }),
  ).toBeVisible();
  await expect(
    draftHeader.getByRole("button", { name: "Refine with chat" }),
  ).toHaveCount(0);

  // Collapsible Draft Path chapters (Ch 1 open, Ch 2 collapsed) + expandable Step row
  const ch1Toggle = draftPreview.getByRole("button", {
    name: /Core Mental Models.*Steps/,
  });
  const ch2Toggle = draftPreview.getByRole("button", {
    name: /Applied Practice.*Steps/,
  });
  await expect(ch1Toggle).toHaveAttribute("aria-expanded", "true");
  await expect(ch2Toggle).toHaveAttribute("aria-expanded", "false");

  const draftStep1Toggle = draftPreview.getByRole("button", {
    name: new RegExp(`Foundations of ${topic}`),
  });
  await expect(draftStep1Toggle).toHaveAttribute("aria-expanded", "false");
  await draftStep1Toggle.click();
  await expect(draftStep1Toggle).toHaveAttribute("aria-expanded", "true");
  await expect(
    draftPreview.getByText(
      'Read the "Core Mental Models official docs" doc section and "Core Mental Models architecture guide" article to map core terminology, architecture boundaries, and primary failure modes, then summarize three invariants in your Notes.',
    ),
  ).toBeVisible();

  await ch2Toggle.click();
  await expect(ch2Toggle).toHaveAttribute("aria-expanded", "true");
  const intakeActions = page.getByRole("region", { name: "Intake actions" });
  await expect(intakeActions).toContainText("2 Chapters, 4 Steps");

  // Stage 3 Q&A (no regeneration) & explicit Revision
  await intakeActions
    .getByRole("button", { name: "Refine with chat" })
    .click();
  const refineDialog = page.getByRole("dialog", { name: "Refine Draft Path" });
  await expect(refineDialog).toBeVisible();
  await expect(
    refineDialog.getByRole("button", { name: "Go deeper (more Chapters & Steps)" }),
  ).toBeVisible();
  await expect(
    refineDialog.getByRole("button", { name: "Make it more compact" }),
  ).toBeVisible();

  const stage3QaGenerateRequests: string[] = [];
  const trackStage3QaGenerate = (req: import("@playwright/test").Request) => {
    if (
      req.method() === "POST" &&
      /\/api\/v1\/intakes\/[^/]+\/generate$/.test(req.url())
    ) {
      stage3QaGenerateRequests.push(req.url());
    }
  };
  page.on("request", trackStage3QaGenerate);

  const refineInput = refineDialog.getByRole("textbox", { name: "Your reply" });
  const refineSend = refineDialog.getByRole("button", { name: "Send" });
  const stage3Question = "Why is Chapter 1 first, and is Step 1 a quiz?";
  const qaResponsePromise = page.waitForResponse(
    (res) =>
      res.url().includes(`/api/v1/intakes/${createdIntake.id}/messages`) &&
      res.request().method() === "POST",
  );
  await refineInput.fill(stage3Question);
  await refineSend.click();
  const qaResponse = await qaResponsePromise;
  expect(qaResponse.status()).toBe(200);
  await expect(refineInput).toBeEnabled();
  const qaSseBody = await qaResponse.text();
  expect(qaSseBody).toContain('"generationStatus":"idle"');
  expect(stage3QaGenerateRequests).toEqual([]);
  page.off("request", trackStage3QaGenerate);

  await expect(
    refineDialog.getByText(
      new RegExp(
        `Step "Foundations of ${topic}" in "Core Mental Models" uses completionMode quiz`,
      ),
    ),
  ).toBeVisible();
  await expect(
    page.locator('[data-slot="draft-path-refining-banner"]'),
  ).toHaveCount(0);

  // Stage 3 revision: chat request on desktop (request_draft_revision), quick-revision chip on mobile (POST /generate 202)
  if (!isMobile) {
    const revChatPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/v1/intakes/${createdIntake.id}/messages`) &&
        res.request().method() === "POST",
    );
    await refineInput.fill("Add a hands-on project");
    await refineSend.click();
    const revChatRes = await revChatPromise;
    expect(revChatRes.status()).toBe(200);
    await expect(
      refineDialog.getByText(
        new RegExp(
          `Understood—I am updating your ${topic} Draft Path based on your request now.`,
        ),
      ),
    ).toBeVisible();
  } else {
    const quickRevPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/v1/intakes/${createdIntake.id}/generate`) &&
        res.request().method() === "POST",
    );
    await refineDialog
      .getByRole("button", { name: "Make it more hands-on" })
      .click();
    const quickRevRes = await quickRevPromise;
    expect(quickRevRes.status()).toBe(202);
    const quickRevBody = (await quickRevRes.json()) as {
      generationStatus: string;
    };
    expect(quickRevBody.generationStatus).toBe("generating");
    await expect(
      refineDialog.locator('[data-slot="draft-path-refining-banner"]'),
    ).toBeVisible();
  }

  await refineDialog
    .getByRole("button", { name: "Close refinement chat" })
    .click();
  await expect(refineDialog).toBeHidden();

  await expect(intakeActions).toContainText("2 Chapters, 5 Steps", {
    timeout: 10_000,
  });
  if ((await ch2Toggle.getAttribute("aria-expanded")) !== "true") {
    await ch2Toggle.click();
  }
  await expect(
    draftPreview.getByRole("button", {
      name: /Hands-on project: Applied Practice/,
    }),
  ).toBeVisible();

  await intakeActions.getByRole("button", { name: "Start Path" }).click();

  // 3. Progressive Step Workspace (no PathTabs, sticky breadcrumb, Resource Undo HUD, desktop rail vs mobile ?tab= sub-tabs)
  const step1Title = `Foundations of ${topic}`;
  const step2Title = "Core patterns & trade-offs";

  await expect(
    page.getByRole("heading", { level: 1, name: "Core Mental Models" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: step1Title }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Start Step 1" }).click();

  await expect(
    page.getByRole("heading", { level: 1, name: step1Title }),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Path views" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Path actions" }),
  ).toHaveCount(0);

  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(
    breadcrumb.getByRole("link", { name: `Back to Path: ${topic}` }),
  ).toBeVisible();
  await expect(
    breadcrumb.getByText("Core Mental Models · Step 1 of 2"),
  ).toBeVisible();

  await expect(
    page.getByRole("heading", { level: 2, name: "Study Brief" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      'Read the "Core Mental Models official docs" doc section and "Core Mental Models architecture guide" article to map core terminology, architecture boundaries, and primary failure modes, then summarize three invariants in your Notes.',
    ),
  ).toBeVisible();

  // Study Guide is NOT auto-generated on open; Resources starts expanded on quiz Step with no Study Guide
  await expect(
    page.getByRole("button", { name: "Generate Study Guide" }),
  ).toBeVisible();
  await expect(page.getByText(/^Generated /)).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /^Resources \(2\)/ }),
  ).toHaveAttribute("aria-expanded", "true");

  // Optimistic Resource removal + 5-second Undo HUD
  const firstResourceTitle = "Core Mental Models official docs";
  const firstResourceLink = page.getByRole("link", {
    name: new RegExp(firstResourceTitle),
  });
  await expect(firstResourceLink).toBeVisible();
  // Safe fallback when ogImageUrl is null: plain hairline link row with no <img>
  expect(await firstResourceLink.locator("img").count()).toBe(0);

  await page
    .getByRole("button", { name: `Remove “${firstResourceTitle}”` })
    .click();

  await expect(
    page.getByRole("link", { name: new RegExp(firstResourceTitle) }),
  ).toHaveCount(0);
  await expect(hud).toContainText("Resource removed");
  await hud.getByRole("button", { name: "Undo" }).click();
  await expect(
    page.getByRole("link", { name: new RegExp(firstResourceTitle) }),
  ).toBeVisible();

  // Interactive Resources: add a YouTube URL via + Add Resource -> auto-tags Video + 16:9 click-to-load player,
  // plus non-video Resource with og:image preview rendered cleanly without external fetches.
  await expect(page.locator("iframe")).toHaveCount(0);

  const youtubeTitle = "Raft Consensus Walkthrough";
  const youtubeUrl = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
  await page.getByRole("button", { name: "Add Resource" }).click();
  await page.getByLabel("Title").fill(youtubeTitle);
  await page.getByLabel("URL").fill(youtubeUrl);

  const addYoutubeResPromise = page.waitForResponse(
    (res) =>
      res.url().includes("/api/v1/steps/") &&
      res.url().endsWith("/resources") &&
      res.request().method() === "POST",
  );
  await page
    .locator("form")
    .getByRole("button", { name: "Add Resource" })
    .click();
  const addYoutubeRes = await addYoutubeResPromise;
  expect(addYoutubeRes.status()).toBe(201);
  const addedYoutubeJson = (await addYoutubeRes.json()) as {
    kind: string;
    ogImageUrl: string | null;
  };
  expect(addedYoutubeJson.kind).toBe("video");
  expect(addedYoutubeJson.ogImageUrl).toBeNull();

  // Zero <iframe> prior to click; 16:9 click-to-load player + Video tag visible
  await expect(page.locator("iframe")).toHaveCount(0);
  const ytPlayButton = page.getByRole("button", {
    name: `Play video: ${youtubeTitle}`,
  });
  await expect(ytPlayButton).toBeVisible();
  const ytPlayerBox = await ytPlayButton.boundingBox();
  expect(ytPlayerBox).not.toBeNull();
  expect(
    Math.abs(ytPlayerBox!.width / ytPlayerBox!.height - 16 / 9),
  ).toBeLessThan(0.15);

  const ytLink = page.getByRole("link", {
    name: new RegExp(youtubeTitle),
  });
  await expect(ytLink).toContainText("Video");
  await expect(ytLink).toContainText("www.youtube.com");

  // Clicking play swaps poster for privacy-enhanced youtube-nocookie.com iframe
  await ytPlayButton.click();
  await expect(ytPlayButton).toBeHidden();
  const ytIframe = page.locator(`iframe[title="${youtubeTitle}"]`);
  await expect(ytIframe).toBeVisible();
  await expect(ytIframe).toHaveAttribute(
    "src",
    "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&autoplay=1",
  );

  // Add a non-video Resource and surface an offline-routed og:image preview row
  const ogPreviewTitle = "Raft Paper Notes";
  const ogPreviewUrl = "https://web.dev/articles/raft-consensus";
  const ogImageUrl = "https://cdn.example.com/raft-og.svg";
  await page.route(/\/api\/v1\/steps\/[^/]+\/resources$/, async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    const res = await route.fetch();
    const json = (await res.json()) as Record<string, unknown>;
    if (json.title === ogPreviewTitle) {
      json.ogImageUrl = ogImageUrl;
    }
    await route.fulfill({ response: res, json });
  });
  await page.route(/\/api\/v1\/paths\/[^/]+\/steps\/[^/]+$/, async (route) => {
    if (route.request().method() !== "GET") {
      await route.continue();
      return;
    }
    const res = await route.fetch();
    const json = (await res.json()) as {
      step?: { resources?: Array<Record<string, unknown>> };
    };
    if (json.step?.resources) {
      json.step.resources = json.step.resources.map((entry) =>
        entry.title === ogPreviewTitle
          ? { ...entry, ogImageUrl }
          : entry,
      );
    }
    await route.fulfill({ response: res, json });
  });

  await page.getByRole("button", { name: "Add Resource" }).click();
  await page.getByLabel("Title").fill(ogPreviewTitle);
  await page.getByLabel("URL").fill(ogPreviewUrl);
  await page
    .locator("form")
    .getByRole("button", { name: "Add Resource" })
    .click();

  const ogResourceLink = page.getByRole("link", {
    name: new RegExp(ogPreviewTitle),
  });
  await expect(ogResourceLink).toBeVisible();
  const ogImg = ogResourceLink.locator("img");
  await expect(ogImg).toHaveAttribute("src", ogImageUrl);
  await expect(ogImg).toHaveAttribute("referrerpolicy", "no-referrer");
  await expect(ogImg).toHaveAttribute("loading", "lazy");

  // Step Companion geometry:
  // - Desktop (>=1120px): full-height Tutor | Notes rail with bottom-pinned composer and zero vertical height jump when switching tabs
  // - Mobile (<1120px): Tutor & Notes tabs lock viewport height above bottom tab bar (Study & Quiz keep document scroll)
  const companionAside = page.getByRole("complementary", { name: "Step companion" });
  if (!isMobile) {
    await page.evaluate(() => window.scrollTo(0, 0));
    const viewportHeight = page.viewportSize()!.height;
    const tutorAsideBox = await companionAside.boundingBox();
    expect(tutorAsideBox).not.toBeNull();
    expect(Math.abs(tutorAsideBox!.height - (viewportHeight - 80))).toBeLessThanOrEqual(2);
    expect(tutorAsideBox!.y + tutorAsideBox!.height).toBeGreaterThanOrEqual(
      viewportHeight - 32,
    );

    const emptyTutorForm = companionAside
      .getByRole("textbox", { name: "Ask Tutor" })
      .locator("xpath=ancestor::form[1]");
    const emptyTutorFormBox = await emptyTutorForm.boundingBox();
    expect(emptyTutorFormBox).not.toBeNull();
    expect(emptyTutorFormBox!.y + emptyTutorFormBox!.height).toBeGreaterThanOrEqual(
      tutorAsideBox!.y + tutorAsideBox!.height - 24,
    );

    const railTabs = page.getByRole("tablist", { name: "Companion rail" });
    await railTabs.getByRole("tab", { name: "Notes" }).click();
    const notesAsideBox = await companionAside.boundingBox();
    expect(notesAsideBox).not.toBeNull();
    expect(Math.abs(notesAsideBox!.height - tutorAsideBox!.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(notesAsideBox!.y - tutorAsideBox!.y)).toBeLessThanOrEqual(1);

    const railNoteBox = await page
      .getByRole("textbox", { name: "Note" })
      .boundingBox();
    expect(railNoteBox).not.toBeNull();
    expect(railNoteBox!.y + railNoteBox!.height).toBeGreaterThanOrEqual(
      notesAsideBox!.y + notesAsideBox!.height - 24,
    );
    await railTabs.getByRole("tab", { name: "Tutor" }).click();
  } else {
    await expect(page.locator('[data-viewport-lock="compact"]')).toHaveCount(0);
    const stepTabs = page.getByRole("tablist", { name: "Step sections" });
    const mobileTabBarBox = await page
      .getByRole("navigation", { name: "Primary" })
      .boundingBox();
    expect(mobileTabBarBox).not.toBeNull();

    await stepTabs.getByRole("tab", { name: "Tutor" }).click();
    await expect(page.locator('[data-viewport-lock="compact"]')).toHaveCount(1);
    const tutorScrollCheck = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    }));
    expect(tutorScrollCheck.scrollHeight).toBeLessThanOrEqual(tutorScrollCheck.innerHeight);
    const mobileTutorFormBox = await page
      .getByRole("textbox", { name: "Ask Tutor" })
      .locator("xpath=ancestor::form[1]")
      .boundingBox();
    expect(mobileTutorFormBox).not.toBeNull();
    expect(mobileTutorFormBox!.y + mobileTutorFormBox!.height).toBeLessThanOrEqual(
      mobileTabBarBox!.y + 1,
    );
    expect(mobileTutorFormBox!.y + mobileTutorFormBox!.height).toBeGreaterThanOrEqual(
      mobileTabBarBox!.y - 48,
    );

    await stepTabs.getByRole("tab", { name: "Notes" }).click();
    await expect(page.locator('[data-viewport-lock="compact"]')).toHaveCount(1);
    const mobileNoteBox = await page
      .getByRole("textbox", { name: "Note" })
      .boundingBox();
    expect(mobileNoteBox).not.toBeNull();
    expect(mobileNoteBox!.y + mobileNoteBox!.height).toBeLessThanOrEqual(
      mobileTabBarBox!.y + 1,
    );
    expect(mobileNoteBox!.y + mobileNoteBox!.height).toBeGreaterThanOrEqual(
      mobileTabBarBox!.y - 48,
    );

    await stepTabs.getByRole("tab", { name: "Study" }).click();
    await expect(page.locator('[data-viewport-lock="compact"]')).toHaveCount(0);
  }

  // Interactive Step Learning: compact inline Study Guide trigger row -> centered reading modal (max-w-3xl),
  // mid-stream modal close & reopen continuity, Regenerate in modal header, Resources (4) stays expanded by default,
  // Ask Tutor & Take the Quiz handoffs auto-closing the reading modal without stacked overlays.
  let releaseStudyGuideStream!: () => void;
  const studyGuideStreamHold = new Promise<void>((resolve) => {
    releaseStudyGuideStream = resolve;
  });
  let holdFirstStudyGuide = true;
  const studyGuideRoutePattern = /\/api\/v1\/paths\/[^/]+\/steps\/[^/]+\/study-guide$/;
  await page.route(studyGuideRoutePattern, async (route) => {
    if (!holdFirstStudyGuide || route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    holdFirstStudyGuide = false;
    const res = await route.fetch();
    await studyGuideStreamHold;
    await route.fulfill({ response: res });
  });

  await page.getByRole("button", { name: "Generate Study Guide" }).click();
  const studyGuideDialog = page.getByRole("dialog", { name: "Study Guide" });
  await expect(studyGuideDialog).toBeVisible();
  await expect(studyGuideDialog).toHaveAttribute("data-variant", "reading");
  await expect(studyGuideDialog).toContainText("Writing Study Guide…");

  // Close mid-stream: SSE generation stays alive with inline "Writing…" and "Open Study Guide"
  await page.keyboard.press("Escape");
  await expect(studyGuideDialog).toBeHidden();
  await expect(page.getByText("Writing…")).toBeVisible();
  const openStudyGuideBtn = page.getByRole("button", { name: "Open Study Guide" });
  await expect(openStudyGuideBtn).toBeVisible();

  // Reopen mid-stream and allow real SSE response to finish
  await openStudyGuideBtn.click();
  await expect(studyGuideDialog).toBeVisible();
  releaseStudyGuideStream();
  await page.unroute(studyGuideRoutePattern);

  await expect(
    studyGuideDialog.getByRole("heading", { level: 3, name: "How to approach this Step" }),
  ).toBeVisible();
  await expect(
    studyGuideDialog.getByRole("heading", { level: 3, name: "Quick Self-Check" }),
  ).toBeVisible();
  await expect(studyGuideDialog.locator("table").first()).toBeVisible();
  await expect(
    studyGuideDialog.getByText(/^Generated\s+\d{1,2}\s+[A-Z][a-z]{2}$/),
  ).toBeVisible();
  await expect(
    studyGuideDialog
      .locator('[data-slot="study-guide-handoff"]')
      .getByRole("button", { name: "Take the Quiz" }),
  ).toBeVisible();

  // Regenerate inside modal header keeps reading modal open and updates content cleanly
  const regenerateGuideBtn = studyGuideDialog.getByRole("button", {
    name: "Regenerate",
  });
  await expect(regenerateGuideBtn).toBeEnabled();
  await regenerateGuideBtn.click();
  await expect(
    studyGuideDialog.getByRole("heading", { level: 3, name: "How to approach this Step" }),
  ).toBeVisible();
  await expect(regenerateGuideBtn).toBeEnabled();

  // Take the Quiz handoff in modal footer auto-closes Study Guide modal before opening Step Quiz sheet (no stacked dialogs)
  await studyGuideDialog
    .locator('[data-slot="study-guide-handoff"]')
    .getByRole("button", { name: "Take the Quiz" })
    .click();
  await expect(studyGuideDialog).toBeHidden();
  const quizSheetFromGuide = page.getByRole("dialog", { name: "Step Quiz" });
  await expect(quizSheetFromGuide).toBeVisible();
  await expect(page.locator('[role="dialog"]')).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(quizSheetFromGuide).toBeHidden();

  // Resources (4) remains expanded by default even after Study Guide exists
  const resourcesToggle = page.getByRole("button", { name: /^Resources \(4\)/ });
  await expect(resourcesToggle).toHaveAttribute("aria-expanded", "true");

  // Reopen Study Guide modal and click Ask Tutor on Quick Self-Check -> auto-closes modal -> switches & streams Tutor
  await page.getByRole("button", { name: "Open Study Guide" }).click();
  await expect(studyGuideDialog).toBeVisible();
  await studyGuideDialog.getByRole("button", { name: /^Ask Tutor:/i }).first().click();
  await expect(studyGuideDialog).toBeHidden();
  if (isMobile) {
    await expect(page).toHaveURL(/[?&]tab=tutor/);
    await expect(
      page.getByRole("tablist", { name: "Step sections" }).getByRole("tab", { name: "Tutor" }),
    ).toHaveAttribute("aria-selected", "true");
  } else {
    await expect(
      page.getByRole("tablist", { name: "Companion rail" }).getByRole("tab", { name: "Tutor" }),
    ).toHaveAttribute("aria-selected", "true");
  }

  const tutorPanel = page.locator('[data-tab-panel="tutor"]');
  await expect(
    tutorPanel.getByRole("button", { name: "Append to Notes" }).first(),
  ).toBeVisible();

  const tutorComposer = tutorPanel.getByRole("textbox", { name: "Ask Tutor" });
  const tutorSendButton = tutorPanel.getByRole("button", { name: "Send" });
  const tutorComposerForm = tutorComposer.locator("xpath=ancestor::form[1]");
  const tutorSendBox = await tutorSendButton.boundingBox();
  const tutorFormBox = await tutorComposerForm.boundingBox();
  expect(tutorSendBox).not.toBeNull();
  expect(tutorFormBox).not.toBeNull();
  expect(tutorSendBox!.x).toBeGreaterThanOrEqual(tutorFormBox!.x);
  expect(tutorSendBox!.x + tutorSendBox!.width).toBeLessThanOrEqual(
    tutorFormBox!.x + tutorFormBox!.width + 1,
  );
  expect(tutorSendBox!.y).toBeGreaterThanOrEqual(tutorFormBox!.y);
  expect(tutorSendBox!.y + tutorSendBox!.height).toBeLessThanOrEqual(
    tutorFormBox!.y + tutorFormBox!.height + 1,
  );
  if (!isMobile) {
    expect(tutorSendBox!.width).toBeLessThanOrEqual(32);
    expect(tutorSendBox!.height).toBeLessThanOrEqual(32);
  } else {
    expect(tutorSendBox!.width).toBeGreaterThanOrEqual(44);
    expect(tutorSendBox!.height).toBeGreaterThanOrEqual(44);
  }

  const currentStepUrl = page.url().split("?")[0]!;
  await tutorComposer.click();
  await page.keyboard.press("]");
  await page.keyboard.press("[");
  expect(page.url().split("?")[0]).toBe(currentStepUrl);
  await tutorComposer.fill("");

  await tutorPanel.getByRole("button", { name: "Append to Notes" }).first().click();
  await expect(tutorPanel.getByText("Appended to Notes")).toBeVisible();

  // Notes: mobile switches URL-synced ?tab=notes sub-tab; desktop switches Variant A Companion rail to Notes
  if (isMobile) {
    const stepTabs = page.getByRole("tablist", { name: "Step sections" });
    await expect(stepTabs).toBeVisible();
    await stepTabs.getByRole("tab", { name: "Notes" }).click();
    await expect(page).toHaveURL(/[?&]tab=notes/);
  } else {
    const railTabs = page.getByRole("tablist", { name: "Companion rail" });
    await expect(page.locator('[data-slot="notes-indicator-dot"]')).toBeVisible();
    await railTabs.getByRole("tab", { name: "Notes" }).click();
    await expect(railTabs.getByRole("tab", { name: "Notes" })).toHaveAttribute("aria-selected", "true");
  }

  const noteInput = page.getByRole("textbox", { name: "Note" });
  const appendedText = await noteInput.inputValue();
  expect(appendedText.trim().length).toBeGreaterThan(10);
  await noteInput.fill(`${appendedText}\n\n${noteMarker}`);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  // Verify Note Write/Preview toggle
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByText(noteMarker)).toBeVisible();
  await page.getByRole("button", { name: "Write", exact: true }).click();

  // 4. Focused Step Quiz Runner Sheet (mid-attempt resume, shortcuts / stepped nav, pass review -> Continue to Next Step)
  if (isMobile) {
    const stepTabs = page.getByRole("tablist", { name: "Step sections" });
    await stepTabs.getByRole("tab", { name: "Quiz" }).click();
    await expect(page).toHaveURL(/[?&]tab=quiz/);
  }

  await page.getByRole("button", { name: "Take Quiz", exact: true }).click();
  const quizDialog = page.getByRole("dialog", { name: "Step Quiz" });
  await expect(quizDialog).toBeVisible();
  await expect(quizDialog.getByText("Question 1 of 6")).toBeVisible();

  // Answer Question 1, close sheet, verify "Resume Quiz (1/6)" preserves in-memory answers
  if (isMobile) {
    await quizDialog
      .locator("label", { hasText: deterministicQuestionAnswers[0][0] })
      .click();
    await quizDialog.getByRole("button", { name: "Close Quiz" }).click();
  } else {
    await page.keyboard.press("1");
    await page.keyboard.press("Escape");
  }

  await expect(quizDialog).toBeHidden();
  const resumeButton = page.getByRole("button", { name: "Resume Quiz (1/6)", exact: true });
  await expect(resumeButton).toBeVisible();
  await resumeButton.click();

  await expect(quizDialog).toBeVisible();
  await expect(
    quizDialog.getByLabel(deterministicQuestionAnswers[0][0]),
  ).toBeChecked();

  // Complete all 6 questions (keyboard shortcuts on desktop; tap + Next/Submit on mobile)
  if (isMobile) {
    await quizDialog.getByRole("button", { name: "Next" }).click();
    for (let q = 1; q < deterministicQuestionAnswers.length; q += 1) {
      await expect(
        quizDialog.getByText(`Question ${q + 1} of 6`),
      ).toBeVisible();
      for (const answerLabel of deterministicQuestionAnswers[q]) {
        await quizDialog.locator("label", { hasText: answerLabel }).click();
      }
      if (q < deterministicQuestionAnswers.length - 1) {
        await quizDialog.getByRole("button", { name: "Next" }).click();
      } else {
        await quizDialog
          .getByRole("button", { name: "Submit answers" })
          .click();
      }
    }
  } else {
    // Advance Q1 -> Q2 with Enter, verify ArrowLeft goes back to Q1, then Enter back to Q2
    await page.keyboard.press("Enter");
    await expect(quizDialog.getByText("Question 2 of 6")).toBeVisible();
    await page.keyboard.press("ArrowLeft");
    await expect(quizDialog.getByText("Question 1 of 6")).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(quizDialog.getByText("Question 2 of 6")).toBeVisible();

    for (let q = 1; q < deterministicKeyboardKeys.length; q += 1) {
      await expect(
        quizDialog.getByText(`Question ${q + 1} of 6`),
      ).toBeVisible();
      for (const key of deterministicKeyboardKeys[q]) {
        await page.keyboard.press(key);
      }
      await page.keyboard.press("Enter");
    }
  }

  // Verify in-sheet graded results, Badge, and Continue to Next Step
  await expect(quizDialog.getByText("Passed", { exact: true })).toBeVisible();
  await expect(quizDialog.getByText("100%", { exact: true })).toBeVisible();
  await expect(quizDialog.getByText("+50 XP")).toBeVisible();
  await expect(
    quizDialog.getByText("Step complete. The next Step is unlocked."),
  ).toBeVisible();
  await expect(quizDialog.getByText("Badge earned: First Step")).toBeVisible();

  await quizDialog
    .getByRole("button", { name: "Continue to Next Step" })
    .click();

  // Landed on unlocked Step 2
  await expect(quizDialog).toBeHidden();
  await expect(
    page.getByRole("heading", { level: 1, name: step2Title }),
  ).toBeVisible();
  await expect(
    page.getByText("Current unlocked Step, Quiz check"),
  ).toBeVisible();

  // 5. Return to Step 1 ([ shortcut on desktop, breadcrumb link on mobile) and reload to prove persistence
  if (isMobile) {
    await page
      .getByRole("link", { name: `Previous Step: ${step1Title}` })
      .click();
  } else {
    await page.keyboard.press("[");
  }

  await expect(
    page.getByRole("heading", { level: 1, name: step1Title }),
  ).toBeVisible();

  await page.reload();
  await expect(page.getByText("Completed via Quiz")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Open Study Guide" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^Resources \(4\)/ }),
  ).toHaveAttribute("aria-expanded", "true");

  // Verify Tutor message survived reload, then Reset without altering Study Guide or Note
  if (isMobile) {
    await page
      .getByRole("tablist", { name: "Step sections" })
      .getByRole("tab", { name: "Tutor" })
      .click();
  }
  await expect(
    tutorPanel.getByRole("button", { name: "Append to Notes" }).first(),
  ).toBeVisible();
  if (isMobile) {
    await tutorPanel.getByRole("button", { name: "Reset", exact: true }).click();
  } else {
    await page.getByRole("button", { name: "Reset Tutor conversation" }).click();
  }
  await expect(
    tutorPanel.getByRole("button", { name: "Append to Notes" }),
  ).toHaveCount(0);

  if (isMobile) {
    await page
      .getByRole("tablist", { name: "Step sections" })
      .getByRole("tab", { name: "Notes" })
      .click();
  } else {
    await page
      .getByRole("tablist", { name: "Companion rail" })
      .getByRole("tab", { name: "Notes" })
      .click();
  }
  expect(await page.getByRole("textbox", { name: "Note" }).inputValue()).toContain(
    noteMarker,
  );

  // 6. Navigate to Path Plan via breadcrumb, check progress & URL-synced expanded Chapters (?open=)
  await page
    .getByRole("navigation", { name: "Breadcrumb" })
    .getByRole("link", { name: `Back to Path: ${topic}` })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: topic }),
  ).toBeVisible();

  const pathProgress = page.getByRole("progressbar", { name: "Path progress" });
  await expect(pathProgress).toHaveAttribute("aria-valuetext", "1/5 Steps");
  await expect(
    page.getByRole("img", { name: `“${step1Title}” completed via Quiz` }),
  ).toBeVisible();
  await expect(page.getByText("Next Step, Quiz, 1 Resource")).toBeVisible();
  await expect(
    page.getByRole("link", { name: step2Title, exact: true }),
  ).toBeVisible();

  // Expand collapsed Chapter 2 and verify ?open= persists across reload
  const showCh2Steps = page.getByRole("button", { name: "Show 3 Steps" });
  await expect(showCh2Steps).toHaveAttribute("aria-expanded", "false");
  await showCh2Steps.click();
  await expect(page).toHaveURL(/[?&]open=/);
  await expect(
    page.getByRole("button", { name: "Hide 3 Steps" }),
  ).toHaveAttribute("aria-expanded", "true");

  await page.reload();
  await expect(
    page.getByRole("button", { name: "Hide 3 Steps" }),
  ).toHaveAttribute("aria-expanded", "true");

  // Confirm Today view reflects persisted XP (50 XP) and active weekly Streak
  const pathTabs = page.getByRole("navigation", { name: "Path views" });
  await pathTabs.getByRole("link", { name: /^Today/ }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Core Mental Models" }),
  ).toBeVisible();
  await expect(
    page
      .locator("p", { hasText: "This week counts." })
      .and(page.locator(":visible")),
  ).toBeVisible();
  await expect(
    page.getByText(/\b50\s*XP\b/).and(page.locator(":visible")).first(),
  ).toBeVisible();

  // Confirm Badges view reflects persisted First Step Badge
  await pathTabs.getByRole("link", { name: /^Badges/ }).click();
  await expect(page.getByText(`1 of 4 earned in ${topic}.`)).toBeVisible();
  await expect(page.getByText("First Step", { exact: true })).toBeVisible();

  // 7. Return to Path view and generate Chapter 1 Summary inside centered reading modal grounded in saved Note
  await pathTabs.getByRole("link", { name: /^Path/ }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: topic }),
  ).toBeVisible();

  // Only reached Chapter 1 exposes compact Chapter Summary trigger (unreached Chapter 2 stays gated),
  // and Chapter 1 Steps stay visible beside/below the trigger without accordion crowding.
  await expect(page.getByText("Chapter Summary")).toHaveCount(1);
  await expect(
    page.getByRole("link", { name: step2Title, exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Generate", exact: true }).click();

  const summaryDialog = page.getByRole("dialog", { name: "Chapter Summary" });
  await expect(summaryDialog).toBeVisible();
  await expect(summaryDialog).toHaveAttribute("data-variant", "reading");
  await expect(summaryDialog.getByText("From Your Notes")).toBeVisible();
  await expect(summaryDialog.getByText(noteMarker)).toBeVisible();
  await expect(
    summaryDialog.getByRole("button", { name: "Regenerate" }),
  ).toBeEnabled();
  await summaryDialog
    .getByRole("button", { name: "Close Chapter Summary" })
    .click();
  await expect(summaryDialog).toBeHidden();

  // Reload to prove Chapter Summary cached persistence & lazy modal loading
  await page.reload();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(summaryDialog).toBeVisible();
  await expect(summaryDialog.getByText(noteMarker)).toBeVisible();
  await expect(
    summaryDialog.getByRole("button", { name: "Regenerate" }),
  ).toBeVisible();
  await summaryDialog
    .getByRole("button", { name: "Close Chapter Summary" })
    .click();
  await expect(summaryDialog).toBeHidden();

  // 8. Navigate to Original Intake (/paths/$pathId/intake) and verify persisted Intake Brief, mobile sheet,
  // viewport lock, and Markdown vs plain-text rendering
  await pathTabs.getByRole("link", { name: "Original Intake" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Original Intake" }),
  ).toBeVisible();
  await expect(page.getByText("Read-only")).toBeVisible();

  const assertPersistedOriginalBrief = async (
    container: import("@playwright/test").Locator,
  ) => {
    await expect(container).toContainText(topic);
    await expect(container).toContainText("Started");
    const persistedBrief = container.getByRole("region", {
      name: "Intake Brief",
    });
    await expect(persistedBrief).toContainText("Intermediate");
    await expect(persistedBrief).toContainText("5–8h");
    await expect(persistedBrief).toContainText(
      isMobile ? "Balanced" : "Hands-on",
    );
    await expect(persistedBrief).toContainText(goalAndScopeText);
    await expect(persistedBrief).toContainText(baselineText);
    await expect(persistedBrief).toContainText("Raft leader election");
    await expect(persistedBrief).toContainText("Paxos proofs");
    await expect(persistedBrief).toContainText("free resources only");
    await expect(persistedBrief).toContainText("docs");
  };

  const intakeTranscript = page.locator(
    '[data-slot="original-intake-transcript"]',
  );
  await expect(intakeTranscript).toContainText(
    /tailored for Intermediate experience, 5–8h per week, and a Balanced focus/i,
  );
  await expect(intakeTranscript).toContainText(stage3Question);

  if (isMobile) {
    await page.getByRole("button", { name: "Intake details" }).click();
    const detailsDialog = page.getByRole("dialog", { name: "Intake details" });
    await expect(detailsDialog).toBeVisible();
    await assertPersistedOriginalBrief(detailsDialog);
    await detailsDialog
      .getByRole("button", { name: "Close intake details" })
      .click();
    await expect(detailsDialog).toBeHidden();
  } else {
    const intakeSummary = page.getByRole("complementary", {
      name: "Intake context summary",
    });
    await assertPersistedOriginalBrief(intakeSummary);

    const intakeLayout = page.locator('[data-slot="original-intake-layout"]');
    await expect(intakeLayout).toBeVisible();
    await expect(intakeTranscript).toBeVisible();
    const transcriptBox = await intakeTranscript.boundingBox();
    const summaryBox = await intakeSummary.boundingBox();
    expect(transcriptBox).not.toBeNull();
    expect(summaryBox).not.toBeNull();
    expect(summaryBox!.x).toBeGreaterThanOrEqual(
      transcriptBox!.x + transcriptBox!.width,
    );
  }

  // Verify Original Intake keeps zero outer vertical scrollbar when overflowing and renders Kora Markdown HTML
  // while keeping Learner text plain
  const originalOverflowRoute = new RegExp(`/api/v1/intakes/${createdIntake.id}$`);
  await page.route(originalOverflowRoute, async (route) => {
    if (route.request().method() !== "GET") {
      await route.continue();
      return;
    }
    const res = await route.fetch();
    const json = (await res.json()) as {
      messages?: Array<{
        id: string;
        role: string;
        content: string;
        orderIndex: number;
        createdAt: string;
      }>;
    };
    const baseMessages = json.messages ?? [];
    const extraMessages = Array.from({ length: 12 }, (_, idx) => ({
      id: `overflow-original-${idx}`,
      role: idx % 2 === 0 ? "assistant" : "user",
      content:
        idx === 0
          ? "Recap **leader terms** and `AppendEntries`:\n\n- Heartbeat cadence\n- Term monotonicity"
          : `Archived transcript message ${idx + 1} verifying internal transcript scrolling.`,
      orderIndex: baseMessages.length + idx,
      createdAt: "2026-12-01T10:15:00.000Z",
    }));
    json.messages = [...baseMessages, ...extraMessages];
    await route.fulfill({ response: res, json });
  });

  await page.reload();
  const originalMessageScroll = intakeTranscript.locator(
    '[data-slot="intake-message-scroll"]',
  );
  await expect
    .poll(() =>
      originalMessageScroll.evaluate(
        (el) => el.scrollHeight > el.clientHeight,
      ),
    )
    .toBe(true);

  const originalOuterScroll = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
  }));
  expect(originalOuterScroll.scrollHeight).toBeLessThanOrEqual(
    originalOuterScroll.innerHeight,
  );

  await expect(
    intakeTranscript.locator("strong", { hasText: "leader terms" }),
  ).toBeVisible();
  await expect(
    intakeTranscript.locator("code", { hasText: "AppendEntries" }),
  ).toBeVisible();
  await expect(
    intakeTranscript.locator("ul li", { hasText: "Heartbeat cadence" }),
  ).toBeVisible();
  const originalRawLearnerPara = intakeTranscript.locator("p", {
    hasText: rawLearnerTurn4,
  });
  await expect(originalRawLearnerPara).toBeVisible();
  expect(await originalRawLearnerPara.locator("strong, code").count()).toBe(0);
  await page.unroute(originalOverflowRoute);

  // 9. Navigate back to permanent Home (/) via desktop sidebar or mobile bottom tab bar and verify returning-Learner Home
  const homeNavLink = isMobile
    ? page
        .getByRole("navigation", { name: "Primary" })
        .getByRole("link", { name: "Home", exact: true })
    : page
        .getByRole("navigation", { name: "Paths" })
        .getByRole("link", { name: "Home", exact: true });
  await homeNavLink.click();

  await expect(page).toHaveURL(/\/$/);
  await expect(homeNavLink).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("heading", { level: 1, name: "Welcome back, Kora" }),
  ).toBeVisible();
  await expect(page.getByText(/1 Step completed this week/)).toBeVisible();

  // Continue studying focal band
  const continueSection = page.locator("section", {
    has: page.getByRole("heading", { level: 2, name: "Continue studying" }),
  });
  await expect(continueSection).toBeVisible();
  await expect(continueSection.getByText(topic)).toBeVisible();
  await expect(
    continueSection.getByRole("link", { name: step2Title }),
  ).toBeVisible();
  await expect(
    continueSection.getByRole("link", { name: "Continue Step" }),
  ).toBeVisible();
  await expect(
    continueSection.getByRole("link", { name: "Open Path" }),
  ).toBeVisible();

  // Your Paths list
  const yourPathsSection = page.locator("section", {
    has: page.getByRole("heading", { level: 2, name: "Your Paths" }),
  });
  await expect(yourPathsSection).toBeVisible();
  await expect(yourPathsSection.getByText(topic)).toBeVisible();
  await expect(yourPathsSection.getByText("1/5")).toBeVisible();
  await expect(yourPathsSection.getByText("50 XP")).toBeVisible();

  // Recent activity timeline (passed Quiz deduplicated with Completion, plus Earned Badge & Updated Note)
  const recentActivitySection = page.locator("section", {
    has: page.getByRole("heading", { level: 2, name: "Recent activity" }),
  });
  await expect(recentActivitySection).toBeVisible();
  await expect(recentActivitySection.getByText("Passed Quiz")).toHaveCount(1);
  await expect(recentActivitySection.getByText("Earned Badge")).toBeVisible();
  await expect(recentActivitySection.getByText("Updated Note")).toBeVisible();

  // Ledger (sticky right rail on wide desktop, inline Progress summary on mobile)
  const homeLedger = isMobile
    ? page.getByRole("region", { name: "Progress summary" })
    : page.getByRole("complementary", { name: "Ledger" });
  await expect(homeLedger).toBeVisible();
  await expect(homeLedger.getByText("Steps completed")).toBeVisible();
  await expect(homeLedger.getByText("1/5")).toBeVisible();
  await expect(
    homeLedger.getByRole("heading", { level: 2, name: "Closest Badge" }),
  ).toBeVisible();

  // Needs attention stays hidden when nothing is pending, then surfaces a live clarifying Draft
  await expect(
    page.getByRole("heading", { level: 2, name: "Needs attention" }),
  ).toHaveCount(0);

  await yourPathsSection.getByRole("link", { name: "+ New Path" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "New Path" }),
  ).toBeVisible();
  const draftTopic = "Watercolor Landscapes";
  await page.getByLabel("What do you want to learn?").fill(draftTopic);
  await page.getByRole("button", { name: "Start Intake" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: `Intake: ${draftTopic}` }),
  ).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Your reply" }),
  ).toBeEnabled({ timeout: 10_000 });

  await homeNavLink.click();
  await expect(page).toHaveURL(/\/$/);
  const attentionSection = page.locator("section", {
    has: page.getByRole("heading", { level: 2, name: "Needs attention" }),
  });
  await expect(attentionSection).toBeVisible();
  await expect(attentionSection.getByText(draftTopic)).toBeVisible();
  await expect(attentionSection.getByText("Continue Intake")).toBeVisible();

  expect(failedApiResponses).toEqual([]);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("Quick Switcher, Settings Timezone combobox, Appearance zero-FOUC dark reload, Path actions Archive Undo / Delete AlertDialog, and reduced-motion", async ({
  page,
}, testInfo) => {
  const isMobile = testInfo.project.name === "mobile";
  const freshEmail = `kora-e2e-ux-${testInfo.project.name}-${Date.now()}@example.com`;
  const pathTopic = "Rust Async";
  const consoleErrors: string[] = [];
  const failedApiResponses: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const locationUrl = msg.location().url ?? "";
      consoleErrors.push(`${msg.text()} (${locationUrl})`);
    }
  });
  page.on("response", (res) => {
    if (res.status() >= 400) {
      failedApiResponses.push(`${res.status()} ${res.url()}`);
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  // 1. Sign up -> zero-Path Home inline Intake composer -> quickly create a Path
  await page.goto("/signup");
  await page.getByLabel("Name").fill("UX Learner");
  await page.getByLabel("Email").fill(freshEmail);
  await page.getByLabel("Password", { exact: true }).fill(seededLearnerPassword);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Welcome, UX" }),
  ).toBeVisible();
  await expect(page.getByText("Or start from a topic")).toHaveCount(0);

  // Unset browser defaults to Dark on first paint with clipped app-canvas backdrop and Tier 1 DraftingFrame
  const initialDarkState = await page.evaluate(() => {
    const backdrop = document.querySelector('[data-slot="app-canvas-backdrop"]');
    const frame = document.querySelector('[data-slot="drafting-frame"]');
    return {
      theme: document.documentElement.dataset.theme ?? null,
      stored: window.localStorage.getItem("kora:appearance"),
      themeColor:
        document
          .querySelector('meta[name="theme-color"]')
          ?.getAttribute("content") ?? null,
      colorScheme:
        document
          .querySelector('meta[name="color-scheme"]')
          ?.getAttribute("content") ?? null,
      bg: getComputedStyle(document.body).backgroundColor,
      hasBackdrop: Boolean(
        backdrop && backdrop.getAttribute("aria-hidden") === "true",
      ),
      frameMarks: frame
        ? frame.querySelectorAll('[data-slot="registration-mark"]').length
        : 0,
      hasAccentRule: Boolean(
        frame?.querySelector('[data-slot="accent-rule-bar"]'),
      ),
      hasHorizontalOverflow:
        document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  expect(initialDarkState).toEqual({
    theme: "dark",
    stored: null,
    themeColor: "#0a0a0a",
    colorScheme: "dark",
    bg: "rgb(10, 10, 10)",
    hasBackdrop: true,
    frameMarks: 4,
    hasAccentRule: true,
    hasHorizontalOverflow: false,
  });

  // Create Intake directly from zero-Path Home's inline composer (no navigation to /new Stage 1 required)
  await page.getByLabel("What do you want to learn?").fill(pathTopic);
  await page.getByRole("button", { name: "Start Intake" }).click();
  await expect(page).toHaveURL(/\/new\?intakeId=/);
  await expect(
    page.getByRole("heading", { level: 1, name: `Intake: ${pathTopic}` }),
  ).toBeVisible();

  // Exercise explicit chat confirmation ("Looks good, go ahead") to trigger Draft Path generation
  const replyBox = page.getByRole("textbox", { name: "Your reply" });
  await expect(replyBox).toBeEnabled({ timeout: 10_000 });
  await replyBox.fill("Looks good, go ahead");
  await page.getByRole("button", { name: "Send" }).click();

  const intakeActions = page.getByRole("region", { name: "Intake actions" });
  const startPathButton = intakeActions.getByRole("button", {
    name: "Start Path",
  });
  await expect(startPathButton).toBeEnabled({ timeout: 15_000 });
  await startPathButton.click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Core Mental Models" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: `Foundations of ${pathTopic}` }),
  ).toBeVisible();

  // 2. Mobile bottom tab bar (Home first inside a Path) & Switch Path sheet (44px target) on mobile viewport
  if (isMobile) {
    const mobileTabBar = page.getByRole("navigation", { name: "Primary" });
    await expect(mobileTabBar.getByRole("link")).toHaveText([
      "Home",
      "Today",
      "Path",
      "Settings",
    ]);
    await expect(
      mobileTabBar.locator('[data-slot="mobile-tab-indicator"]'),
    ).toHaveCount(1);

    const switchPathTrigger = page.getByRole("button", { name: "Switch Path" });
    await expect(switchPathTrigger).toBeVisible();
    const triggerBox = await switchPathTrigger.boundingBox();
    expect(triggerBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await switchPathTrigger.click();
    const mobileSheet = page.locator('[data-slot="mobile-path-sheet"]');
    await expect(mobileSheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(mobileSheet).toBeHidden();
  }

  // 3. Global Quick Switcher (Cmd/Ctrl+K on desktop, search button on mobile) -> Home first in Destinations, then Settings
  if (isMobile) {
    await page.getByRole("button", { name: "Open Quick Switcher" }).click();
  } else {
    await page.keyboard.press("ControlOrMeta+k");
  }

  const quickSwitcherDialog = page.getByRole("dialog", {
    name: "Quick Switcher",
  });
  await expect(quickSwitcherDialog).toBeVisible();
  await expect(
    quickSwitcherDialog.locator('[data-slot="registration-mark"]'),
  ).toHaveCount(4);
  const switcherInput = quickSwitcherDialog.getByRole("combobox");
  await expect(switcherInput).toBeFocused();
  await quickSwitcherDialog
    .getByRole("option", { name: /^Home\b/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Welcome back, UX" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: "Continue studying" }),
  ).toBeVisible();

  if (isMobile) {
    await page.getByRole("button", { name: "Open Quick Switcher" }).click();
  } else {
    await page.keyboard.press("ControlOrMeta+k");
  }
  await expect(quickSwitcherDialog).toBeVisible();
  await switcherInput.fill("Settings");
  await quickSwitcherDialog
    .getByRole("option", { name: /Settings/ })
    .click();

  await expect(
    page.getByRole("heading", { level: 1, name: "Settings" }),
  ).toBeVisible();
  if (isMobile) {
    const mobileTabBar = page.getByRole("navigation", { name: "Primary" });
    await expect(mobileTabBar.getByRole("link")).toHaveText([
      "Home",
      "New Path",
      "Settings",
    ]);
  }
  await expect(page.getByText("Study Guides")).toBeVisible();
  await expect(page.getByText(/\d+\/30/).first()).toBeVisible();
  await expect(page.getByText("Tutor messages")).toBeVisible();
  await expect(page.getByText(/\d+\/100/)).toBeVisible();

  // Verify input-focus guard: Cmd/Ctrl+K while focused inside an input must NOT open Quick Switcher
  const timezoneInput = page.getByRole("combobox", { name: "Timezone" });
  await timezoneInput.click();
  if (!isMobile) {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(quickSwitcherDialog).toBeHidden();
  }

  // 4. Searchable Timezone combobox + Save + HUD confirmation + reload persistence
  await timezoneInput.fill("Tokyo");
  await page.getByRole("option", { name: "Asia/Tokyo" }).click();
  await expect(timezoneInput).toHaveValue("Asia/Tokyo");
  await page.getByRole("button", { name: "Save timezone" }).click();

  const hud = page.locator('[data-slot="hud"]');
  await expect(hud).toContainText("Timezone saved");

  await page.reload();
  await expect(
    page.getByRole("combobox", { name: "Timezone" }),
  ).toHaveValue("Asia/Tokyo");

  // 5. Default Dark + explicit 3-way Appearance switching (Light / System / Dark) + zero FOUC on reload
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();

  // Record theme attributes synchronously at DOMContentLoaded (before React hydration)
  await page.addInitScript(() => {
    const target = window as unknown as Record<string, unknown>;
    document.addEventListener("DOMContentLoaded", () => {
      target.__koraThemeAtDcl = document.documentElement.dataset.theme ?? null;
      target.__koraThemeColorAtDcl =
        document
          .querySelector('meta[name="theme-color"]')
          ?.getAttribute("content") ?? null;
      target.__koraBgAtDcl = getComputedStyle(document.body).backgroundColor;
    });
  });

  // Switch to Light -> verify live update & zero-FOUC Light reload
  await page.getByRole("radio", { name: "Light" }).check({ force: true });
  await expect
    .poll(() =>
      page.evaluate(() => ({
        theme: document.documentElement.dataset.theme ?? null,
        stored: window.localStorage.getItem("kora:appearance"),
        themeColor:
          document
            .querySelector('meta[name="theme-color"]')
            ?.getAttribute("content") ?? null,
        bg: getComputedStyle(document.body).backgroundColor,
      })),
    )
    .toEqual({
      theme: "light",
      stored: "light",
      themeColor: "#ffffff",
      bg: "rgb(255, 255, 255)",
    });

  await page.reload();
  const dclLightSnapshot = await page.evaluate(() => {
    const target = window as unknown as Record<string, unknown>;
    return {
      theme: target.__koraThemeAtDcl,
      themeColor: target.__koraThemeColorAtDcl,
      bgAtDcl: target.__koraBgAtDcl,
    };
  });
  expect(dclLightSnapshot).toEqual({
    theme: "light",
    themeColor: "#ffffff",
    bgAtDcl: "rgb(255, 255, 255)",
  });

  // Switch to System -> persists explicitly as "system" across reload without reverting to Dark default
  await page.getByRole("radio", { name: "System" }).check({ force: true });
  await expect
    .poll(() =>
      page.evaluate(() => ({
        theme: document.documentElement.dataset.theme ?? null,
        stored: window.localStorage.getItem("kora:appearance"),
        colorScheme:
          document
            .querySelector('meta[name="color-scheme"]')
            ?.getAttribute("content") ?? null,
      })),
    )
    .toEqual({
      theme: null,
      stored: "system",
      colorScheme: "light dark",
    });

  await page.reload();
  await expect(page.getByRole("radio", { name: "System" })).toBeChecked();
  expect(
    await page.evaluate(() => window.localStorage.getItem("kora:appearance")),
  ).toBe("system");

  // Switch to Dark via Settings -> verify zero dark-mode FOUC at DOMContentLoaded
  await page.getByRole("radio", { name: "Dark" }).check({ force: true });
  await expect
    .poll(() =>
      page.evaluate(() => ({
        theme: document.documentElement.dataset.theme ?? null,
        stored: window.localStorage.getItem("kora:appearance"),
        themeColor:
          document
            .querySelector('meta[name="theme-color"]')
            ?.getAttribute("content") ?? null,
        bg: getComputedStyle(document.body).backgroundColor,
      })),
    )
    .toEqual({
      theme: "dark",
      stored: "dark",
      themeColor: "#0a0a0a",
      bg: "rgb(10, 10, 10)",
    });

  await page.reload();
  const dclThemeSnapshot = await page.evaluate(() => {
    const target = window as unknown as Record<string, unknown>;
    return {
      theme: target.__koraThemeAtDcl,
      themeColor: target.__koraThemeColorAtDcl,
      bgAtDcl: target.__koraBgAtDcl,
    };
  });
  expect(dclThemeSnapshot).toEqual({
    theme: "dark",
    themeColor: "#0a0a0a",
    bgAtDcl: "rgb(10, 10, 10)",
  });

  // Switch Appearance via Quick Switcher back to Light, then navigate to Path
  if (isMobile) {
    await page.getByRole("button", { name: "Open Quick Switcher" }).click();
  } else {
    await page.keyboard.press("ControlOrMeta+k");
  }
  await expect(quickSwitcherDialog).toBeVisible();
  await quickSwitcherDialog.getByRole("combobox").fill("Appearance: Light");
  await quickSwitcherDialog
    .getByRole("option", { name: "Appearance: Light" })
    .click();
  await expect
    .poll(() =>
      page.evaluate(() => ({
        theme: document.documentElement.dataset.theme ?? null,
        bg: getComputedStyle(document.body).backgroundColor,
      })),
    )
    .toEqual({
      theme: "light",
      bg: "rgb(255, 255, 255)",
    });

  // Jump back to the Path via Quick Switcher
  if (isMobile) {
    await page.getByRole("button", { name: "Open Quick Switcher" }).click();
  } else {
    await page.keyboard.press("ControlOrMeta+k");
  }
  await expect(quickSwitcherDialog).toBeVisible();
  await quickSwitcherDialog.getByRole("combobox").fill(pathTopic);
  await quickSwitcherDialog
    .getByRole("option", { name: new RegExp(pathTopic) })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Core Mental Models" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: `Foundations of ${pathTopic}` }),
  ).toBeVisible();

  // 6. "..." Path actions menu: Archive executes immediately (zero-active-Path Home with archived Ledger) + 5s Undo HUD restores Path
  await page.getByRole("button", { name: "Path actions" }).click();
  await page.getByRole("menuitem", { name: "Archive Path" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Welcome back, UX" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "View archived Paths" }),
  ).toBeVisible();
  await expect(hud).toContainText("Path archived");
  await hud.getByRole("button", { name: "Undo" }).click();

  await expect(
    page.getByRole("heading", { level: 1, name: "Core Mental Models" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: `Foundations of ${pathTopic}` }),
  ).toBeVisible();

  // Delete Path opens Radix AlertDialog (Cancel first, then permanent delete)
  await page.getByRole("button", { name: "Path actions" }).click();
  await page.getByRole("menuitem", { name: "Delete Path" }).click();

  const alertDialog = page.getByRole("alertdialog", {
    name: `Delete “${pathTopic}” permanently?`,
  });
  await expect(alertDialog).toBeVisible();
  await expect(
    alertDialog.locator('[data-slot="registration-mark"]'),
  ).toHaveCount(0);
  await alertDialog.getByRole("button", { name: "Cancel" }).click();
  await expect(alertDialog).toBeHidden();

  await page.getByRole("button", { name: "Path actions" }).click();
  await page.getByRole("menuitem", { name: "Delete Path" }).click();
  await expect(alertDialog).toBeVisible();
  await alertDialog
    .getByRole("button", { name: "Delete permanently" })
    .click();

  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Welcome, UX" }),
  ).toBeVisible();

  // 7. prefers-reduced-motion: reduce disables CSS transitions without errors
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  const customizeLink = page.getByRole("link", {
    name: "Customize pace & level first",
  });
  await expect(customizeLink).toBeVisible();
  const reducedMotionCheck = await customizeLink.evaluate((el) => ({
    matches: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    transitionProperty: getComputedStyle(el).transitionProperty,
  }));
  expect(reducedMotionCheck).toEqual({
    matches: true,
    transitionProperty: "none",
  });

  expect(failedApiResponses).toEqual([]);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("the seeded founding Learner signs in, lands on permanent Home, and sees only their seeded AppSec Path", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { level: 1, name: "Sign in" }),
  ).toBeVisible();

  await page.getByLabel("Email").fill(seededLearnerEmail);
  await page.getByLabel("Password", { exact: true }).fill(seededLearnerPassword);
  await page.getByRole("button", { name: "Sign in" }).click();

  // Authenticated / stays on permanent Home instead of redirecting to /paths/$pathId
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Welcome back, Learner" }),
  ).toBeVisible();

  const continueSection = page.locator("section", {
    has: page.getByRole("heading", { level: 2, name: "Continue studying" }),
  });
  await expect(continueSection).toBeVisible();
  await expect(continueSection.getByText("Application Security")).toBeVisible();
  await expect(continueSection.getByText("Learn the attacks")).toBeVisible();
  await expect(
    continueSection.getByRole("link", {
      name: "Apprentice labs: SQL injection",
    }),
  ).toBeVisible();

  const yourPathsSection = page.locator("section", {
    has: page.getByRole("heading", { level: 2, name: "Your Paths" }),
  });
  await expect(yourPathsSection.getByText("Application Security")).toBeVisible();
  await expect(page.getByText(topic)).toHaveCount(0);

  await continueSection.getByRole("link", { name: "Open Path" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Learn the attacks" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: "Apprentice labs: SQL injection",
    }),
  ).toBeVisible();

  const pathTabs = page.getByRole("navigation", { name: "Path views" });
  await pathTabs.getByRole("link", { name: /^Path/ }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Application Security" }),
  ).toBeVisible();
  await expect(page.getByText(topic)).toHaveCount(0);
});

test("the Learner creates, refines, navigates, and completes a Branching Path (Stage 3 preview/diff, Skill-Tree, ?chapter= pivot, fork hand-off, and upstream-untick preservation)", async ({
  page,
}, testInfo) => {
  const isMobile = testInfo.project.name === "mobile";
  const branchEmail = `kora-e2e-branch-${testInfo.project.name}-${Date.now()}@example.com`;
  const branchTopic = "Application Security Engineering";
  const consoleErrors: string[] = [];
  const failedApiResponses: string[] = [];
  const pageErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const locationUrl = msg.location().url ?? "";
      consoleErrors.push(`${msg.text()} (${locationUrl})`);
    }
  });
  page.on("response", (res) => {
    if (res.status() >= 400) {
      failedApiResponses.push(`${res.status()} ${res.url()}`);
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  // 1. Sign up fresh Learner & start Intake directly from zero-Path Home for a topic that triggers FakeAiAdapter's 4-Chapter diamond DAG
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Branching Learner");
  await page.getByLabel("Email").fill(branchEmail);
  await page.getByLabel("Password", { exact: true }).fill(seededLearnerPassword);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Welcome, Branching" }),
  ).toBeVisible();

  await page.getByLabel("What do you want to learn?").fill(branchTopic);
  await page.getByRole("button", { name: "Start Intake" }).click();
  await expect(page).toHaveURL(/\/new\?intakeId=/);
  await expect(
    page.getByRole("heading", { level: 1, name: `Intake: ${branchTopic}` }),
  ).toBeVisible();

  const replyBox = page.getByRole("textbox", { name: "Your reply" });
  await expect(replyBox).toBeEnabled({ timeout: 10_000 });
  await replyBox.fill("Looks good, go ahead");
  await page.getByRole("button", { name: "Send" }).click();

  const intakeActions = page.getByRole("region", { name: "Intake actions" });
  await expect(intakeActions.getByRole("button", { name: "Start Path" })).toBeEnabled({
    timeout: 15_000,
  });

  // 2. Stage 3 branching Draft Path preview + Refine this Chapter + quick-revision prefill + diff banner
  const draftPreview = page.getByRole("region", { name: "Draft Path preview" });
  await expect(
    draftPreview.getByText("Starts with 1 root Chapter · Up to 2 parallel Branches"),
  ).toBeVisible();

  if (isMobile) {
    await expect(
      draftPreview.getByRole("heading", { level: 3, name: "Parallel Branches" }),
    ).toBeVisible();
    await draftPreview
      .locator("button[aria-expanded]")
      .filter({ hasText: /^Defensive Engineering/ })
      .click();
  } else {
    const draftTree = page.getByRole("region", { name: "Draft Path skill tree" });
    await expect(draftTree).toBeVisible();
    await draftTree.getByRole("button", { name: /Defensive Engineering/i }).click();
    await expect(
      page.getByRole("complementary", { name: "Draft Chapter inspector" }),
    ).toContainText("Defensive Engineering");
  }

  await draftPreview
    .getByRole("button", { name: "Refine this Chapter" })
    .and(page.locator(":visible"))
    .click();

  const refineDialog = page.getByRole("dialog", { name: "Refine Draft Path" });
  await expect(refineDialog).toBeVisible();
  const refineInput = refineDialog.getByRole("textbox", { name: "Your reply" });
  await expect(refineInput).toHaveValue('Regarding "Defensive Engineering": ');

  // Branching prefill chip populates "Add a parallel Branch covering " without sending
  await refineDialog.getByRole("button", { name: "Add a parallel Branch" }).click();
  await expect(refineInput).toHaveValue("Add a parallel Branch covering ");

  await refineInput.fill("Add a parallel Branch covering Cloud Threat Modeling");
  await refineDialog.getByRole("button", { name: "Send" }).click();

  await expect(
    refineDialog.getByRole("status").filter({ hasText: "Draft Path updated" }),
  ).toBeVisible({ timeout: 15_000 });
  await refineDialog.getByRole("button", { name: "View changes" }).click();
  await expect(refineDialog).toBeHidden();

  const updatedBanner = page.getByRole("region", { name: "Updated Draft Path" });
  await expect(updatedBanner).toBeVisible();
  await expect(updatedBanner).toContainText("Added: 1");
  await expect(
    draftPreview.getByText("Starts with 1 root Chapter · Up to 3 parallel Branches"),
  ).toBeVisible();

  await intakeActions.getByRole("button", { name: "Start Path" }).click();

  // 3. Complete root Quiz Step -> Choose next Branch in StepQuizSheet
  await expect(
    page.getByRole("heading", { level: 1, name: "Core Foundations" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Start Step 1" }).click();

  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(breadcrumb).toContainText("Core Foundations · Step 1 of 1");

  if (isMobile) {
    await page
      .getByRole("tablist", { name: "Step sections" })
      .getByRole("tab", { name: "Quiz" })
      .click();
  }
  await page.getByRole("button", { name: "Take Quiz", exact: true }).click();
  const quizDialog = page.getByRole("dialog", { name: "Step Quiz" });
  await expect(quizDialog).toBeVisible();

  for (let q = 0; q < deterministicQuestionAnswers.length; q += 1) {
    await expect(
      quizDialog.getByText(`Question ${q + 1} of 6`),
    ).toBeVisible();
    for (const answerLabel of deterministicQuestionAnswers[q]) {
      await quizDialog.locator("label", { hasText: answerLabel }).click();
    }
    if (q < deterministicQuestionAnswers.length - 1) {
      await quizDialog.getByRole("button", { name: "Next" }).click();
    } else {
      await quizDialog.getByRole("button", { name: "Submit answers" }).click();
    }
  }

  await expect(quizDialog.getByText("Passed", { exact: true })).toBeVisible();
  await quizDialog.getByRole("button", { name: "Choose next Branch" }).click();
  await expect(quizDialog).toBeHidden();
  await expect(page).toHaveURL(/\/paths\/[^/]+\/plan$/);

  // 4. Skill-Tree Path view (desktop tree + inspector vs mobile collapsed tier branch-list)
  if (isMobile) {
    await expect(
      page.getByRole("heading", { level: 2, name: "Foundation" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "Parallel Branches" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "Capstone" }),
    ).toBeVisible();
    const capstoneBtn = page
      .locator("button[aria-expanded]")
      .filter({ hasText: /^Capstone Synthesis/ });
    await capstoneBtn.click();
    await expect(capstoneBtn).toHaveAttribute("aria-expanded", "true");
    await expect(capstoneBtn).toContainText(
      "Locked, needs Defensive Engineering & Hands-On Verification",
    );

    // Completed 100% Chapter (Core Foundations) renders single merged completion/summary prompt row + opens reading modal
    const coreFoundationsBtn = page
      .locator("button[aria-expanded]")
      .filter({ hasText: /^Core Foundations/ });
    await coreFoundationsBtn.click();
    await expect(
      page
        .getByText(
          "Chapter complete. Distill its Steps and your Notes into a Chapter Summary.",
        )
        .and(page.locator(":visible")),
    ).toBeVisible();
    const mobileGenSummaryBtn = page
      .getByRole("button", { name: "Generate Chapter Summary" })
      .and(page.locator(":visible"));
    await expect(mobileGenSummaryBtn).toHaveCount(1);
    await mobileGenSummaryBtn.click();
    const mobileBranchSummaryDialog = page.getByRole("dialog", {
      name: "Chapter Summary",
    });
    await expect(mobileBranchSummaryDialog).toBeVisible();
    await expect(mobileBranchSummaryDialog).toHaveAttribute("data-variant", "reading");
    await expect(
      mobileBranchSummaryDialog.getByRole("button", { name: "Regenerate" }),
    ).toBeEnabled();
    await mobileBranchSummaryDialog
      .getByRole("button", { name: "Close Chapter Summary" })
      .click();
    await expect(mobileBranchSummaryDialog).toBeHidden();
    await expect(
      page
        .getByRole("button", { name: "Review Chapter Summary" })
        .and(page.locator(":visible")),
    ).toBeVisible();
  } else {
    const tree = page.getByRole("region", { name: "Path skill tree" });
    const inspector = page.getByRole("complementary", { name: "Chapter inspector" });
    await expect(tree).toBeVisible();
    await tree.getByRole("button", { name: /Capstone Synthesis/i }).click();
    await expect(inspector).toContainText("Locked (0/2 Prerequisites complete)");

    // Completed 100% Chapter (Core Foundations) renders single merged completion prompt row inside Chapter inspector
    await tree.getByRole("button", { name: /Core Foundations/i }).click();
    await expect(inspector).toContainText(
      "Chapter complete. Distill its Steps and your Notes into a Chapter Summary.",
    );
    await expect(
      inspector.getByRole("button", { name: "Generate Chapter Summary" }),
    ).toHaveCount(1);
    await expect(
      inspector.getByRole("link", {
        name: `Foundations of ${branchTopic}`,
        exact: true,
      }),
    ).toBeVisible();
    await inspector
      .getByRole("button", { name: "Generate Chapter Summary" })
      .click();
    const branchSummaryDialog = page.getByRole("dialog", {
      name: "Chapter Summary",
    });
    await expect(branchSummaryDialog).toBeVisible();
    await expect(branchSummaryDialog).toHaveAttribute("data-variant", "reading");
    await expect(
      branchSummaryDialog.getByRole("button", { name: "Regenerate" }),
    ).toBeEnabled();
    await branchSummaryDialog
      .getByRole("button", { name: "Close Chapter Summary" })
      .click();
    await expect(branchSummaryDialog).toBeHidden();
    await expect(
      inspector.getByRole("button", { name: "Review Chapter Summary" }),
    ).toBeVisible();

    await tree.getByRole("button", { name: /Defensive Engineering/i }).click();
    await expect(
      inspector.getByRole("heading", { level: 2, name: "Defensive Engineering" }),
    ).toBeVisible();
    await expect(inspector.getByText("Chapter Summary")).toBeVisible();
    await expect(
      inspector.getByRole("button", { name: "Generate", exact: true }),
    ).toBeVisible();
    await expect(
      inspector.getByRole("link", {
        name: `Architecture hardening for ${branchTopic}`,
        exact: true,
      }),
    ).toBeVisible();

    // Branching Path Plan >= 1120px: highlighted current Step inside inspector has zero horizontal overflow
    // and zero outer page scrollbar
    await expect(inspector.locator("li.bg-accent-wash")).toBeVisible();
    const wideGeometry = await inspector.evaluate((el) => ({
      inspectorScrollWidth: el.scrollWidth,
      inspectorClientWidth: el.clientWidth,
      docScrollHeight: document.documentElement.scrollHeight,
      windowInnerHeight: window.innerHeight,
    }));
    expect(wideGeometry.inspectorScrollWidth).toBeLessThanOrEqual(
      wideGeometry.inspectorClientWidth,
    );
    expect(wideGeometry.docScrollHeight).toBeLessThanOrEqual(
      wideGeometry.windowInnerHeight,
    );

    // Branching Path Plan 768px–1119px: stacked Chapter inspector spans 100% of content container width beneath graph
    const originalViewport = page.viewportSize()!;
    await page.setViewportSize({ width: 960, height: 800 });
    const graphPane = tree.locator("xpath=ancestor::div[contains(@class, 'scroll-fade-x')][1]");
    await expect(graphPane).toBeVisible();
    const compactGraphBox = await graphPane.boundingBox();
    const compactInspectorBox = await inspector.boundingBox();
    expect(compactGraphBox).not.toBeNull();
    expect(compactInspectorBox).not.toBeNull();
    expect(compactInspectorBox!.y).toBeGreaterThanOrEqual(
      compactGraphBox!.y + compactGraphBox!.height,
    );
    expect(
      Math.abs(compactInspectorBox!.width - compactGraphBox!.width),
    ).toBeLessThanOrEqual(2);
    await page.setViewportSize(originalViewport);
  }

  // 5. Home Also unlocked strip + ?chapter= focus pivot + reload persistence
  const pathTabs = page.getByRole("navigation", { name: "Path views" });
  await pathTabs.getByRole("link", { name: /^Today/ }).click();

  const siblingsSection = page.getByRole("region", { name: "Also unlocked" });
  await expect(siblingsSection).toBeVisible();
  await expect(siblingsSection).toContainText("Hands-On Verification");
  await expect(siblingsSection).toContainText("Cloud Threat Modeling");

  await siblingsSection.getByRole("button", { name: /Hands-On Verification/i }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Hands-On Verification" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/[?&]chapter=/);

  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: "Hands-On Verification" }),
  ).toBeVisible();

  // Complete Hands-On Verification (manual), Defensive Engineering (skip quiz), and unlocked Capstone (manual)
  await page.getByRole("button", { name: "Mark complete" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Hands-On Verification" }),
  ).not.toBeVisible();

  const currentHeading = await page.getByRole("heading", { level: 1 }).textContent();
  if (currentHeading?.trim() !== "Defensive Engineering") {
    await page
      .getByRole("region", { name: "Also unlocked" })
      .getByRole("button", { name: /Defensive Engineering/i })
      .click();
  }
  await expect(
    page.getByRole("heading", { level: 1, name: "Defensive Engineering" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Skip quiz & mark complete" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Defensive Engineering" }),
  ).not.toBeVisible();

  // Focus and complete Capstone Synthesis now that both merge prerequisites are done
  const afterMergeHeading = await page.getByRole("heading", { level: 1 }).textContent();
  if (afterMergeHeading?.trim() !== "Capstone Synthesis") {
    await page
      .getByRole("region", { name: "Also unlocked" })
      .getByRole("button", { name: /Capstone Synthesis/i })
      .click();
  }
  await expect(
    page.getByRole("heading", { level: 1, name: "Capstone Synthesis" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Mark complete" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Capstone Synthesis" }),
  ).not.toBeVisible();

  // 6. Upstream untick on Path view re-locks Capstone while preserving its Completion ("Saved")
  await pathTabs.getByRole("link", { name: /^Path/ }).click();
  if (isMobile) {
    await page
      .locator("button[aria-expanded]")
      .filter({ hasText: /^Hands-On Verification/ })
      .click();
    await page
      .getByRole("checkbox", { name: "Untick “Failure analysis and defense labs”" })
      .click();
    const capstoneMobileBtn = page
      .locator("button[aria-expanded]")
      .filter({ hasText: /^Capstone Synthesis/ });
    await capstoneMobileBtn.click();
    await expect(
      page.getByText(/1 prior Completion preserved/i).and(page.locator(":visible")),
    ).toBeVisible();
    await expect(page.getByText(/· Saved/).and(page.locator(":visible"))).toBeVisible();
    await page
      .locator("button[aria-expanded]")
      .filter({ hasText: /^Hands-On Verification/ })
      .click();
    await page
      .getByRole("checkbox", { name: "Tick off “Failure analysis and defense labs”" })
      .click();
    await expect(
      page.getByRole("checkbox", { name: "Untick “Failure analysis and defense labs”" }),
    ).toBeChecked();
  } else {
    const tree = page.getByRole("region", { name: "Path skill tree" });
    const inspector = page.getByRole("complementary", { name: "Chapter inspector" });
    await tree.getByRole("button", { name: /Hands-On Verification/i }).click();
    await inspector
      .getByRole("checkbox", { name: "Untick “Failure analysis and defense labs”" })
      .click();

    await tree.getByRole("button", { name: /Capstone Synthesis/i }).click();
    await expect(inspector).toContainText("Locked (1/2 Prerequisites complete)");
    await expect(inspector).toContainText(
      "1 prior Completion preserved until Prerequisites are restored.",
    );
    await expect(inspector).toContainText("Saved");

    await tree.getByRole("button", { name: /Hands-On Verification/i }).click();
    await inspector
      .getByRole("checkbox", { name: "Tick off “Failure analysis and defense labs”" })
      .click();
    await expect(
      inspector.getByRole("checkbox", { name: "Untick “Failure analysis and defense labs”" }),
    ).toBeChecked();
  }

  // Finish remaining parallel branch (Cloud Threat Modeling) -> Path complete recap
  await pathTabs.getByRole("link", { name: /^Today/ }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Cloud Threat Modeling" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Mark complete" }).click();

  await expect(
    page.getByRole("heading", { level: 1, name: "Path complete" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Review Chapter Summaries" }),
  ).toBeVisible();

  expect(failedApiResponses).toEqual([]);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
