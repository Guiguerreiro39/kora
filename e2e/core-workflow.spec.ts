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

const deterministicCorrectAnswers = [
  "Understanding core mechanics and verifying assumptions systematically",
  "Testing edge cases and boundary conditions deliberately",
  "Documenting trade-offs and failure modes in your Notes",
  "Reproduce the failure minimally and inspect the violated invariant",
  "Key failure modes are handled explicitly and predictably",
  "Behavior is verified against the objectives in the Study Brief",
  "It establishes a foundational concept reused by later Steps in the Chapter",
];

test("the Learner signs up, completes an Intake, saves a Note, passes Step 1 Quiz, reloads, and generates a Chapter Summary", async ({
  page,
}, testInfo) => {
  const freshEmail = `kora-e2e-${testInfo.project.name}-${Date.now()}@example.com`;

  // 1. Unauthenticated root redirects to Sign in -> navigate to Create account
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Sign in" }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Create account" }),
  ).toBeVisible();

  await page.getByLabel("Name").fill("Kora Learner");
  await page.getByLabel("Email").fill(freshEmail);
  await page.getByLabel("Password").fill(seededLearnerPassword);
  await page.getByRole("button", { name: "Create account" }).click();

  // Clean empty state for a new Learner
  await expect(
    page.getByRole("heading", { level: 1, name: "Start your first Path" }),
  ).toBeVisible();

  // 2. Start an Intake, stream a reply, generate Draft Path, and click Start Path
  await page.getByRole("link", { name: "+ New Path" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "New Path" }),
  ).toBeVisible();

  await page.getByLabel("What do you want to learn?").fill(topic);
  await page.getByRole("button", { name: "Start Intake" }).click();

  await expect(
    page.getByRole("heading", { level: 1, name: `Intake: ${topic}` }),
  ).toBeVisible();

  await page
    .getByLabel("Your reply")
    .fill("I want practical mental models for Raft and Paxos.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(
    page.getByText(/What concrete goal or outcome do you want to reach/i),
  ).toBeVisible();

  await page.getByRole("button", { name: "Generate now" }).click();

  const draftPreview = page.getByRole("region", { name: "Draft Path preview" });
  await expect(
    draftPreview.getByRole("heading", { level: 2, name: topic }),
  ).toBeVisible();
  await expect(
    draftPreview.getByText(/Verified 5 of 5 external Resource links/i),
  ).toBeVisible();
  await expect(
    draftPreview.getByText(`Foundations of ${topic}`),
  ).toBeVisible();

  await page.getByRole("button", { name: "Start Path" }).click();

  // 3. Open Step 1 from Today empty home, read Study Brief, and auto-save a Note
  const step1Title = `Foundations of ${topic}`;
  const step2Title = "Core patterns & trade-offs";

  await expect(
    page.getByRole("heading", {
      level: 1,
      name: `Start with Step 1: ${step1Title}`,
    }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Open Step 1" }).click();

  await expect(
    page.getByRole("heading", { level: 1, name: step1Title }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: "Study Brief" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      `Build a clear mental model of how ${topic} works from first principles.`,
    ),
  ).toBeVisible();

  const noteInput = page.getByRole("textbox", { name: "Note" });
  await noteInput.fill(noteMarker);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  // 4. Load and pass Step 1's Quiz, verifying unlock + First Step Badge + XP/Streak
  await page.getByRole("button", { name: "Take Quiz" }).click();
  await expect(
    page.getByRole("button", { name: "Submit answers" }),
  ).toBeVisible();

  for (const answerLabel of deterministicCorrectAnswers) {
    await page.getByLabel(answerLabel).check();
  }

  await page.getByRole("button", { name: "Submit answers" }).click();

  await expect(page.getByText("Passed", { exact: true })).toBeVisible();
  await expect(page.getByText("100%", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Step complete. The next Step is unlocked."),
  ).toBeVisible();
  await expect(page.getByText("Badge earned: First Step")).toBeVisible();
  await expect(page.getByText("Completed via Quiz")).toBeVisible();

  // 5. Reload browser to prove persistence of Note, Completion, XP, Streak, Badge, and unlocked Step 2
  await page.reload();

  await expect(page.getByText("Completed via Quiz")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Note" })).toHaveValue(noteMarker);

  // Navigate to Path view and confirm Step 1 completed + Step 2 unlocked + 1/4 progress
  await page.getByRole("link", { name: "Back to Path" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: topic }),
  ).toBeVisible();

  const pathProgress = page.getByRole("progressbar", { name: "Path progress" });
  await expect(pathProgress).toHaveAttribute("aria-valuetext", "1/4 Steps");
  await expect(
    page.getByRole("img", { name: `“${step1Title}” completed via Quiz` }),
  ).toBeVisible();
  await expect(page.getByText("Next Step, Quiz, 1 Resource")).toBeVisible();
  await expect(
    page.getByRole("link", { name: step2Title, exact: true }),
  ).toBeVisible();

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
  await expect(
    page.getByText(`1 of 4 earned in ${topic}.`),
  ).toBeVisible();
  await expect(page.getByText("First Step", { exact: true })).toBeVisible();

  // 6. Return to Path view and generate Chapter 1 Summary grounded in the saved Note
  await pathTabs.getByRole("link", { name: /^Path/ }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: topic }),
  ).toBeVisible();

  const firstSummaryToggle = page
    .getByRole("button", { name: /^Chapter Summary/ })
    .first();
  await firstSummaryToggle.click();
  await page.getByRole("button", { name: "Generate Chapter Summary" }).click();

  await expect(page.getByText("From Your Notes")).toBeVisible();
  await expect(page.getByText(noteMarker)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Regenerate" }),
  ).toBeEnabled();

  // Reload to prove Chapter Summary cached persistence
  await page.reload();
  await page
    .getByRole("button", { name: /^Chapter Summary/ })
    .first()
    .click();
  await expect(page.getByText(noteMarker)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Regenerate" }),
  ).toBeVisible();
});

test("the seeded founding Learner signs in and sees only their seeded AppSec Path", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { level: 1, name: "Sign in" }),
  ).toBeVisible();

  await page.getByLabel("Email").fill(seededLearnerEmail);
  await page.getByLabel("Password").fill(seededLearnerPassword);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Start with Step 1: Apprentice labs: SQL injection",
    }),
  ).toBeVisible();

  const pathTabs = page.getByRole("navigation", { name: "Path views" });
  await pathTabs.getByRole("link", { name: /^Path/ }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Application Security" }),
  ).toBeVisible();
  await expect(page.getByText(topic)).toHaveCount(0);
});
