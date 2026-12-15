import { act, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { recordSecurityEvent } from "../lib/securityEvents";
import { AuthProvider, useAuth } from "./AuthProvider";

const backend = vi.hoisted(() => ({
  subscribe: vi.fn(), read: vi.fn(), unsubscribe: vi.fn(),
}));
vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: { onAuthStateChange: backend.subscribe },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: backend.read }) }) }),
  },
}));
vi.mock("../lib/securityEvents", () => ({ recordSecurityEvent: vi.fn() }));

function CurrentUser() {
  const { user, profile } = useAuth();
  return <output>{user?.id ?? "signed out"} / {profile?.full_name ?? "no profile"}</output>;
}

it("releases the auth callback before fetching a profile and ignores a reply after sign-out", async () => {
  let publish!: (event: AuthChangeEvent, session: Session | null) => unknown;
  let finish!: (value: unknown) => void;
  backend.subscribe.mockImplementation(callback => {
    publish = callback;
    return { data: { subscription: { unsubscribe: backend.unsubscribe } } };
  });
  backend.read.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const view = render(<AuthProvider><CurrentUser /></AuthProvider>);
  act(() => {
    expect(publish("INITIAL_SESSION", { user: { id: "test-user" } } as Session)).toBeUndefined();
    expect(backend.read).not.toHaveBeenCalled();
  });
  await waitFor(() => expect(backend.read).toHaveBeenCalledTimes(1));
  act(() => { publish("SIGNED_OUT", null); });
  await act(async () => { finish({ data: { full_name: "Previous user" }, error: null }); });
  expect(screen.getByText("signed out / no profile")).toBeVisible();
  view.unmount();
  expect(backend.unsubscribe).toHaveBeenCalledOnce();
});

it("records sign-in even when another event replaces an unfinished profile read", async () => {
  let publish!: (event: AuthChangeEvent, session: Session) => void;
  backend.subscribe.mockImplementation(callback => {
    publish = callback;
    return { data: { subscription: { unsubscribe: backend.unsubscribe } } };
  });
  backend.read.mockImplementation(() => new Promise(() => {}));
  const session = { user: { id: "current-user" } } as Session;
  const view = render(<AuthProvider><CurrentUser /></AuthProvider>);
  act(() => {
    publish("SIGNED_IN", session);
    publish("TOKEN_REFRESHED", session);
    expect(recordSecurityEvent).not.toHaveBeenCalled();
  });
  await waitFor(() => expect(recordSecurityEvent).toHaveBeenCalledWith("sign_in", "Signed in"));
  view.unmount();
});
