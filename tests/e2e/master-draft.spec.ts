import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

// Disposable loopback Supabase and existing synthetic users only.
const source = {
  name: "accounts.csv",
  mimeType: "text/csv",
  buffer: Buffer.from(
    "site,id,name,parent\nHQ,0001,Site overhead,\nWEST,0001,West overhead,",
  ),
};
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
async function open(p: Page, author: boolean) {
  await p.goto("/signin");
  expect(new URL(p.url()).origin).toBe("http://localhost:5173");
  await p
    .getByRole("textbox", { name: /work email/i })
    .fill(author ? "admin@syncai.ca" : "demo@syncai.ca");
  await p
    .locator('input[type="password"]')
    .fill(author ? "Admin123!@#" : "Demo123!@#");
  await p.getByRole("button", { name: /access syncai/i }).click();
  await expect(p).not.toHaveURL(/\/signin/, { timeout: 30000 });
  const response = p.waitForResponse(
    (r) =>
      r.url().endsWith("/rpc/get_data_steward_workspace") &&
      r.request().method() === "POST",
  );
  await p.goto("/integrations");
  const workspace = await (await response).json();
  const reviewer = workspace.reviewers.find(
    (r: { email: string }) => r.email === "demo@syncai.ca",
  );
  expect(reviewer?.id).toBeTruthy();
  await p.locator("summary").filter({ hasText: "Master data review" }).click();
  await p.getByLabel("Installation code").fill("TEST-01");
  await p.getByLabel("Choose baseline CSVs").setInputFiles(source);
  await p.getByText("Use mapped files", { exact: true }).click();
  await expect(
    p.getByText("HQ / accounts / 0001", { exact: true }),
  ).toBeVisible();
  return reviewer.id as string;
}
async function recheck(p: Page, id: string) {
  await p
    .getByLabel("Check current CSVs against baseline")
    .setInputFiles(source);
  await p
    .getByRole("combobox", { name: "Data Steward assessment" })
    .selectOption(id);
}
test("authenticated author and independent reviewer check exact master draft across two sessions", async ({
  page: a,
  browser,
  baseURL,
}) => {
  test.setTimeout(150000);
  const b = await browser.newPage({ baseURL });
  try {
    const reviewer = await open(a, true);
    const key = "draft_" + randomUUID().replaceAll("-", "").slice(0, 12);
    const keyInput = a.getByPlaceholder("domain key", { exact: true });
    await expect(keyInput).toBeAttached();
    if (!(await keyInput.isVisible())) {
      await a
        .locator("summary")
        .filter({ hasText: "Data-domain ownership" })
        .click();
    }
    await expect(keyInput).toBeEditable();
    await keyInput.fill(key);
    await a.getByPlaceholder("domain label").fill(key);
    await a
      .getByPlaceholder("domain scope and definition")
      .fill("Synthetic scoped account review for two sites");
    await button(a, "Record governed domain").click();
    await expect(
      a.getByText(/Named-human domain accountability recorded/),
    ).toBeVisible();
    const domain = a.getByRole("combobox", {
      name: /Accountable data domain/i,
    });
    const option = domain.locator("option").filter({ hasText: key });
    await expect(option).toHaveCount(1);
    await domain.selectOption((await option.getAttribute("value"))!);
    const run = a.waitForResponse(
      (r) =>
        r.url().endsWith("/rpc/run_data_steward_agent") &&
        r.request().method() === "POST",
    );
    await button(a, "Run retained assessment").click();
    const receipt = await (await run).json();
    expect(receipt.mayChangeMasterData).toBe(false);
    expect(receipt.assessmentId).toBeTruthy();
    const id = receipt.assessmentId;
    await a
      .getByRole("row")
      .filter({ hasText: "HQ / accounts / 0001" })
      .getByRole("button", { name: "Review", exact: true })
      .click();
    await a.getByLabel("Proposed value").fill("Plant overhead");
    await a
      .getByLabel("Evidence reference")
      .fill("Synthetic chart revision 02");
    await button(a, "Stage correction").click();
    await recheck(a, id);
    await a
      .getByRole("combobox", { name: /Independent reviewer/ })
      .selectOption(reviewer);
    await a
      .getByLabel(/Review note \(20/)
      .fill("Compare both locations against synthetic revision 02.");
    await button(a, "Assign seven-day review").click();
    await expect(a.getByText(/Draft pending/)).toBeVisible();
    await expect(button(a, "Accept draft")).toHaveCount(0);
    const [download] = await Promise.all([
      a.waitForEvent("download"),
      button(a, "Download draft and findings").click(),
    ]);
    const path = await download.path();
    const altered = JSON.parse(await readFile(path, "utf8"));
    altered.changes[0].value = "Unexpected replacement";
    expect(await open(b, false)).toEqual(reviewer);
    const restore = b.getByLabel("Restore corrections");
    await restore.setInputFiles({
      name: "modified.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(altered)),
    });
    const staged = b.getByRole("table", { name: "Staged field changes" });
    await expect(staged.getByText("Unexpected replacement")).toBeVisible();
    await recheck(b, id);
    const check = "Check assignment and fingerprint";
    await button(b, check).click();
    await expect(b.getByText("draft mismatch", { exact: true })).toBeVisible();
    await expect(button(b, "Accept draft")).toHaveCount(0);
    await restore.setInputFiles(path);
    await expect(staged.getByText("Plant overhead")).toBeVisible();
    await expect(staged.getByText("Site overhead")).toBeVisible();
    await recheck(b, id);
    await button(b, check).click();
    const note = "Synthetic scope and chart independently checked.";
    await b.getByLabel(/Review note \(20/).fill(note);
    await button(b, "Accept draft").click();
    await expect(b.getByText(/Draft accepted/)).toBeVisible();
    await button(a, check).click();
    await expect(a.getByText(/Draft accepted/)).toBeVisible();
    await expect(a.getByText(note, { exact: true })).toBeVisible();
  } finally {
    await b.close();
  }
});
