import type { EmailOtpType } from "@supabase/supabase-js";

/**
 * OTP types accepted on the public /auth/confirm page.
 * These match the `type` query Supabase puts on invite, recovery, signup,
 * magic-link, and email-change messages when the template uses `token_hash`.
 */
const AUTH_CONFIRM_TYPES = [
  "invite",
  "recovery",
  "signup",
  "magiclink",
  "email_change",
] as const satisfies readonly EmailOtpType[];

export type AuthConfirmType = (typeof AUTH_CONFIRM_TYPES)[number];

export interface AuthConfirmRequest {
  tokenHash: string;
  type: AuthConfirmType;
}

const PASSWORD_SETUP_TYPES = new Set<AuthConfirmType>(["invite", "recovery"]);

export function isAuthConfirmType(
  value: string | null,
): value is AuthConfirmType {
  return AUTH_CONFIRM_TYPES.some((type) => type === value);
}

/** Read the single-use link. Missing or unexpected values stay unverified. */
export function readAuthConfirmRequest(
  search: string,
): AuthConfirmRequest | null {
  const params = new URLSearchParams(search);
  const tokenHash = params.get("token_hash")?.trim() ?? "";
  const type = params.get("type");
  if (!tokenHash || !isAuthConfirmType(type)) return null;
  return { tokenHash, type };
}

/**
 * Invite and recovery still need a password. Other confirmed links open the app.
 * The password step is the existing `/signin?mode=recovery` flow.
 */
export function destinationAfterAuthConfirm(type: AuthConfirmType): string {
  return PASSWORD_SETUP_TYPES.has(type) ? "/signin?mode=recovery" : "/";
}

export const authConfirmNavigation = {
  assign(path: string) {
    window.location.assign(path);
  },
};
