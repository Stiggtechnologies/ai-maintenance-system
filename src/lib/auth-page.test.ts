import { describe, expect, it } from "vitest";
import {
  initialAuthPage,
  pageAfterWorkspaceAuthorization,
  type AuthPage,
} from "./auth-page";

describe("public auth page state", () => {
  it.each([
    "signin",
    "signup",
    "enterprise",
    "privacy",
    "terms",
    "security",
  ] as const)("opens the requested %s surface", (page) => {
    expect(initialAuthPage(`?view=${page}`)).toBe(page);
  });

  it.each([
    "signin",
    "signup",
    "enterprise",
    "privacy",
    "terms",
    "security",
  ] as const)(
    "preserves %s when Supabase reports no authorized workspace session",
    (page) => {
      expect(pageAfterWorkspaceAuthorization(page, false)).toBe(page);
    },
  );

  it("demotes a private app page when workspace authorization is lost", () => {
    expect(pageAfterWorkspaceAuthorization("app", false)).toBe("demo");
  });

  it("keeps the original signup continuation after confirmation signs in another tab", () => {
    expect(pageAfterWorkspaceAuthorization("signup", true)).toBe("signup");
  });

  it.each<AuthPage>([
    "demo",
    "signin",
    "enterprise",
    "security",
    "privacy",
    "terms",
  ])("promotes %s after canonical workspace authorization", (page) => {
    expect(pageAfterWorkspaceAuthorization(page, true)).toBe("app");
  });
});
