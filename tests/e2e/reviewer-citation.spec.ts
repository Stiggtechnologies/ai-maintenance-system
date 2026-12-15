import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { assertLocalBackend, signIn } from "./fixtures/journey-auth";

test.use({ trace: "off", screenshot: "off", video: "off" });

test("a second reviewer traces a finding to the exact work order in the uploaded CSV", async ({ page }) => {
  test.setTimeout(150_000);
  assertLocalBackend();
  const reviewer = randomUUID();
  const password = randomUUID() + "aA1!";
  execFileSync("python3", ["scripts/ci-ria-file-transfer.py"], {
    env: { ...process.env, RIA_TEST_REVIEWER: reviewer, RIA_TEST_PASSWORD: password },
    stdio: "inherit",
    timeout: 100_000,
  });

  await signIn(page, { email: "ria-" + reviewer + "@example.invalid", password });
  await page.goto("/pilot/reliability");
  await page.getByRole("button", { name: "Evidence Explorer" }).click();
  await expect(page.getByRole("heading", { name: "Review the pump vibration report" })).toBeVisible();
  await page.getByRole("button", { name: /inspection\.csv.*WO-001/ }).click();
  const citation = page.getByRole("region", { name: "Cited evidence" });
  await expect(citation.getByLabel("Work order ID")).toHaveValue("WO-001");
  await citation.getByRole("button", { name: "Find exact ID in cited file" }).click();
  await expect(citation.getByText("Vibration, côté moteur", { exact: true })).toBeVisible();
  await expect(citation.getByText("P-101", { exact: true })).toBeVisible();
  await expect(citation.getByText("P-102", { exact: true })).toHaveCount(0);
});
