import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { readFileSync } from "node:fs";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authConfirmNavigation } from "../lib/auth-confirm";
import { AuthConfirm } from "./AuthConfirm";

const verifyOtp = vi.hoisted(() => vi.fn());

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      verifyOtp,
    },
  },
}));

function renderConfirm(search: string) {
  window.history.replaceState(null, "", `/auth/confirm${search}`);
  return render(
    <MemoryRouter initialEntries={[`/auth/confirm${search}`]}>
      <Routes>
        <Route path="/auth/confirm" element={<AuthConfirm />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("AuthConfirm", () => {
  beforeEach(() => {
    verifyOtp.mockReset();
    vi.restoreAllMocks();
  });

  it("shows the invite card and does not verify until Accept invitation is pressed", async () => {
    const assign = vi
      .spyOn(authConfirmNavigation, "assign")
      .mockImplementation(() => undefined);
    verifyOtp.mockResolvedValue({
      data: { session: { user: { id: "invited-user" } } },
      error: null,
    });

    renderConfirm("?token_hash=hashed-token&type=invite");

    expect(
      screen.getByRole("heading", { name: "You've been invited to SyncAI" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Accept invitation" }),
    ).toBeEnabled();
    expect(verifyOtp).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Accept invitation" }));

    await waitFor(() =>
      expect(verifyOtp).toHaveBeenCalledExactlyOnceWith({
        token_hash: "hashed-token",
        type: "invite",
      }),
    );
    expect(assign).toHaveBeenCalledExactlyOnceWith("/signin?mode=recovery");
  });

  it.each([
    ["recovery", "/signin?mode=recovery"],
    ["signup", "/"],
    ["magiclink", "/"],
    ["email_change", "/"],
  ] as const)(
    "uses generic wording for %s and continues to %s",
    async (type, destination) => {
      const assign = vi
        .spyOn(authConfirmNavigation, "assign")
        .mockImplementation(() => undefined);
      verifyOtp.mockResolvedValue({
        data: { session: { user: { id: "confirmed-user" } } },
        error: null,
      });

      renderConfirm(`?token_hash=hashed-token&type=${type}`);

      expect(
        screen.getByRole("heading", { name: "Confirm your SyncAI link" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("heading", {
          name: "You've been invited to SyncAI",
        }),
      ).not.toBeInTheDocument();
      expect(verifyOtp).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "Continue" }));

      await waitFor(() =>
        expect(verifyOtp).toHaveBeenCalledExactlyOnceWith({
          token_hash: "hashed-token",
          type,
        }),
      );
      expect(assign).toHaveBeenCalledExactlyOnceWith(destination);
    },
  );

  it("ignores a second click while verification is in flight", async () => {
    const assign = vi
      .spyOn(authConfirmNavigation, "assign")
      .mockImplementation(() => undefined);
    let finish: (value: unknown) => void = () => undefined;
    verifyOtp.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    renderConfirm("?token_hash=hashed-token&type=invite");

    const button = screen.getByRole("button", { name: "Accept invitation" });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(verifyOtp).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Confirming…" })).toBeDisabled();
    finish({
      data: { session: { user: { id: "invited-user" } } },
      error: null,
    });
    await waitFor(() =>
      expect(assign).toHaveBeenCalledExactlyOnceWith("/signin?mode=recovery"),
    );
  });

  it("keeps the button when the sign-in service cannot be reached", async () => {
    const assign = vi
      .spyOn(authConfirmNavigation, "assign")
      .mockImplementation(() => undefined);
    verifyOtp.mockRejectedValue(new Error("network down"));

    renderConfirm("?token_hash=hashed-token&type=invite");
    fireEvent.click(screen.getByRole("button", { name: "Accept invitation" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /contact your administrator/i,
    );
    expect(
      screen.getByRole("button", { name: "Accept invitation" }),
    ).toBeEnabled();
    expect(assign).not.toHaveBeenCalled();
  });

  it("shows an administrator message for an expired or invalid link", async () => {
    const assign = vi
      .spyOn(authConfirmNavigation, "assign")
      .mockImplementation(() => undefined);
    verifyOtp.mockResolvedValue({
      data: { session: null },
      error: { message: "Email link is invalid or has expired" },
    });

    renderConfirm("?token_hash=used-token&type=recovery");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(
      await screen.findByRole("heading", {
        name: "This link is invalid or has expired",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Contact your administrator",
    );
    expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();
    expect(assign).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
  });

  it("does not call verify when the query is missing or the type is not allowed", () => {
    renderConfirm("?token_hash=&type=invite");
    expect(
      screen.getByRole("heading", {
        name: "This link is invalid or has expired",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      /contact your administrator/i,
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(verifyOtp).not.toHaveBeenCalled();
    cleanup();

    renderConfirm("?token_hash=hashed-token&type=email");
    expect(
      screen.getByRole("heading", {
        name: "This link is invalid or has expired",
      }),
    ).toBeInTheDocument();
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("is a public route and is excluded from automatic session detection", () => {
    const app = readFileSync("src/App.tsx", "utf8");
    const client = readFileSync("src/lib/supabase.ts", "utf8");
    expect(app).toContain('path="/auth/confirm"');
    expect(client).toContain('window.location.pathname !== "/auth/confirm"');
    expect(client).toContain('window.location.pathname !== "/auth/callback/azure"');
  });
});
