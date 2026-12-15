import { test, expect } from "@playwright/test";
import { ADMIN, assertLocalBackend, signIn } from "./fixtures/journey-auth";

test("asset register import preserves 510 assets and resolves the last source tag after reload", async ({ page, browser }) => {
  assertLocalBackend();
  test.setTimeout(180_000);
  const prefix = "Synthetic fleet " + Date.now();
  const assets = Array.from({ length: 510 }, (_, index) => ({
    name: prefix + " unit " + String(index + 1).padStart(3, "0"),
    tag: prefix + "_[" + (index + 1) + "]",
  }));
  const csv = ["name,tag", ...assets.map(asset => asset.name + "," + asset.tag)].join("\n");
  const last = assets[assets.length - 1];

  await signIn(page, ADMIN);
  await page.goto("/assets");
  await page.getByRole("button", { name: "Import CSV" }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "synthetic-fleet.csv", mimeType: "text/csv", buffer: Buffer.from(csv),
  });
  await page.getByRole("button", { name: "Import Assets", exact: true }).click();
  await expect(page.getByText("510 assets imported", { exact: true })).toBeVisible({ timeout: 100_000 });

  await page.goto("/onboarding");
  await page.getByRole("searchbox", { name: "Find onboarding asset by name or tag" }).fill(last.tag);
  const onboardingAsset = page.getByTestId("onboarding-asset-list").getByRole("button", { name: new RegExp(last.name) });
  await expect(onboardingAsset).toContainText(last.tag);
  await onboardingAsset.click();
  await expect(page.getByText("Go-live gate — " + last.name, { exact: true })).toBeVisible();

  await page.goto("/assets");
  await page.getByPlaceholder("Search assets by name or tag...").fill(last.tag);
  await page.getByRole("heading", { name: last.name, exact: true }).click();
  await page.getByRole("link", { name: "Open onboarding checklist" }).click();
  await expect(page.getByRole("heading", { name: "Go-live gate — " + last.name })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Go-live gate — " + last.name })).toBeVisible();

  const freshBrowser = await browser.newContext();
  try {
    const returningUser = await freshBrowser.newPage();
    await returningUser.goto(page.url());
    await returningUser.getByRole("link", { name: /Customer workspace.*Sign in/i }).click();
    await signIn(returningUser, ADMIN, false);
    await expect(returningUser.getByRole("heading", { name: "Go-live gate — " + last.name })).toBeVisible();
  } finally {
    await freshBrowser.close();
  }

  await page.goto("/pilot/reliability");
  await page.getByRole("button", { name: "Data Room", exact: true }).click();
  await page.getByRole("searchbox", { name: "Find asset by name or tag" }).fill(last.tag);
  const selector = page.getByLabel("Canonical asset", { exact: true });
  const label = last.tag + " — " + last.name;
  await expect(selector.getByRole("option", { name: label, exact: true })).toHaveCount(1);
  await selector.selectOption({ label });
  const legacyTag = "Legacy " + last.tag;
  await page.getByLabel("Alias source system").fill("Synthetic maintenance history");
  await page.getByLabel("Source alias", { exact: true }).fill(legacyTag);
  await page.getByRole("button", { name: "Map alias" }).click();
  const resolved = page.locator('[data-testid^="alias-"]').filter({ hasText: legacyTag }).getByText("resolved", { exact: true });
  await expect(resolved).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Data Room", exact: true }).click();
  await expect(resolved).toBeVisible();
});

test("asset owner closes the final synthetic requirement and the signer survives reload", async ({ page }, testInfo) => {
  assertLocalBackend();
  const tag = "CI-SIGNOFF-" + testInfo.retry;
  const assetName = "Synthetic final signoff " + testInfo.retry;
  await signIn(page, ADMIN);
  async function openAsset() {
    await page.goto("/onboarding");
    await page.getByRole("searchbox", { name: "Find onboarding asset by name or tag" }).fill(tag);
    await page.getByTestId("onboarding-asset-list").getByRole("button", { name: new RegExp(assetName) }).click();
    await expect(page.getByRole("heading", { name: "Go-live gate — " + assetName })).toBeVisible();
  }
  await openAsset();
  const gate = page.getByTestId("golive-gate");
  await expect(gate.getByText("Asset owner assigned", { exact: true })).toBeVisible();
  await expect(gate.getByRole("button", { name: "Approve go-live" })).toBeDisabled();
  const owner = page.getByTestId("gap-s19_asset_owner");
  await owner.getByRole("textbox").fill("Synthetic commissioning owner");
  await owner.getByRole("button", { name: "Save", exact: true }).click();
  await expect(gate.getByText(/ready for SME approval/)).toBeVisible();
  await gate.getByRole("button", { name: "Approve go-live" }).click();
  await expect(gate.getByText(/Asset go-live approved by Avery Cole/)).toBeVisible();
  await openAsset();
  await expect(gate.getByText(/Asset go-live approved by Avery Cole/)).toBeVisible();
  await expect(gate.getByRole("button", { name: "Approve go-live" })).toHaveCount(0);
});

test("new evaluation customer creates a workspace and imports its first asset from the onboarding link", async ({ page }) => {
  assertLocalBackend();
  const id = crypto.randomUUID();
  const name = "Synthetic packaging conveyor " + id;
  const tag = "CONV-" + id;
  await page.goto("/onboarding");
  await page.getByRole("link", { name: /Customer workspace.*Sign in/i }).click();
  await page.getByRole("link", { name: "Create a workspace", exact: true }).click();
  await expect(page).toHaveURL(/returnTo=%2Fonboarding/);
  await page.getByLabel("Full Name", { exact: true }).fill("Synthetic commissioning lead");
  await page.getByLabel("Company", { exact: true }).fill("Synthetic packaging " + id);
  await page.getByLabel("Role", { exact: true }).selectOption("reliability");
  await page.getByLabel("Industry", { exact: true }).selectOption({ index: 1 });
  await page.getByLabel("Work Email", { exact: true }).fill("first-asset-" + id + "@example.test");
  await page.getByLabel("Password", { exact: true }).fill("Ci-only!" + id);
  await page.getByRole("button", { name: "Continue Reliability Engineer", exact: true }).click();
  await expect(page.getByText(/No assets in onboarding yet/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Open asset register" }).click();
  await page.getByRole("button", { name: "Import CSV" }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "first-asset.csv", mimeType: "text/csv", buffer: Buffer.from("name,tag\n" + name + "," + tag),
  });
  await page.getByRole("button", { name: "Import Assets", exact: true }).click();
  await expect(page.getByText("1 asset imported", { exact: true })).toBeVisible();
  await page.goto("/assets");
  await page.getByRole("heading", { name, exact: true }).click();
  await page.getByRole("link", { name: "Open onboarding checklist" }).click();
  await expect(page.getByRole("heading", { name: "Go-live gate — " + name })).toBeVisible();
  await expect(page.getByTestId("approve-golive")).toBeDisabled();
  const checklistUrl = page.url();
  await page.getByRole("link", { name: "View plant historian connection" }).click();
  await expect(page.getByRole("heading", { name: "Plant historian (read-only)", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Return to this asset’s onboarding checklist" }).click();
  await expect(page).toHaveURL(checklistUrl);
  await expect(page.getByRole("heading", { name: "Go-live gate — " + name })).toBeVisible();
});
