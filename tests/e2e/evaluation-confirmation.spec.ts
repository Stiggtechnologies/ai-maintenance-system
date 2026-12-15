import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readSignupConfirmationLink } from "./fixtures/reviewer-inbox";

test.use({ trace: "off", screenshot: "off", video: "off" });

test("a new evaluator confirms by email in a second tab and recovers the original case", async ({ page, context }) => {
  test.setTimeout(120_000);
  const question = "Synthetic evaluation: should the next compressor inspection move earlier?";
  const note = "Synthetic inspection note: intermittent noise reported on startup.";
  const email = "evaluation-" + randomUUID() + "@example.invalid";
  const password = randomUUID() + "aA1!";

  await page.goto("/get-started");
  await page.getByTestId("inverted-ask").fill(question);
  await page.getByRole("button", { name: /Coordinate field work/ }).click();
  await page.getByTestId("inverted-continue").click();
  await page.getByTestId("inverted-save-continue").click();
  await page.getByRole("button", { name: "Inspection", exact: true }).click();
  await page.getByTestId("spine-evidence-body").fill(note);
  await page.getByTestId("spine-add-evidence").click();
  await page.getByRole("link", { name: "create an evaluation workspace" }).click();
  await page.getByLabel("Full Name").fill("Test Evaluator");
  await page.getByLabel("Company", { exact: true }).fill("Synthetic Evaluation");
  await page.getByLabel("Role", { exact: true }).selectOption("reliability");
  await page.getByLabel("Industry", { exact: true }).selectOption({ index: 1 });
  await page.getByLabel("Work Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Continue Reliability Engineer" }).click();
  await expect(page.getByRole("heading", { name: "Verify your work email" })).toBeVisible();

  let link: string | null = null;
  await expect.poll(async () => {
    link = await readSignupConfirmationLink(email);
    return Boolean(link);
  }).toBe(true);
  const confirmation = await context.newPage();
  const exchanged = confirmation.waitForResponse(r =>
    new URL(r.url()).pathname === "/auth/v1/token" && r.request().method() === "POST");
  await confirmation.goto(link!);
  expect((await exchanged).ok()).toBe(true);
  await page.bringToFront();
  await page.getByRole("button", { name: "Continue to sign in" }).click();
  const workEmail = page.getByRole("textbox", { name: /work email/i });
  const evidence = page.getByTestId("spine-proof-body");
  await expect(workEmail.or(evidence).first()).toBeVisible({ timeout: 30_000 });
  if (await workEmail.isVisible()) {
    await workEmail.fill(email);
    await page.locator('input[type="password"]').fill(password);
    await page.getByRole("button", { name: "Access SyncAI" }).click();
  }
  await expect(evidence).toContainText(note, { timeout: 30_000 });
  await expect(page.getByText(question, { exact: true }).first()).toBeVisible();
  const id = new URL(page.url()).searchParams.get("case");
  expect(id).toMatch(/^[0-9a-f-]{36}$/i);
  await page.reload();
  await expect(page.getByTestId("spine-proof-body")).toContainText(note);
  expect(new URL(page.url()).searchParams.get("case")).toBe(id);
});
