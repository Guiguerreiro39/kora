import { expect, test } from "@playwright/test";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const learnerEmail = requireEnv("E2E_LEARNER_EMAIL");
const learnerPassword = requireEnv("E2E_LEARNER_PASSWORD");

const stepTitle = "Apprentice labs: SQL injection";

test("the Learner signs in, ticks Step 1, reloads, and unticks it", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Sign in" }),
  ).toBeVisible();

  await page.getByLabel("Email").fill(learnerEmail);
  await page.getByLabel("Password").fill(learnerPassword);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(
    page.getByRole("heading", {
      level: 1,
      name: `Start with Step 1: ${stepTitle}`,
    }),
  ).toBeVisible();

  await page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("link", { name: /^Roadmap/ })
    .click();

  await expect(
    page.getByRole("heading", { level: 1, name: "Roadmap" }),
  ).toBeVisible();
  const roadmapProgress = page.getByRole("progressbar", {
    name: "Roadmap progress",
  });
  await expect(roadmapProgress).toHaveAttribute("aria-valuetext", "0/48 Steps");

  const tickStep = page.getByRole("checkbox", {
    name: `Tick off “${stepTitle}”`,
  });
  const untickStep = page.getByRole("checkbox", {
    name: `Untick “${stepTitle}”`,
  });
  const completionHud = page.getByRole("status");

  await tickStep.click();

  await expect(completionHud).toContainText("Step 1 done");
  await expect(completionHud).toContainText("+50 XP");
  await expect(untickStep).toBeChecked();
  await expect(roadmapProgress).toHaveAttribute("aria-valuetext", "1/48 Steps");

  await page.reload();

  await expect(roadmapProgress).toHaveAttribute("aria-valuetext", "1/48 Steps");
  await expect(untickStep).toBeChecked();

  await untickStep.click();

  await expect(tickStep).not.toBeChecked();
  await expect(roadmapProgress).toHaveAttribute("aria-valuetext", "0/48 Steps");
  await expect(completionHud).toContainText("Step 1 unticked");
});
