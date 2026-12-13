import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { submitPilotIntake } from "../../services/pilotIntake";
import { PublicAskEmpty } from "./PublicAskEmpty";

vi.mock("../../services/pilotIntake", () => ({
  submitPilotIntake: vi.fn().mockResolvedValue({ id: "lead-1" }),
}));

describe("PublicAskEmpty", () => {
  beforeEach(() => vi.mocked(submitPilotIntake).mockClear());

  it("carries acquisition context to the first decision and examples without forwarding secrets", () => {
    render(
      <PublicAskEmpty
        askBar={<div>ask-slot</div>}
        onSelectIntent={vi.fn()}
        search="?industry=mining&source=website&campaign=launch&utm_source=partner&token=secret&returnTo=https://unsafe.invalid"
      />,
    );
    const first = screen.getByRole("link", {
      name: /Start your first decision/,
    });
    const params = new URL(
      first.getAttribute("href")!,
      "https://syncai.invalid",
    ).searchParams;
    expect(params.get("industry")).toBe("mining");
    expect(params.get("utm_source")).toBe("partner");
    for (const link of screen.getAllByTestId("capability-showcase-link")) {
      expect(link.getAttribute("href")).toContain("industry=mining");
      expect(link.getAttribute("href")).toContain("utm_source=partner");
      expect(link.getAttribute("href")).not.toMatch(/secret|returnTo/);
    }
  });
  it("renders a credible offer, live product entry, and five intent pills", () => {
    const onSelectIntent = vi.fn();
    render(
      <PublicAskEmpty
        askBar={<div>ask-slot</div>}
        onSelectIntent={onSelectIntent}
      />,
    );
    expect(
      screen.getByRole("heading", { name: /defensible engineering decisions/ }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Start your first decision/ }),
    ).toHaveAttribute("href", "/get-started");
    expect(screen.queryByText("pro")).toBeNull();
    expect(screen.getByText(/defensible engineering decisions/i)).toBeTruthy();
    expect(screen.getByText("US$35,000")).toBeTruthy();
    expect(document.querySelector(".bolt-sales-hero")).not.toHaveTextContent(
      "US$35,000",
    );
    expect(
      screen.getByRole("region", { name: "Optional expert support" }),
    ).toHaveTextContent("US$35,000");
    expect(screen.getByText("Illustrative product paths")).toBeTruthy();
    expect(screen.getByText("Human approval required")).toBeTruthy();
    expect(screen.getByText("6–8 weeks")).toBeTruthy();
    expect(screen.getByText("ask-slot")).toBeTruthy();
    expect(
      screen.getAllByTestId("hero-intent-pill").map((item) => item.textContent),
    ).toEqual(["Compare", "Troubleshoot", "Health", "Learn", "Fact Check"]);
    expect(
      screen
        .getAllByTestId("capability-showcase-link")
        .map((item) => item.getAttribute("href")),
    ).toEqual([
      "/capabilities/compare",
      "/capabilities/troubleshoot",
      "/capabilities/health",
      "/capabilities/learn",
      "/capabilities/fact-check",
    ]);
    expect(
      screen.getByRole("link", { name: /Optional assessment/i }),
    ).toHaveAttribute("href", "/setup");
    expect(screen.getByRole("link", { name: /Sign in/ })).toHaveAttribute(
      "href",
      "/signin?returnTo=%2F",
    );
    expect(
      screen
        .getAllByTestId("ask-intent-pill")
        .map((item) => item.querySelector("strong")?.textContent),
    ).toEqual(["Compare", "Troubleshoot", "Health", "Learn", "Fact Check"]);
    fireEvent.click(screen.getByRole("button", { name: "Explore Health" }));
    expect(onSelectIntent).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "health",
        module: "Run-or-intervene decision",
        recordTab: "decision",
        seedIndex: 1,
      }),
    );
  });

  it("opens the governed assessment request form from Request scope", () => {
    render(
      <PublicAskEmpty askBar={<div>ask-slot</div>} onSelectIntent={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Request scope" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(
      screen.getByRole("heading", {
        name: /where reliability is getting expensive/i,
      }),
    ).toBeTruthy();
    expect(screen.getByLabelText("Work email")).toBeTruthy();
    expect(
      screen.getByText(/do not include confidential operating data/i),
    ).toBeTruthy();
  });

  it("uses dark appearance despite legacy light preferences without changing other settings", () => {
    window.localStorage.setItem("syncai-public-theme", "light");
    window.localStorage.setItem("admin-theme", "light");
    render(
      <PublicAskEmpty askBar={<div>ask-slot</div>} onSelectIntent={vi.fn()} />,
    );
    expect(screen.getByTestId("first-paint-empty").dataset.theme).toBe("dark");
    expect(screen.queryByRole("button", { name: /Use .* mode/ })).toBeNull();
    expect(window.localStorage.getItem("admin-theme")).toBe("light");
  });

  it("keeps the form and offers a direct contact when receipt is uncertain", async () => {
    vi.mocked(submitPilotIntake).mockRejectedValueOnce(new Error("transport failure"));
    render(<PublicAskEmpty askBar={<div />} onSelectIntent={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Request scope" }));
    const name = screen.getByLabelText("Full name");
    fireEvent.change(name, { target: { value: "Dana Singh" } });
    fireEvent.submit(name.closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("couldn’t confirm receipt");
    expect(name).toHaveValue("Dana Singh");
    expect(screen.queryByText("Request received")).toBeNull();
    expect(screen.getByRole("link", { name: "email Orville Davis" }).getAttribute("href")).toMatch(/^mailto:oadavis@syncai\.ca\?/);
    fireEvent.submit(name.closest("form")!);
    expect(await screen.findByText("Request received")).toBeVisible();
    expect(submitPilotIntake).toHaveBeenCalledTimes(2);
    const [first, retry] = vi.mocked(submitPilotIntake).mock.calls;
    expect(first[1]).toMatch(/^[a-f0-9-]{36}$/);
    expect(retry[1]).toBe(first[1]);
  });

  it("submits the minimum buyer context through the existing intake contract", async () => {
    render(
      <PublicAskEmpty askBar={<div>ask-slot</div>} onSelectIntent={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Request scope" }));
    fireEvent.change(screen.getByLabelText("Full name"), {
      target: { value: "Dana Singh" },
    });
    fireEvent.change(screen.getByLabelText("Work email"), {
      target: { value: "dana@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Company"), {
      target: { value: "North Plant" },
    });
    fireEvent.change(screen.getByLabelText("Asset or system scope"), {
      target: { value: "Process pumps" },
    });
    fireEvent.change(
      screen.getByLabelText("What reliability problem matters most?"),
      { target: { value: "Repeat seal failures" } },
    );
    fireEvent.click(
      screen.getByRole("button", { name: /request assessment/i }),
    );

    await waitFor(() => expect(submitPilotIntake).toHaveBeenCalledOnce());
    expect(submitPilotIntake).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Dana Singh",
        company: "North Plant",
        assetScope: "Process pumps",
        primaryPain: "Repeat seal failures",
        commercialModel:
          "Reliability Intelligence Assessment - Standard - US$35,000",
      }),
      expect.any(String),
    );
    expect(
      await screen.findByRole("heading", {
        name: /scope the right first decision/i,
      }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Arrange a meeting with Orville" }))
      .toHaveAttribute("href", "https://syncai.ca/contact#book");
  });
});

describe("assessment intake keyboard focus", () => {
  it("contains reverse tab and returns focus after Escape across repeated openings", () => {
    render(
      <PublicAskEmpty askBar={<div>ask-slot</div>} onSelectIntent={vi.fn()} />,
    );
    const trigger = screen.getByRole("button", { name: "Request scope" });
    for (let i = 0; i < 3; i++) {
      trigger.focus();
      fireEvent.click(trigger);
      expect(screen.getByLabelText("Full name")).toHaveFocus();
      const close = screen.getByRole("button", { name: "Close" });
      close.focus();
      fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
      expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(
        true,
      );
      expect(close).not.toHaveFocus();
      fireEvent.keyDown(document.activeElement!, { key: "Escape" });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(trigger).toHaveFocus();
    }
  });
});
