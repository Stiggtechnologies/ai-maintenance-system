import { askDecisionCase } from "../services/decisionCaseService";
import { readFileSync } from "node:fs";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSeedDecisionCases } from "../lib/decision-case";
import {
  FIRST_PAINT_QUESTIONS,
  createFirstPaintSeed,
} from "../lib/first-paint-seeds";
import { PUBLIC_ASK_INTENTS } from "../lib/public-ask-intents";
import { ASK_PLACEHOLDER } from "../components/public-ask/PublicAskBar";
import { DecisionCaseWorkspacePage } from "./DecisionCaseWorkspacePage";

const recordVerificationResult = vi.fn();
const getOpenVerifications = vi.fn();
const getOpenObligationIdForRecommendation = vi.fn();

vi.mock("../services/operatingLoopService", async () => {
  const actual = await vi.importActual<
    typeof import("../services/operatingLoopService")
  >("../services/operatingLoopService");
  return {
    ...actual,
    recordVerificationResult: (...args: unknown[]) =>
      recordVerificationResult(...args),
    getOpenVerifications: (...args: unknown[]) => getOpenVerifications(...args),
    getOpenObligationIdForRecommendation: (...args: unknown[]) =>
      getOpenObligationIdForRecommendation(...args),
  };
});

vi.mock("../services/decisionCaseService", () => ({
  askDecisionCase: vi.fn().mockResolvedValue({
    message: {
      id: "reply",
      role: "assistant",
      author: "SyncAI",
      text: "The evidence plan is the highest-value governed next action.",
      createdAt: "2026-08-12T16:02:00.000Z",
      meta: "Deterministic response",
    },
    estimatedTokens: 240,
    source: "deterministic",
  }),
  createPersistedDecisionCase: vi.fn(),
  isPersistedDecisionCase: () => false,
  loadPersistedDecisionCase: vi.fn(),
  savePersistedDecisionCase: vi.fn(),
}));

const authState: { user: { id: string } | null } = { user: null };

vi.mock("../components/AuthProvider", async () => {
  const actual = await vi.importActual<
    typeof import("../components/AuthProvider")
  >("../components/AuthProvider");
  return {
    ...actual,
    useOptionalAuth: () => ({
      user: authState.user,
      profile: null,
      session: null,
      loading: false,
    }),
  };
});

function renderWorkspace(entry = "/workspace") {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/" element={<DecisionCaseWorkspacePage publicMode />} />
        <Route
          path="/workspace"
          element={<DecisionCaseWorkspacePage publicMode />}
        />
        <Route
          path="/workspace/cases/:caseId"
          element={<DecisionCaseWorkspacePage publicMode />}
        />
        <Route
          path="/capabilities/:capabilityId"
          element={<DecisionCaseWorkspacePage publicMode />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

function loadSample() {
  fireEvent.click(screen.getByRole("button", { name: "Compare" }));
}

describe("DecisionCaseWorkspacePage — Bolt first paint", () => {
  it("retains the chosen case and acquisition context in sign-in return routing", () => {
    const destination =
      "/workspace/cases/evaluation-case?origin=evaluation&entry=reliability&source=marketplace";
    renderWorkspace(destination);
    expect(screen.getByLabelText("Sign in")).toHaveAttribute(
      "href",
      `/signin?returnTo=${encodeURIComponent(destination)}`,
    );
  });

  beforeEach(() => {
    const storage = new Map<string, string>();
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
        removeItem: (key: string) => storage.delete(key),
        clear: () => storage.clear(),
      },
    });
    (
      window as Window & { dataLayer?: Array<Record<string, unknown>> }
    ).dataLayer = [];
    window.sessionStorage.clear();
    recordVerificationResult.mockReset();
    getOpenVerifications.mockReset();
    getOpenObligationIdForRecommendation.mockReset();
    getOpenVerifications.mockResolvedValue([]);
    getOpenObligationIdForRecommendation.mockResolvedValue(null);
    authState.user = null;
  });

  it("Mode A is the Bolt empty: dark canvas, wordmark, stadium ask, five pills", () => {
    renderWorkspace();
    expect(document.querySelector(".bolt-public.is-empty")).toBeTruthy();
    expect(document.querySelector('[data-layout="chat-first"]')).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: /defensible engineering decisions/ }),
    ).toBeTruthy();
    expect(screen.queryByText("pro")).toBeNull();
    expect(screen.getByPlaceholderText(ASK_PLACEHOLDER)).toBeTruthy();
    expect(screen.getByTestId("first-paint-empty")).toBeTruthy();
    expect(
      screen
        .getAllByTestId("ask-intent-pill")
        .map((el) => el.querySelector("strong")?.textContent),
    ).toEqual(["Compare", "Troubleshoot", "Health", "Learn", "Fact Check"]);
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getByRole("link", { name: "Assess" })).toHaveAttribute(
      "href",
      "/setup",
    );
    expect(screen.getByLabelText("Sign in")).toHaveAttribute(
      "href",
      "/signin?returnTo=%2Fworkspace",
    );
    expect(screen.queryByTestId("bolt-rail-compass")).toBeNull();
    expect(screen.queryByText("Discover")).toBeNull();
    expect(screen.queryByText("Spaces")).toBeNull();
    expect(screen.queryByText("Install")).toBeNull();
    expect(screen.queryByTestId("sample-seed-chip")).toBeNull();
    expect(screen.queryByTestId("brand-job-title")).toBeNull();
    expect(screen.queryByText("Reliability Engineer")).toBeNull();
    expect(screen.queryByLabelText("Conversation")).toBeNull();
    expect(screen.queryByRole("button", { name: "Try a sample" })).toBeNull();
    expect(screen.queryByRole("button", { name: "View record" })).toBeNull();
    expect(screen.queryByText("Not proven")).toBeNull();
    expect(screen.queryByTestId("recommendation-turn")).toBeNull();
    expect(screen.queryByLabelText("Search")).toBeNull();
    expect(screen.getByLabelText("Image analysis unavailable")).toBeDisabled();
    expect(screen.getByLabelText("Attach a data file")).toBeEnabled();
    expect(screen.queryByLabelText("Web search")).toBeNull();
    expect(screen.queryByLabelText("Conversations")).toBeNull();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByText("Decision Workspace")).toBeNull();
    expect(screen.queryByText("Current decision packet")).toBeNull();
    expect(screen.queryByText(/P-101 process pump/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Simulate" })).toBeNull();
    expect(screen.queryByText("Chat")).toBeNull();
    expect(screen.queryByText("Work")).toBeNull();
    expect(screen.queryByText(/GPT|model picker|Claude/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /Use .* mode/ })).toBeNull();
  });

  it("signed-in Mode A exposes Spaces as the existing cowork list, not a new page", () => {
    authState.user = { id: "user-1" };
    renderWorkspace();
    expect(screen.queryByText("Discover")).toBeNull();
    expect(screen.queryByLabelText("Sign in")).toBeNull();
    fireEvent.click(screen.getByTestId("bolt-rail-spaces"));
    const spaces = screen.getByLabelText("Space list");
    expect(spaces).toBeTruthy();
    expect(spaces.querySelector("a")).toBeNull();
    expect(spaces.textContent).not.toMatch(/develop/i);
    fireEvent.click(
      document.querySelector(".bolt-rail-top button") as HTMLButtonElement,
    );
    expect(screen.getByTestId("first-paint-empty")).toBeTruthy();
  });

  it("signed-in Mode B Spaces still opens the cowork list, not Discover", () => {
    authState.user = { id: "user-1" };
    renderWorkspace();
    loadSample();
    expect(document.querySelector(".bolt-public.is-thread")).toBeTruthy();
    expect(screen.queryByText("Discover")).toBeNull();
    fireEvent.click(screen.getByTestId("bolt-rail-spaces"));
    const spaces = screen.getByLabelText("Space list");
    expect(spaces).toBeTruthy();
    expect(spaces.querySelector("a")).toBeNull();
    expect(spaces.textContent).not.toMatch(/develop/i);
  });

  it("Mode B docks the composer because .bolt-public is a 100dvh viewport shell", () => {
    renderWorkspace();
    loadSample();
    expect(document.querySelector(".bolt-public.is-thread")).toBeTruthy();
    expect(document.querySelector(".bolt-ask-dock")).toBeTruthy();
    expect(screen.getByPlaceholderText(ASK_PLACEHOLDER)).toBeTruthy();
    const css = readFileSync(
      "src/components/public-ask/public-ask.css",
      "utf8",
    );
    const boltPublic = css.match(/^\.bolt-public\s*\{[^}]+\}/m)?.[0];
    expect(boltPublic).toMatch(/height:\s*100dvh/);
    expect(boltPublic).toMatch(/min-height:\s*100dvh/);
  });

  it("a pill loads the recommendation in the assistant turn on a light thread", async () => {
    renderWorkspace();
    loadSample();
    expect(document.querySelector(".bolt-public.is-thread")).toBeTruthy();
    expect(screen.getByLabelText("Conversation")).toBeTruthy();
    expect(screen.getByTestId("recommendation-turn")).toBeTruthy();
    expect(screen.getByText("Established")).toBeTruthy();
    expect(screen.getByText("Not proven")).toBeTruthy();
    expect(screen.getByText("Recommendation · not authorization")).toBeTruthy();
    expect(
      screen.getByText(/Authority: L\. Singh, Maintenance Superintendent/),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Simulate" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Request changes" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delegate" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reject" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hide record" })).toBeTruthy();
    expect(screen.getByLabelText("Decision record")).toBeTruthy();
    expect(screen.getByText("Compare · Decision comparison")).toBeTruthy();
    expect(screen.getByText(PUBLIC_ASK_INTENTS[0].question)).toBeTruthy();
    expect(screen.queryByText(/P-101 process pump/)).toBeNull();
    expect(screen.getByLabelText("Image analysis unavailable")).toBeDisabled();
    expect(screen.getByLabelText("Attach a data file")).toBeEnabled();
  });

  it("Mode A does not restore the Reliability Engineer header lockup", () => {
    renderWorkspace();
    expect(screen.queryByTestId("brand-job-title")).toBeNull();
    expect(screen.queryByLabelText("SyncAI Reliability Engineer")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Try the Reliability Engineer" }),
    ).toBeTruthy();
    expect(document.querySelector(".bolt-public.is-empty")).toBeTruthy();
  });

  it("packet stays gated while genuine attachments can start a case", () => {
    renderWorkspace();
    expect(screen.queryByRole("button", { name: "View record" })).toBeNull();
    expect(screen.queryByText("Current decision packet")).toBeNull();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByLabelText("Image analysis unavailable")).toBeDisabled();
    expect(screen.getByLabelText("Attach a data file")).toBeEnabled();
    expect(screen.queryByRole("menuitem", { name: "Camera" })).toBeNull();
    loadSample();
    expect(screen.getByRole("button", { name: "Hide record" })).toBeTruthy();
    expect(screen.getByLabelText("Attach a data file")).toBeEnabled();
    expect(screen.getByText("Current decision packet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hide record" }));
    expect(screen.queryByText("Current decision packet")).toBeNull();
    const css = readFileSync(
      "src/components/public-ask/public-ask.css",
      "utf8",
    );
    expect(css).toMatch(
      /\.bolt-layout\.is-record-open\s+\.dw-packet\s*\{[^}]*display:\s*flex/,
    );
  });

  it("opens each showcase in the record section that makes its capability legible", () => {
    renderWorkspace();
    fireEvent.click(screen.getByRole("button", { name: "Troubleshoot" }));
    expect(screen.getByText("Troubleshoot · Failure elimination")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Evidence/ })).toHaveClass(
      "active",
    );
  });

  it("opens a shared capability URL directly in its governed record section", async () => {
    renderWorkspace("/capabilities/troubleshoot");

    await waitFor(() =>
      expect(
        screen.getByText("Troubleshoot · Failure elimination"),
      ).toBeTruthy(),
    );
    expect(screen.getByRole("button", { name: /^Evidence/ })).toHaveClass(
      "active",
    );
  });

  it.each(PUBLIC_ASK_INTENTS)(
    "keeps an explicit signed-in $id example bound",
    async (intent) => {
      authState.user = { id: "signed-in-reviewer" };
      renderWorkspace(`/capabilities/${intent.id}`);
      await waitFor(() =>
        expect(
          screen.getByRole("region", { name: "Example workspace" }),
        ).toBeTruthy(),
      );
      expect(
        screen.getByText(`${intent.label} · ${intent.module}`),
      ).toBeTruthy();
      expect(screen.queryByTestId("first-paint-empty")).toBeNull();
      expect(screen.queryByRole("button", { name: /Use .* mode/ })).toBeNull();
    },
  );

  it("exposes example comparison options and honest evidence details", async () => {
    renderWorkspace("/capabilities/compare");
    expect(screen.getByRole("table")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: /Inspect bearing replacement/ }),
    );
    expect(
      screen.getByRole("button", {
        name: /Filter bypass and bearing inspection View sample/,
      }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", {
        name: /Filter bypass and bearing inspection View sample/,
      }),
    );
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Sample record")).toBeTruthy();
    expect(
      within(dialog).getByText(/No customer system is connected/),
    ).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps every showcase capability discoverable after a path is opened", () => {
    renderWorkspace();
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));

    const switcher = screen.getByRole("navigation", {
      name: "Capability examples",
    });
    expect(switcher).toBeTruthy();
    for (const intent of PUBLIC_ASK_INTENTS) {
      expect(
        within(switcher).getByRole("button", {
          name: new RegExp(intent.label),
        }),
      ).toBeTruthy();
    }

    fireEvent.click(
      within(switcher).getByRole("button", { name: /Troubleshoot/ }),
    );
    expect(screen.getByText("Troubleshoot · Failure elimination")).toBeTruthy();
  });

  it("keeps direct photo and governed data-file actions in the thread", () => {
    renderWorkspace();
    expect(screen.getByLabelText("Image analysis unavailable")).toBeDisabled();
    expect(screen.getByLabelText("Attach a data file")).toBeEnabled();
    loadSample();
    expect(screen.getByLabelText("Image analysis unavailable")).toBeDisabled();
    expect(screen.getByLabelText("Attach a data file")).toBeEnabled();
    expect(screen.queryByText("Plugins")).toBeNull();
    expect(screen.queryByText("Think harder")).toBeNull();
  });

  it("after Simulate, anonymous LEARN is a pointer — not a recorded verification", async () => {
    renderWorkspace();
    loadSample();
    fireEvent.click(screen.getByRole("button", { name: "Simulate" }));
    expect(
      await screen.findByText(/L\. Singh approved the controlled plan/),
    ).toBeTruthy();
    expect(screen.getByTestId("disposition-record")).toBeTruthy();
    expect(screen.getByTestId("learn-unpersisted")).toBeTruthy();
    expect(screen.getByText(/Illustrative example only/i)).toBeTruthy();
    expect(
      screen.getByText(/No customer verification result has been saved/i),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Learning Loop" })).toHaveAttribute(
      "href",
      "/learning-loop",
    );
    expect(screen.queryByTestId("learn-recorder")).toBeNull();
    expect(screen.queryByText(/Outcome recorded/i)).toBeNull();
    expect(screen.queryByText(/Outcome retained/i)).toBeNull();
    expect(screen.queryByText(/LR-/i)).toBeNull();
    expect(getOpenVerifications).not.toHaveBeenCalled();
    expect(recordVerificationResult).not.toHaveBeenCalled();
  });

  it("signed-in LEARN after Simulate requires an explicit obligation pick — no obl-chat auto-mount", async () => {
    authState.user = { id: "user-1" };
    getOpenVerifications.mockResolvedValue([
      {
        obligationId: "obl-chat",
        recommendationTitle: "Replace seal on P-101",
        assetName: "P-101",
        method: "Leak rate after 48h run",
        dueDate: "2026-09-15",
        dueDateAssumed: true,
        daysOverdue: 0,
        intendedOutcome: "Leak stopped",
        subjectKind: "recommendation",
      },
    ]);
    recordVerificationResult.mockResolvedValue({
      outcome: "recorded",
      learningEventId: null,
      detail:
        "Outcome verified as achieved, with the measurement on record. This loop is closed.",
    });
    renderWorkspace();
    loadSample();
    fireEvent.click(screen.getByRole("button", { name: "Simulate" }));
    expect(await screen.findByTestId("learn-select-needed")).toBeTruthy();
    expect(screen.getByText(/simulated approval did not create/i)).toBeTruthy();
    expect(screen.getByTestId("learn-obligation-select")).toBeTruthy();
    expect(screen.queryByTestId("learn-recorder")).toBeNull();
    expect(recordVerificationResult).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("learn-obligation-select"), {
      target: { value: "obl-chat" },
    });
    expect(await screen.findByTestId("learn-recorder")).toBeTruthy();
    expect(screen.queryByTestId("learn-unpersisted")).toBeNull();
    fireEvent.click(screen.getByLabelText("Not achieved"));
    fireEvent.change(screen.getByPlaceholderText(/what was measured/i), {
      target: {
        value: "leak rate unchanged at 4 drops/min after seal change",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Record outcome" }));
    await waitFor(() =>
      expect(recordVerificationResult).toHaveBeenCalledWith(
        "obl-chat",
        "not_achieved",
        "leak rate unchanged at 4 drops/min after seal change",
        null,
        null,
      ),
    );
    expect(await screen.findByTestId("learn-recorded")).toHaveTextContent(
      /This loop is closed/,
    );
  });

  it("fails if this page claims a recorded verification without the RPC", () => {
    const src = readFileSync("src/pages/DecisionCaseWorkspacePage.tsx", "utf8");
    expect(src).toMatch(/ConversationLearn/);
    expect(src).not.toMatch(/Outcome recorded/);
    expect(src).not.toMatch(/recordOutcome/);
    expect(src).not.toMatch(/InThreadLearnRecorder/);
    expect(src).not.toMatch(/recordVerificationResult/);
    expect(src).not.toMatch(/record_verification_result/);
    expect(src).not.toMatch(/Try a sample/);
  });

  it("Request changes returns focus to the composer", () => {
    renderWorkspace();
    loadSample();
    fireEvent.click(screen.getByRole("button", { name: "Request changes" }));
    const composer = screen.getByPlaceholderText("What is missing or wrong?");
    expect(composer).toBeTruthy();
  });

  it.each([false, true])("sends the selected file scope through the public composer (full=%s)", async (full) => {
    renderWorkspace();
    const csv = ["order,asset", ...Array.from({ length: 9 }, (_, i) => `WO-${i + 1},P-101`)].join("\n");
    fireEvent.change(screen.getByLabelText("Choose a data file"), {
      target: { files: [new File([csv], "orders.csv", { type: "text/csv" })] },
    });
    const choice = await screen.findByRole("checkbox", { name: "Send the full extract" });
    expect(choice).not.toBeChecked();
    if (full) fireEvent.click(choice);
    fireEvent.change(screen.getByPlaceholderText(ASK_PLACEHOLDER), {
      target: { value: "Which orders should we review?" },
    });
    fireEvent.click(screen.getByTitle("Send message"));
    await screen.findByText("The evidence plan is the highest-value governed next action.");
    const call = vi.mocked(askDecisionCase).mock.lastCall;
    expect(call?.[2]).toMatchObject({ publicMode: true });
    expect(call?.[1]).toContain("Which orders should we review?");
    if (full) {
      expect(call?.[1]).toContain(csv);
    } else {
      expect(call?.[1]).toContain("First 5 rows");
      expect(call?.[1]).not.toContain("WO-6");
    }
  });

  it("retains oversized pasted evidence for editing before sending", async () => {
    renderWorkspace();
    const composer = screen.getByPlaceholderText(ASK_PLACEHOLDER);
    const evidence = "WO-101,inspection\n".repeat(150);
    fireEvent.change(composer, { target: { value: evidence } });
    fireEvent.click(screen.getByTitle("Send message"));
    expect(await screen.findByText(/characters over the limit/)).toBeVisible();
    expect(composer).toHaveValue(evidence);
    fireEvent.change(composer, { target: { value: "Review WO-101 inspection." } });
    fireEvent.click(screen.getByTitle("Send message"));
    expect(await screen.findByText("The evidence plan is the highest-value governed next action.")).toBeVisible();
    expect(screen.queryByText(/characters over the limit/)).toBeNull();
  });

  it("keeps conversation central and generates a reply", async () => {
    renderWorkspace();
    fireEvent.change(screen.getByPlaceholderText(ASK_PLACEHOLDER), {
      target: { value: "Where should the next dollar go?" },
    });
    fireEvent.click(screen.getByTitle("Send message"));
    await waitFor(() =>
      expect(
        screen.getByText(
          "The evidence plan is the highest-value governed next action.",
        ),
      ).toBeTruthy(),
    );
    expect(document.querySelector(".bolt-public.is-thread")).toBeTruthy();
    expect(
      screen.queryByText("Reviewing evidence and authority boundary"),
    ).toBeNull();
  });

  it("keeps marketplace attribution on the entry and question events", async () => {
    renderWorkspace(
      "/capabilities/troubleshoot?entry=downtime-reduction&source=microsoft-marketplace&campaign=downtime-test&variant=evidence-led",
    );

    const events = () =>
      (window as Window & { dataLayer?: Array<Record<string, unknown>> })
        .dataLayer ?? [];

    await waitFor(() =>
      expect(events()).toContainEqual(
        expect.objectContaining({
          event: "public_entry_viewed",
          intent: "troubleshoot",
          entry: "downtime-reduction",
          source: "microsoft-marketplace",
          campaign: "downtime-test",
          variant: "evidence-led",
        }),
      ),
    );

    fireEvent.change(screen.getByPlaceholderText(ASK_PLACEHOLDER), {
      target: { value: "Why does this asset keep stopping?" },
    });
    fireEvent.click(screen.getByTitle("Send message"));

    await waitFor(() =>
      expect(events()).toContainEqual(
        expect.objectContaining({
          event: "public_question_submitted",
          intent: "troubleshoot",
          entry: "downtime-reduction",
          source: "microsoft-marketplace",
          campaign: "downtime-test",
          variant: "evidence-led",
        }),
      ),
    );
  });

  it("deep-links a mining conversation only after a pill", () => {
    renderWorkspace("/workspace?industry=mining");
    expect(screen.getByTestId("first-paint-empty")).toBeTruthy();
    expect(screen.queryByTestId("recommendation-turn")).toBeNull();
    loadSample();
    expect(
      screen.getAllByText(/CR-01 primary crusher/i).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText("P-101 process pump")).toBeNull();
    expect(screen.queryByLabelText("Industry proof")).toBeNull();
  });

  it("keeps industry sessions isolated in storage when the URL pack changes", async () => {
    const { unmount } = renderWorkspace();
    fireEvent.change(screen.getByPlaceholderText(ASK_PLACEHOLDER), {
      target: { value: "Challenge the current recommendation." },
    });
    fireEvent.click(screen.getByTitle("Send message"));
    await screen.findByText(
      "The evidence plan is the highest-value governed next action.",
    );
    unmount();

    renderWorkspace("/workspace?industry=manufacturing");
    expect(screen.getByTestId("first-paint-empty")).toBeTruthy();
    expect(screen.queryByText("P-101 process pump")).toBeNull();
    loadSample();
    expect(
      screen.getAllByText(/CR-01 primary crusher/i).length,
    ).toBeGreaterThan(0);
    expect(
      window.sessionStorage.getItem("syncai.publicDecisionCases.v2.oil-gas"),
    ).toContain("The evidence plan is the highest-value governed next action.");
    expect(
      window.sessionStorage.getItem(
        "syncai.publicDecisionCases.v2.manufacturing",
      ),
    ).toContain("CR-01 primary crusher");
  });

  it("each intent pill loads its mapped seed, never P-101", () => {
    const caseNames: string[] = [];
    for (const intent of PUBLIC_ASK_INTENTS) {
      window.sessionStorage.clear();
      const { unmount } = renderWorkspace();
      fireEvent.click(screen.getByRole("button", { name: intent.label }));
      expect(screen.getByText(intent.question)).toBeTruthy();
      expect(screen.getByTestId("recommendation-turn")).toBeTruthy();
      expect(
        screen.getByText("Recommendation · not authorization"),
      ).toBeTruthy();
      const caseName =
        screen.getByTestId("first-paint-header-center").textContent ?? "";
      expect(caseName.trim()).not.toBe("");
      expect(caseName).not.toMatch(/P-101/);
      expect(caseName).not.toMatch(/seal inspection/i);
      expect(createFirstPaintSeed(intent.seedIndex).asset).not.toMatch(/P-101/);
      caseNames.push(caseName.trim());
      unmount();
    }
    expect(new Set(caseNames).size).toBe(PUBLIC_ASK_INTENTS.length);
    expect(FIRST_PAINT_QUESTIONS[5]).toBe(
      "Should we repair, redesign, or replace this asset?",
    );
  });

  it("New ask opens a new empty Bolt ask", async () => {
    renderWorkspace();
    loadSample();
    fireEvent.click(screen.getByRole("button", { name: "New ask" }));
    expect(await screen.findByTestId("first-paint-empty")).toBeTruthy();
    expect(screen.queryByTestId("recommendation-turn")).toBeNull();
    expect(screen.getByPlaceholderText(ASK_PLACEHOLDER)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try a sample" })).toBeNull();
    expect(screen.queryByRole("button", { name: "View record" })).toBeNull();
  });
});

function renderOrgWorkspace(entry = "/org-chat") {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/org-chat" element={<DecisionCaseWorkspacePage />} />
        <Route
          path="/org-chat/:caseId"
          element={<DecisionCaseWorkspacePage />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("DecisionCaseWorkspacePage — org session does not default to demo", () => {
  beforeEach(() => {
    const storage = new Map<string, string>();
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
        removeItem: (key: string) => storage.delete(key),
        clear: () => storage.clear(),
      },
    });
    window.sessionStorage.clear();
    authState.user = { id: "org-user-1" };
  });

  it("does not auto-select a seed case when a signed-in org opens chat", () => {
    window.localStorage.setItem(
      "syncai.decisionCases.v2",
      JSON.stringify(createSeedDecisionCases()),
    );
    window.sessionStorage.setItem(
      "syncai.publicDecisionCases.v2.oil-gas",
      JSON.stringify([createFirstPaintSeed(0)]),
    );

    renderOrgWorkspace();

    expect(screen.getByTestId("first-paint-empty")).toBeTruthy();
    expect(screen.queryByTestId("recommendation-turn")).toBeNull();
    expect(screen.queryByText(/P-101/)).toBeNull();
    expect(screen.queryByText(/CR-01 primary crusher/i)).toBeNull();
    expect(screen.queryByText(/Fort McMurray/i)).toBeNull();
    expect(screen.queryByText(/North Ridge Energy/i)).toBeNull();
    expect(screen.queryByText(/DC-1048/)).toBeNull();
  });

  it("signed-in /workspace does not restore a leftover public seed as the active case", () => {
    window.sessionStorage.setItem(
      "syncai.publicDecisionCases.v2.oil-gas",
      JSON.stringify([createFirstPaintSeed(0)]),
    );

    renderWorkspace();

    expect(screen.getByTestId("first-paint-empty")).toBeTruthy();
    expect(screen.queryByTestId("recommendation-turn")).toBeNull();
    expect(screen.queryByText(/CR-01 primary crusher/i)).toBeNull();
    expect(screen.queryByText(/P-101/)).toBeNull();
    expect(screen.queryByText(/Fort McMurray/i)).toBeNull();
  });
});
