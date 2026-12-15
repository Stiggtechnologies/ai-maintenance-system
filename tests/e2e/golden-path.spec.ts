import { test, expect, type Page } from "@playwright/test";

/**
 * Golden path — the SyncAI buyer-value loop, end to end, against a freshly
 * seeded local Supabase (supabase db reset):
 *
 *   Login → Mission Control (live data) → Evidence → Scenario comparison
 *   → Approve → Work Action Board (approval-gated WO) → Decision Governance
 *   → Value Realization (pending verification → operator verify)
 *   → Learning Loop (verified-value event)
 *
 * State note: these tests are sequential (workers: 1) and mutate demo state.
 * Re-running requires `supabase db reset` first.
 */

const DEMO_EMAIL = "demo@syncai.ca";
const DEMO_PASSWORD = "Demo123!@#";
const MANAGER_EMAIL = "manager@syncai.ca";
const MANAGER_PASSWORD = "Manager123!@#";

const C22_REC_TITLE = "Reschedule PM on Conveyor C-22";
const C22_REC_ACTION = "Advance PM from Day 14 to Day 3 — bearing replacement";
const C22_VALUE_LABEL = "Risk mitigated — Reschedule PM on Conveyor C-22";

test("public sample transcript, Markdown and open drawer remain readable in the dark customer theme", async ({ page }) => {
  await page.goto('/workspace?industry=mining');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await page.getByRole('button', { name: 'Conversations', exact: true }).click();
  {
    await expect(page.locator('.public-journey.bolt-public')).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByRole('button', { name: /Use .* mode/ })).toHaveCount(0);
    const ratios = await page.locator('.dw-message-markdown p, .dw-rec-block h3, .dw-rec-block li, .dw-rec-block p').evaluateAll(elements => {
      const rgb = (value: string) => (value.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const lum = (value: string) => rgb(value).map(channel => channel / 255).map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4).reduce((sum, channel, i) => sum + channel * [.2126, .7152, .0722][i], 0);
      return elements.map(element => {
        let parent: Element | null = element;
        while (parent && getComputedStyle(parent).backgroundColor === 'rgba(0, 0, 0, 0)') parent = parent.parentElement;
        const foreground = lum(getComputedStyle(element).color);
        const background = lum(parent ? getComputedStyle(parent).backgroundColor : 'rgb(255, 255, 255)');
        return (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05);
      });
    });
    expect(ratios.length).toBeGreaterThan(3);
    for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(4.5);
    const surfaceColors = await page.evaluate(() => ['.bolt-capability-switcher', '.bolt-layout.is-rail-open .dw-rail'].map(selector => getComputedStyle(document.querySelector(selector)!).backgroundColor));
    expect(surfaceColors[0]).toBe(surfaceColors[1]);
  }
});

test("evaluation client navigation selects signup and retains safe handoff context", async ({ page }) => {
  await page.goto('/workspace?industry=mining&utm_source=partner&source=signup-regression');
  await page.getByRole('link', { name: 'Start your first decision', exact: true }).click();
  await page.getByTestId('inverted-ask').fill('Synthetic acceptance: inspect conveyor evidence before approving work');
  await page.getByRole('button', { name: /Coordinate field work/ }).click();
  await page.getByTestId('inverted-continue').click();
  await page.getByTestId('inverted-save-continue').click();
  const draftId = new URL(page.url()).searchParams.get('case');
  const beforeNavigation = await page.evaluate(() => performance.timeOrigin);
  await page.getByRole('link', { name: 'create an evaluation workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Create a private evaluation workspace' })).toBeVisible();
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(beforeNavigation);
  const returnTo = new URL(page.url()).searchParams.get('returnTo');
  expect(returnTo).toContain('/get-started');
  expect(returnTo).toContain(`case=${draftId}`);
  expect(returnTo).not.toContain(`/workspace/cases/${draftId}`);
  for (const name of ['Assistant', 'First decision']) {
    const target = new URL(await page.getByRole('link', { name, exact: true }).getAttribute('href') ?? '', page.url());
    expect(target.searchParams.get('industry')).toBe('mining');
    expect(target.searchParams.get('utm_source')).toBe('partner');
    expect(target.searchParams.has('returnTo')).toBe(false);
  }
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page).toHaveURL(/\/signin\?returnTo=/);
  expect(new URL(page.url()).searchParams.get('returnTo')).toBe(returnTo);
  await page.reload();
  await expect(page.getByRole('textbox', { name: /work email/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Create a private evaluation workspace' })).not.toBeVisible();
});

test("public get-started keeps an unsaved draft off the done checklist", async ({ page }) => {
  await page.goto("/get-started?industry=mining");
  const checklist = page.getByTestId("self-serve-progress");
  await expect(checklist.getByTestId("self-serve-empty-signup")).toContainText(/No evaluation workspace yet/i);
  await expect(checklist.getByTestId("self-serve-empty-question")).toContainText(/No question yet/i);
  await expect(checklist.getByTestId("self-serve-empty-decision_case")).toContainText(/No Decision Case is open yet/i);
  await expect(checklist.getByTestId("self-serve-empty-first_value")).toContainText(/No first value yet/i);
  await expect(page.getByRole("link", { name: "Discuss purchasing" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Talk to us" })).toHaveCount(0);
  await expect(page.getByTestId("self-serve-nav-step")).toHaveText("Ask your question");
  await expect(page.getByRole("link", { name: "Create a workspace" })).toBeVisible();
  const example = page.getByTestId("inverted-example-text-example-seal");
  await expect(example).toHaveText("What should we check first if a critical pump is losing seal water and production is at risk?");
  await expect(page.getByTestId("inverted-example-example-seal")).not.toContainText("…");
  await expect(page.getByTestId("inverted-intent-connect")).toContainText(/Optional after first value/i);
  await expect(page.getByTestId("first-decision-help")).toContainText(/first Decision Case/i);
  await expect(page.getByRole("button", { name: "Talk me through it" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Mute" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Unmute" })).toHaveCount(0);
  await expect(page.getByTestId("self-serve-narration-off")).toHaveCount(0);
  await expect(page.getByTestId("self-serve-narration")).toHaveAttribute(
    "data-voice-allowed",
    "false",
  );
  await page.getByRole("button", { name: "Open help" }).click();
  await expect(page.getByRole("button", { name: "Reach your first Decision Case" })).toBeVisible();
  await page.getByRole("button", { name: "Close help" }).click();
  await page.getByTestId("inverted-ask").fill("Synthetic acceptance: which inspection should we review before the next shift");
  await page.getByTestId("inverted-continue").click();
  await page.getByTestId("inverted-save-continue").click();
  await expect(page.getByTestId("self-serve-step-decision_case")).toHaveAttribute("data-status", "now");
  await expect(page.getByTestId("self-serve-empty-decision_case")).toContainText(/not saved, so it is not done/i);
  await expect(page.getByTestId("spine-evaluation-boundary")).toContainText(/Self-serve evaluation/);
  await expect(page.getByTestId("spine-evaluation-boundary")).not.toContainText(/Guided/);
  await page.getByRole("button", { name: "Inspection", exact: true }).click();
  await page.getByTestId("spine-evidence-body").fill("Synthetic inspection note with no measurements");
  await page.getByTestId("spine-add-evidence").click();
  await expect(page.getByTestId("self-serve-step-first_value")).not.toHaveAttribute("data-status", "done");
  await expect(page.getByTestId("self-serve-empty-first_value")).toContainText(/does not count/i);
  await expect(page.getByTestId("self-serve-step-question")).toHaveAttribute("data-status", "now");
});

test("signup keeps the question and evidence and does not return to an unsaved case id", async ({ page }) => {
  const question = "Synthetic acceptance: which inspection should we review before the next shift";
  const evidence = "Synthetic inspection note kept for signup";
  await page.goto("/get-started?industry=mining&utm_source=partner");
  await page.getByTestId("inverted-ask").fill(question);
  await page.getByTestId("inverted-continue").click();
  await page.getByTestId("inverted-save-continue").click();
  const draftId = new URL(page.url()).searchParams.get("case");
  expect(draftId).toBeTruthy();
  await page.getByRole("button", { name: "Inspection", exact: true }).click();
  await page.getByTestId("spine-evidence-body").fill(evidence);
  await page.getByTestId("spine-add-evidence").click();
  await expect(page.getByTestId("spine-proof-body")).toContainText(evidence);
  await page.getByRole("link", { name: "create an evaluation workspace" }).click();
  await expect(page.getByRole("heading", { name: "Create a private evaluation workspace" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Create your evaluation workspace." })).toBeVisible();
  const returnTo = new URL(page.url()).searchParams.get("returnTo") ?? "";
  expect(returnTo).toContain("/get-started");
  expect(returnTo).toContain(`case=${draftId}`);
  expect(returnTo).not.toContain("/workspace/cases/");
  const retained = page.getByTestId("signup-retained-draft");
  await expect(retained).toContainText(question);
  await expect(retained).toContainText(evidence);
  await expect(page.getByTestId("self-serve-empty-question")).not.toContainText(/No question yet/i);
  await expect(page.getByTestId("self-serve-empty-question")).toContainText(/only in this browser/i);
  await expect(page.getByTestId("self-serve-step-question")).not.toHaveAttribute("data-status", "done");
  const handoff = await page.evaluate(() => sessionStorage.getItem("syncai.pendingDecisionCaseHandoff.v1"));
  expect(handoff).toContain(question);
  expect(handoff).toContain(evidence);
  await page.reload();
  await expect(page.getByTestId("signup-retained-draft")).toContainText(question);
  await expect(page.getByTestId("signup-retained-draft")).toContainText(evidence);
  await expect(page.getByTestId("self-serve-empty-question")).not.toContainText(/No question yet/i);
});

async function openLogin(page: Page) {
  await page.goto("/signin");
}

async function loginAs(page: Page, emailAddress: string, password: string) {
  await openLogin(page);
  const email = page.getByRole("textbox", { name: /work email/i });
  await expect(email).toBeVisible({ timeout: 20_000 });
  await email.fill(emailAddress);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: /access syncai/i }).click();

  // Authentication restores the user's last workspace, so a manager who last
  // reviewed work can legitimately land on the Work Action Board. Establish a
  // deterministic golden-path start through the visible app navigation rather
  // than treating a restored workspace as a failed login.
  const missionControl = page.getByRole("button", {
    name: "Mission Control",
    exact: true,
  });
  await expect(missionControl).toBeVisible({ timeout: 30_000 });
  await missionControl.click();
  await expect(
    page.getByRole("heading", { name: "Mission Control" }),
  ).toBeVisible({ timeout: 30_000 });
}

async function login(page: Page) {
  await loginAs(page, DEMO_EMAIL, DEMO_PASSWORD);
}

test.describe("Golden path: the buyer-value loop", () => {
  test("1 — login lands on Mission Control with live seeded data", async ({
    page,
  }) => {
    await login(page);

    // Readiness hero + live stats render from Supabase
    await expect(
      page.getByText("MISSION READINESS", { exact: false }),
    ).toBeVisible();
    await expect(page.getByText("Top AI Recommendations")).toBeVisible();
    await expect(page.getByText(C22_REC_TITLE)).toBeVisible();
    await expect(page.getByText("Value Created")).toBeVisible();
  });

  test("2 — evidence and scenario comparison render live records", async ({
    page,
  }) => {
    await login(page);

    // Expand the C-22 recommendation card
    await page.getByText(C22_REC_TITLE).click();

    // Evidence drawer reads evidence_items
    await page.getByRole("button", { name: "Evidence" }).click();
    await expect(page.getByText("Vibration spectrum")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(/BPFO/)).toBeVisible();
    await page.getByLabel("Close").click();

    // Scenario comparison reads scenarios (6 options, one recommended)
    await page.getByRole("button", { name: "Compare Scenarios" }).click();
    await expect(page.getByText("Scenario comparison")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Execute now")).toBeVisible();
    await expect(page.getByText("Run to failure")).toBeVisible();
    await expect(page.getByText("Recommended", { exact: true })).toBeVisible();
    await page.getByLabel("Close").click();
  });

  test("3 — approve drives work, governance, value, and learning", async ({
    page,
  }) => {
    await login(page);

    // The release gate refuses a blank assumption basis. Exercise the same
    // named-human workflow a customer uses before approving the recommendation.
    await page.getByText(C22_REC_TITLE).click();
    await page
      .getByRole("button", { name: "Verification plan", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Outcome verification plan" }),
    ).toBeVisible({ timeout: 15_000 });
    await page
      .getByLabel("Verification method", { exact: true })
      .fill(
        "Compare post-replacement vibration and temperature with the accepted pre-work baseline at equivalent load.",
      );
    await page
      .getByLabel("Intended outcome", { exact: true })
      .fill(
        "The bearing replacement removes the short-horizon degradation condition without repeat alarm.",
      );
    await page
      .getByLabel("Acceptance criteria", { exact: true })
      .fill(
        "Vibration remains below 10.0 mm/s and temperature remains below 85 degrees C through 168 operating hours.",
      );
    const verificationDate = new Date();
    verificationDate.setUTCDate(verificationDate.getUTCDate() + 14);
    await page
      .getByLabel("Outcome verification date", { exact: true })
      .fill(verificationDate.toISOString().slice(0, 10));
    await page
      .getByLabel("Named verification owner", { exact: true })
      .selectOption({ label: "Demo Reliability Engineer · reliability engineer" });
    await page
      .getByRole("button", { name: "Record governed verification plan" })
      .click();
    await expect(page.getByText(/Verification plan recorded/)).toBeVisible({
      timeout: 20_000,
    });
    await page.getByRole("button", { name: "Close", exact: true }).click();

    await page
      .getByRole("button", { name: "Assumptions", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Recommendation assumptions" }),
    ).toBeVisible({ timeout: 15_000 });
    await page
      .getByLabel("Overall assessment basis", { exact: true })
      .fill(
        "The assessment covers the short-horizon condition forecast, operating exposure, and proposed intervention timing.",
      );
    await page
      .getByLabel("Assumption", { exact: true })
      .fill(
        "The observed bearing degradation rate remains comparable through the proposed Day 3 intervention.",
      );
    await page
      .getByLabel("Evidence or reasoning basis", { exact: true })
      .fill(
        "Six days of vibration trend and matched temperature evidence support a short-horizon extrapolation.",
      );
    await page
      .getByLabel("Consequence if wrong", { exact: true })
      .fill(
        "If degradation accelerates, the conveyor could fail before the planned intervention and expose the site to an outage.",
      );
    await page
      .getByLabel("Validation method", { exact: true })
      .fill(
        "Operations will review daily vibration and temperature readings until isolation and stop earlier if thresholds are breached.",
      );
    await page
      .getByLabel("Review note", { exact: true })
      .fill(
        "Named-human assessment recorded through the governed UI before release; approval remains a separate act.",
      );
    await page
      .getByRole("button", { name: "Record assumption assessment" })
      .click();
    await expect(page.getByText(/Assumption assessment recorded/)).toBeVisible({
      timeout: 20_000,
    });
    await page.getByRole("button", { name: "Close", exact: true }).click();

    // Approve only after the governed decision basis is complete.
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(
      page.getByText(/Approved Reschedule PM on Conveyor C-22/),
    ).toBeVisible({ timeout: 20_000 });

    // Work Action Board: safety-critical work lands approval-gated
    await page.goto("/work");
    await expect(page.getByText(C22_REC_ACTION).first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText("Awaiting Approval").first()).toBeVisible();

    // Decision Governance: the human decision is logged
    await page.goto("/governance");
    await expect(
      page.getByText(`Approved: ${C22_REC_ACTION}`).first(),
    ).toBeVisible({ timeout: 20_000 });

    // Value Realization: projected value awaits operator verification
    await page.goto("/value");
    await expect(page.getByText("Pending Verification")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText(C22_VALUE_LABEL).first()).toBeVisible();

    // Operator verifies — value becomes real and feeds the Learning Loop
    await page
      .getByRole("button", { name: "Verify", exact: true })
      .first()
      .click();
    await expect(page.getByText(/Verified \$2\.4M/)).toBeVisible({
      timeout: 20_000,
    });

    // Verified Savings Log now carries the entry
    await expect(
      page
        .locator("div")
        .filter({ hasText: "Verified Savings Log" })
        .getByText(C22_VALUE_LABEL)
        .first(),
    ).toBeVisible({ timeout: 20_000 });

    // Learning Loop shows the verified-value event
    await page.goto("/learning-loop");
    await expect(
      page.getByText(`Value verified — ${C22_VALUE_LABEL}`).first(),
    ).toBeVisible({ timeout: 20_000 });
  });
});

test.describe("Wired controls: no dead buttons on the core loop", () => {
  test("4 — an independent manager schedules safety work, then creates ordinary work", async ({
    page,
  }) => {
    await loginAs(page, MANAGER_EMAIL, MANAGER_PASSWORD);
    await page.goto("/governance");

    // Recommendation approval created an inert safety-critical draft and a
    // separate C5.17 request. A different named manager supplies the decision
    // basis and schedules it through the canonical change-control function.
    const request = page
      .locator("article")
      .filter({ hasText: C22_REC_ACTION })
      .filter({ hasText: "Create safety-critical work" })
      .first();
    await expect(request).toBeVisible({ timeout: 20_000 });
    await request
      .getByLabel(`Decision basis for ${C22_REC_ACTION}`)
      .fill(
        "Approved after reviewing the condition evidence, completion date, consequence, and stated post-work verification method.",
      );
    await request.getByRole("button", { name: "Approve request" }).click();
    await expect(
      page.getByText(
        /Request approved\. The canonical work record is the source of truth\./,
      ),
    ).toBeVisible({ timeout: 20_000 });

    await page.goto("/work");
    const scheduled = page
      .getByTestId("work-card")
      .filter({ hasText: C22_REC_ACTION })
      .first();
    await expect(scheduled).toBeVisible({ timeout: 20_000 });
    await expect(
      scheduled.getByText("Scheduled", { exact: true }),
    ).toBeVisible();

    // New Work Order modal creates a real row
    await page.getByRole("button", { name: /New Work Order/i }).click();
    await page.getByLabel("Title").fill("E2E inspection — HX-08 bypass valve");
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByText(/Work order created/i)).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByText("E2E inspection — HX-08 bypass valve").first(),
    ).toBeVisible({ timeout: 15_000 });
  });

  test("5 — challenge AI writes real model feedback to the Learning Loop", async ({
    page,
  }) => {
    await login(page);
    // P-101 rec is still pending — challenge it
    await page.getByText("Order replacement seal kit for P-101").click();
    await page.getByRole("button", { name: "Challenge", exact: true }).click();
    await expect(page.getByText("Why are you challenging this?")).toBeVisible({
      timeout: 10_000,
    });
    await page
      .getByRole("button", { name: "Underlying data appears incorrect" })
      .click();
    const submit = page.getByRole("button", { name: /Submit Challenge/i });
    await expect(submit).toBeEnabled({ timeout: 5_000 });
    // The modal sits in a continuously-animating framer-motion wrapper which
    // never passes Playwright's stability check — force skips only that.
    await submit.click({ force: true });
    await expect(
      page.getByText(/logged|Challenge Logged/i).first(),
    ).toBeVisible({
      timeout: 15_000,
    });

    await page.goto("/learning-loop");
    await expect(
      page.getByText(/AI challenged — Order replacement seal kit/).first(),
    ).toBeVisible({ timeout: 20_000 });
  });
});

test.describe("Autonomous asset onboarding: RAM checklist + HITL + go-live gate", () => {
  test("6 — assets self-onboard; humans close only the true gaps; SME gate works", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/onboarding");

    // Every seeded asset was backfilled by the migration's autonomous pass.
    const hub = page.getByTestId("onboarding-hub");
    await expect(hub).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Assets in onboarding")).toBeVisible();

    // P-101 has sensors + WO history → highest completion, listed first.
    const assetList = page.getByTestId("onboarding-asset-list");
    await expect(assetList.getByText("Pump P-101")).toBeVisible({
      timeout: 20_000,
    });
    await assetList.getByText("Pump P-101").click();

    // Go-live gate reports autonomous progress against Section-21 requirements
    const gate = page.getByTestId("golive-gate");
    await expect(gate).toBeVisible();
    await expect(
      gate.getByText(/of \d+ go-live requirements satisfied/),
    ).toBeVisible({
      timeout: 20_000,
    });

    // Approve must be disabled while required items are outstanding.
    const approve = page.getByTestId("approve-golive");
    await expect(approve).toBeDisabled();

    // The HITL queue holds only what autonomy couldn't find or deduce.
    const queue = page.getByTestId("hitl-queue");
    await expect(queue).toBeVisible();

    // Human closes a real gap: asset ownership (a find-only fact).
    const ownerGap = page.getByTestId("gap-s19_asset_owner");
    await expect(ownerGap).toBeVisible({ timeout: 15_000 });
    await ownerGap
      .getByLabel("Answer for Asset owner assigned")
      .fill("Utilities Operations — J. Tremblay");
    await ownerGap.getByRole("button", { name: "Save", exact: true }).click();
    await expect(
      page.getByText(/Asset owner assigned recorded/).first(),
    ).toBeVisible({ timeout: 15_000 });

    // Checklist renders the RAM sections with autonomous fills.
    const checklistPanel = page.getByTestId("onboarding-checklist");
    await expect(
      checklistPanel.getByText("1. Asset Identification"),
    ).toBeVisible();
    await checklistPanel.getByText("1. Asset Identification").click();
    await expect(checklistPanel.getByText("Auto-filled").first()).toBeVisible();

    // Governance layer: the data-quality gate section is present and passing.
    await expect(
      checklistPanel.getByText("20. Data Quality Gate"),
    ).toBeVisible();
    await checklistPanel.getByText("20. Data Quality Gate").click();
    await expect(
      checklistPanel.getByText(/All 8 data-quality checks pass/).first(),
    ).toBeVisible();
  });

  test("7 — work orders cannot close without FRACAS-quality closeout data", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/work");

    // Open the WO created in test 4.
    await page.getByText("E2E inspection — HX-08 bypass valve").first().click();
    await page
      .getByRole("button", { name: /Open WO/i })
      .first()
      .click();
    await expect(page.getByText("Update Status:")).toBeVisible({
      timeout: 20_000,
    });

    // Advance to in-progress, then attempt completion → closeout modal.
    // The button relabels to "Updating…" the instant it is clicked, which
    // fails Playwright's post-click re-query — tolerate that and assert on
    // the resulting state instead.
    await page
      .getByRole("button", { name: "Start Work" })
      .click({ timeout: 10_000 })
      .catch(() => {});
    await expect(
      page.getByRole("button", { name: "Mark Completed" }),
    ).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Mark Completed" }).click();
    await expect(page.getByText("Close out work order")).toBeVisible();

    // Mandatory fields gate the submit button.
    const submit = page.getByTestId("submit-closeout");
    await expect(submit).toBeDisabled();

    await page.getByLabel("Actual failure mode").fill("Bypass valve passing");
    await page.getByLabel("Actual cause").fill("Seat erosion from throttling");
    await page
      .getByLabel("Corrective action")
      .fill("Lapped seat, reset to full open/closed operation");
    await page.getByLabel("Labour hours").fill("3");
    await page.getByLabel("Downtime hours").fill("0");
    await expect(submit).toBeEnabled();
    await submit.click();

    // WO is completed: the closeout modal closes and no further status
    // transition is offered.
    await expect(page.getByText("Close out work order")).toBeHidden({
      timeout: 20_000,
    });
    await expect(
      page.getByRole("button", { name: "Mark Completed" }),
    ).toBeHidden();
    await page.goto("/learning-loop");
    await expect(
      page.getByText(/Closed: E2E inspection — HX-08 bypass valve/).first(),
    ).toBeVisible({ timeout: 20_000 });
  });
});

test.describe("ISO 55000 KPI service: access-controlled executive intelligence", () => {
  test("8 — KPIs render with RACI ownership; board-tier rows are role-gated", async ({
    page,
  }) => {
    // Reliability engineer: sees operational KPIs, NOT board-tier ones.
    await login(page);
    await page.goto("/executive");
    const dash = page.getByTestId("executive-intelligence");
    await expect(dash).toBeVisible({ timeout: 20_000 });
    await expect(
      dash.getByText("Overall Equipment Effectiveness").first(),
    ).toBeVisible();
    await expect(
      dash.getByText(/visible to the reliability engineer role/),
    ).toBeVisible();
    await expect(dash.getByText("Asset Value Realization")).toHaveCount(0);

    // Executive: board-tier KPIs appear.
    await page.goto("/");
    await page.evaluate(() => window.localStorage.clear());
    await openLogin(page);
    const email = page.getByRole("textbox", { name: /work email/i });
    await expect(email).toBeVisible({ timeout: 20_000 });
    await email.fill("executive@syncai.ca");
    await page.locator('input[type="password"]').fill("Exec123!@#");
    await page.getByRole("button", { name: /access syncai/i }).click();

    // Role command center: the executive LANDS on Executive Intelligence.
    await expect(
      page.getByRole("heading", { name: "Executive Asset Intelligence" }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Asset Value Realization").first()).toBeVisible(
      { timeout: 20_000 },
    );
    await expect(page.getByText(/visible to the executive role/)).toBeVisible();
    // Role-trimmed navigation: executives see governance, not the setup wizard.
    await expect(
      page.getByRole("button", { name: "Setup Wizard" }),
    ).toHaveCount(0);
  });

  test("9 — technician lands on the Work Action Board with a trimmed nav", async ({
    page,
  }) => {
    await openLogin(page);
    const email = page.getByRole("textbox", { name: /work email/i });
    await expect(email).toBeVisible({ timeout: 20_000 });
    await email.fill("technician@syncai.ca");
    await page.locator('input[type="password"]').fill("Tech123!@#");
    await page.getByRole("button", { name: /access syncai/i }).click();

    await expect(
      page.getByRole("heading", { name: "Work Action Board" }),
    ).toBeVisible({ timeout: 30_000 });
    // Execution-focused nav: no governance or benchmarking for technicians.
    await expect(
      page.getByRole("button", { name: "Decision Governance" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Benchmarking" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Work Action Board" }),
    ).toBeVisible();
  });
});

test.describe("Role-aware copilot dock", () => {
  test("10 — each layer gets its own copilot persona, fail-soft when LLM is absent", async ({
    page,
  }) => {
    // Reliability engineer persona
    await login(page);
    await page.getByTestId("copilot-launcher").click();
    const dock = page.getByTestId("copilot-dock");
    await expect(dock).toBeVisible();
    await expect(dock.getByText("Reliability Copilot")).toBeVisible();
    await expect(page.getByTestId("copilot-suggestions")).toBeVisible();

    // Asking works end-to-end and degrades gracefully without an LLM locally.
    await dock
      .getByRole("button", { name: /Which assets are trending/ })
      .click();
    await expect(
      dock
        .getByText(/unavailable right now|failure|vibration|monitor/i)
        .first(),
    ).toBeVisible({ timeout: 30_000 });

    // Technician persona differs.
    await page.goto("/");
    await page.evaluate(() => window.localStorage.clear());
    await openLogin(page);
    const email = page.getByRole("textbox", { name: /work email/i });
    await expect(email).toBeVisible({ timeout: 20_000 });
    await email.fill("technician@syncai.ca");
    await page.locator('input[type="password"]').fill("Tech123!@#");
    await page.getByRole("button", { name: /access syncai/i }).click();
    await expect(
      page.getByRole("heading", { name: "Work Action Board" }),
    ).toBeVisible({ timeout: 30_000 });
    await page.getByTestId("copilot-launcher").click();
    await expect(
      page.getByTestId("copilot-dock").getByText("Field Copilot"),
    ).toBeVisible();
  });
});

test("11 — security audit log is admin-only and records sign-ins", async ({
  page,
}) => {
  // Admin (seeded by migration 19) sees the log — including their own
  // sign-in event, recorded moments ago by the AuthProvider hook.
  await openLogin(page);
  const email = page.getByRole("textbox", { name: /work email/i });
  await expect(email).toBeVisible({ timeout: 20_000 });
  await email.fill("admin@syncai.ca");
  await page.locator('input[type="password"]').fill("Admin123!@#");
  const auditWrite = page.waitForResponse(response =>
    response.request().method() === "POST"
    && new URL(response.url()).pathname === "/rest/v1/rpc/record_security_event"
    && response.request().postDataJSON()?.p_event_type === "sign_in");
  await page.getByRole("button", { name: /access syncai/i }).click();
  expect((await auditWrite).ok()).toBe(true);
  await page.goto("/security-log");
  await expect(
    page.getByRole("heading", { name: "Security Audit Log" }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("sign in").first()).toBeVisible({
    timeout: 15_000,
  });

  // Technician is bounced by the AdminGate and never sees the page.
  await page.goto("/");
  await page.evaluate(() => window.localStorage.clear());
  await openLogin(page);
  const email2 = page.getByRole("textbox", { name: /work email/i });
  await expect(email2).toBeVisible({ timeout: 20_000 });
  await email2.fill("technician@syncai.ca");
  await page.locator('input[type="password"]').fill("Tech123!@#");
  await page.getByRole("button", { name: /access syncai/i }).click();
  await expect(
    page.getByRole("heading", { name: "Work Action Board" }),
  ).toBeVisible({ timeout: 30_000 });
  await page.goto("/security-log");
  await expect(
    page.getByRole("heading", { name: "Security Audit Log" }),
  ).not.toBeVisible({ timeout: 10_000 });
});

// Customer draft/auth acceptance uses only the existing isolated local fixture.
// It creates one evaluation workspace, never a deployment or industrial action.
test("public first decision retains full evidence through auth and reports failed revision saves", async ({page}) => {
  const backend = new URL(process.env.E2E_SUPABASE_URL ?? "http://127.0.0.1:54321");
  expect(["localhost","127.0.0.1","[::1]"]).toContain(backend.hostname);
  const question = "Synthetic acceptance: review pump inspection evidence before the next shift";
  const evidence = "Synthetic inspection observation, without verified measurements or engineering limits";
  let workspaceCreates = 0;
  page.on("request",request=>{if(request.method()==="POST" && new URL(request.url()).pathname==="/rest/v1/cowork_workspaces")workspaceCreates++;});
  await page.goto("/get-started?industry=mining&source=local-acceptance&campaign=auth-handoff");
  await page.getByTestId("inverted-ask").fill(question);
  await page.getByRole("button",{name:/Coordinate field work/}).click();
  await page.getByTestId("inverted-continue").click();
  await page.getByTestId("inverted-save-continue").click();
  await page.getByRole("button",{name:"Inspection",exact:true}).click();
  await page.getByTestId("spine-evidence-body").fill(evidence);
  await page.getByTestId("spine-add-evidence").click();
  await expect(page.getByTestId("spine-proof-body")).toContainText(evidence);
  expect(new URL(page.url()).searchParams.get("industry")).toBe("mining");
  const draftId = new URL(page.url()).searchParams.get("case");
  expect(draftId).toBeTruthy();
  await page.getByRole("button",{name:"Back to your question"}).click();
  await page.getByTestId("inverted-continue").click();
  await page.getByTestId("inverted-save-continue").click();
  expect(new URL(page.url()).searchParams.get("case")).toBe(draftId);
  await expect(page.getByTestId("spine-proof-body")).toContainText(evidence);
  await page.reload();
  await expect(page.getByTestId("spine-proof-body")).toContainText(evidence);
  await page.getByTestId("spine-live-assistant").click();
  await expect(page.getByRole("button",{name:"View record",exact:true})).toBeVisible();
  await page.getByLabel("Sign in",{exact:true}).click();
  await page.getByRole("textbox",{name:/work email/i}).fill(DEMO_EMAIL);
  await page.locator('input[type="password"]').fill(DEMO_PASSWORD);
  await page.getByRole("button",{name:/access syncai/i}).click();
  // Sign-in persists the browser draft and returns to that saved case.
  // The unsaved /workspace/cases/draft-… route is not the destination.
  await expect(page).toHaveURL(/\/get-started\?/,{timeout:30_000});
  const returned = new URL(page.url());
  const persistedId = returned.searchParams.get("case");
  expect(returned.pathname).toBe("/get-started");
  expect(persistedId).toMatch(/^[0-9a-f-]{36}$/i);
  expect(persistedId).not.toBe(draftId);
  expect(returned.searchParams.get("source")).toBe("local-acceptance");
  expect(returned.searchParams.get("industry")).toBe("mining");
  expect(returned.searchParams.get("view")).toBe("evaluation");
  expect(workspaceCreates).toBe(1);
  await expect(page.getByText(question,{exact:true}).first()).toBeVisible();
  const excerpt = page.locator("details").filter({ has: page.locator("pre", { hasText: evidence }) });
  await excerpt.locator("summary").click();
  await expect(excerpt.locator("pre")).toBeVisible();
  await expect(excerpt.locator("pre")).toHaveText(evidence);
  await expect(page.getByTestId("spine-proof-body")).toContainText("Intent is coordinate");
  await expect(page.getByTestId("spine-proof-body")).toContainText(evidence);
  await expect(page.getByTestId("spine-save-workspace")).toHaveText(/Save to workspace|Save updates/);
  await page.getByTestId("spine-save-workspace").click();
  await expect(page.getByTestId("spine-gate-audit_trail")).toContainText("Met");
  await expect(page.getByTestId("self-serve-step-decision_case")).toHaveAttribute("data-status","done");
  expect(new URL(page.url()).searchParams.get("case")).toBe(persistedId);
  expect(workspaceCreates).toBe(1);
  // Case state is server-owned: every edit is a versioned command. Refuse the
  // command and confirm nothing is reported saved or applied to the case.
  await page.route("**/rest/v1/rpc/apply_decision_case_command*",route=>route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({message:"Synthetic save outage"})}));
  await page.getByTestId("spine-evidence-body").fill("Synthetic newer observation whose save is refused");
  await page.getByTestId("spine-add-evidence").click();
  await expect(page.getByTestId("spine-save-notice")).toContainText("Workspace update did not complete");
  await expect(page.getByTestId("spine-evidence-body")).toHaveValue("Synthetic newer observation whose save is refused");
  await expect(page.getByTestId("spine-proof-body")).not.toContainText("Synthetic newer observation whose save is refused");
  await page.unroute("**/rest/v1/rpc/apply_decision_case_command*");
  await page.getByRole("button",{name:"Back to your question"}).click();
  await page.getByTestId("inverted-continue").click();
  await page.getByTestId("inverted-save-continue").click();
  expect(new URL(page.url()).searchParams.get("case")).toBe(persistedId);
  expect(workspaceCreates).toBe(1);
  await expect(page.getByTestId("spine-proof-body")).toContainText(evidence);
  await expect(page.getByTestId("spine-proof-body")).not.toContainText("Synthetic newer observation whose save is refused");
});

test("saved Decision Case reloads question, evidence, and case id from the workspace", async ({ page, browser }) => {
  const backend = new URL(process.env.E2E_SUPABASE_URL ?? "http://127.0.0.1:54321");
  expect(["localhost", "127.0.0.1", "[::1]"]).toContain(backend.hostname);
  const question = "Synthetic acceptance: reload the saved pump question from the workspace";
  const evidence = "Synthetic inspection observation stored on the workspace, without verified measurements";
  await page.goto("/get-started?industry=mining&source=local-acceptance&campaign=persisted-reload");
  await page.getByTestId("inverted-ask").fill(question);
  await page.getByRole("button", { name: /Coordinate field work/ }).click();
  await page.getByTestId("inverted-continue").click();
  await page.getByTestId("inverted-save-continue").click();
  await page.getByRole("button", { name: "Inspection", exact: true }).click();
  await page.getByTestId("spine-evidence-body").fill(evidence);
  await page.getByTestId("spine-add-evidence").click();
  await expect(page.getByTestId("spine-proof-body")).toContainText(evidence);
  await page.getByTestId("spine-live-assistant").click();
  await expect(page.getByRole("button", { name: "View record", exact: true })).toBeVisible();
  await page.getByLabel("Sign in", { exact: true }).click();
  await page.getByRole("textbox", { name: /work email/i }).fill(DEMO_EMAIL);
  await page.locator('input[type="password"]').fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: /access syncai/i }).click();
  await expect(page).toHaveURL(/\/get-started\?/, { timeout: 30_000 });
  const persistedId = new URL(page.url()).searchParams.get("case");
  expect(persistedId).toMatch(/^[0-9a-f-]{36}$/i);
  await expect(page.getByTestId("spine-save-workspace")).toHaveText(/Save to workspace|Save updates/);
  await page.getByTestId("spine-save-workspace").click();
  await expect(page.getByTestId("self-serve-step-decision_case")).toHaveAttribute("data-status", "done");

  const fresh = await browser.newContext({
    storageState: await page.context().storageState(),
    baseURL: "http://localhost:5173",
  });
  const reopened = await fresh.newPage();
  try {
    const loadedFromDatabase = reopened.waitForResponse((response) => {
      if (response.request().method() !== "GET" || !response.ok()) return false;
      try {
        const url = new URL(response.url());
        return (
          url.pathname.endsWith("/rest/v1/cowork_workspaces") &&
          url.search.includes(persistedId!)
        );
      } catch {
        return false;
      }
    });
    await reopened.goto(`/get-started?case=${persistedId}`);
    const payload = await (await loadedFromDatabase).json();
    const row = Array.isArray(payload) ? payload[0] : payload;
    const stored =
      typeof row?.case_state === "string" ? JSON.parse(row.case_state) : row?.case_state;
    expect(stored.id).toBe(persistedId);
    expect(stored.objective).toBe(question);
    expect(JSON.stringify(stored.evidence)).toContain(evidence);
    await expect(reopened.getByText(question, { exact: true }).first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(reopened.getByTestId("spine-proof-body")).toContainText(evidence);
    await expect(reopened.getByText(stored.caseNumber, { exact: false }).first()).toBeVisible();
    expect(new URL(reopened.url()).searchParams.get("case")).toBe(persistedId);
    await expect(reopened.getByTestId("self-serve-nav-step")).toHaveText("Talk to us");
    await expect(reopened.getByRole("link", { name: "Talk to us" })).toHaveAttribute(
      "href",
      "https://syncai.ca/contact",
    );
  } finally {
    await fresh.close();
  }
});
