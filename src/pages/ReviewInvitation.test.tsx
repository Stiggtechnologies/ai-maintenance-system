import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ReviewInvitation } from "./ReviewInvitation";

const deps = vi.hoisted(() => ({
  getSession: vi.fn(), verifyOtp: vi.fn(), hasWorkspaceMembership: vi.fn(),
}));
vi.mock("../lib/supabase", () => ({ supabase: { auth: deps } }));
vi.mock("../lib/auth", () => ({ hasWorkspaceMembership: deps.hasWorkspaceMembership }));

beforeEach(() => {
  vi.resetAllMocks();
  deps.getSession.mockResolvedValue({ data: { session: null } });
});

it("opens without redeeming the invitation and removes it from the address bar", () => {
  window.history.replaceState(null, "", "/signin?returnTo=%2Fget-started#review_invite=example");
  render(<ReviewInvitation tokenHash="example" returnTo="/get-started" />);
  expect(window.location.hash).toBe("");
  expect(window.location.search).toContain("returnTo=");
  expect(deps.verifyOtp).not.toHaveBeenCalled();
});

it("keeps an existing signed-in account when the invitation is opened", async () => {
  deps.getSession.mockResolvedValue({ data: { session: { user: { id: "existing" } } } });
  render(<ReviewInvitation tokenHash="example" returnTo="/get-started" />);
  fireEvent.click(screen.getByRole("button", { name: "Accept invitation" }));
  await screen.findByText(/already signed in/);
  expect(deps.verifyOtp).not.toHaveBeenCalled();
});

it("rechecks workspace membership without redeeming the invitation twice", async () => {
  const session = { user: { id: "reviewer" } };
  deps.verifyOtp.mockResolvedValue({ data: { session } });
  deps.hasWorkspaceMembership.mockResolvedValue(false);
  render(<ReviewInvitation tokenHash="example" returnTo="/get-started" />);
  fireEvent.click(screen.getByRole("button", { name: "Accept invitation" }));
  await screen.findByText(/Workspace access is still pending/);
  deps.getSession.mockResolvedValue({ data: { session } });
  fireEvent.click(screen.getByRole("button", { name: "Check workspace access" }));
  await waitFor(() => expect(deps.hasWorkspaceMembership).toHaveBeenCalledTimes(2));
  expect(deps.verifyOtp).toHaveBeenCalledExactlyOnceWith({ type: "invite", token_hash: "example" });
});

it("reports an expired invitation without opening the workspace", async () => {
  deps.verifyOtp.mockResolvedValue({ error: { message: "expired" }, data: { session: null } });
  render(<ReviewInvitation tokenHash="example" returnTo="/get-started" />);
  fireEvent.click(screen.getByRole("button", { name: "Accept invitation" }));
  await screen.findByText(/could not be verified/);
  expect(deps.hasWorkspaceMembership).not.toHaveBeenCalled();
});
