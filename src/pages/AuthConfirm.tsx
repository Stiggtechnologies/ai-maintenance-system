import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { BrandWordmark } from "../components/BrandWordmark";
import {
  authConfirmNavigation,
  destinationAfterAuthConfirm,
  readAuthConfirmRequest,
  type AuthConfirmRequest,
} from "../lib/auth-confirm";
import { supabase } from "../lib/supabase";

const INVALID_LINK_MESSAGE = "Contact your administrator for a new link.";

const UNREACHABLE_MESSAGE =
  "SyncAI could not reach the sign-in service. Try again, or contact your administrator.";

/**
 * Public landing page for Supabase email links that carry `token_hash`.
 *
 * Verification waits for a button press. A mail scanner that only fetches the
 * URL must not consume the single-use token. The click-before-verify pattern
 * follows the case-review invitation page on draft PR #783, with wording for
 * any SyncAI invite or recovery link rather than a case reviewer.
 */
export function AuthConfirm() {
  const location = useLocation();
  const request = useMemo(
    () => readAuthConfirmRequest(location.search),
    [location.search],
  );
  const [phase, setPhase] = useState<"ready" | "busy" | "invalid">(
    request ? "ready" : "invalid",
  );
  const [notice, setNotice] = useState("");
  const inFlight = useRef(false);

  useEffect(() => {
    if (phase !== "invalid") return;
    const url = new URL(window.location.href);
    if (!url.search) return;
    url.search = "";
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.hash}`,
    );
  }, [phase]);

  async function confirm(current: AuthConfirmRequest) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPhase("busy");
    setNotice("");
    try {
      const result = await supabase.auth.verifyOtp({
        token_hash: current.tokenHash,
        type: current.type,
      });
      if (result.error || !result.data?.session) {
        setPhase("invalid");
        return;
      }
      authConfirmNavigation.assign(destinationAfterAuthConfirm(current.type));
    } catch {
      setNotice(UNREACHABLE_MESSAGE);
      setPhase("ready");
    } finally {
      inFlight.current = false;
    }
  }

  const invite = request?.type === "invite";
  const heading = invite
    ? "You've been invited to SyncAI"
    : "Confirm your SyncAI link";
  const detail = invite
    ? "Accept the invitation to continue. You will set a password for your SyncAI account. The link is checked only after you press the button."
    : "Continue to verify this email link and open SyncAI. The link is checked only after you press the button.";
  const action = invite ? "Accept invitation" : "Continue";

  return (
    <main className="flex min-h-screen items-center justify-center bg-overlook-void px-4 py-10">
      <section className="border-overlook-rule bg-overlook-deep w-full max-w-md rounded-2xl border p-8 shadow-2xl">
        <BrandWordmark className="h-8" />
        <p className="text-signal-cyan mt-6 text-xs font-semibold tracking-[0.16em] uppercase">
          Secure link
        </p>
        <h1 className="text-overlook-paper mt-3 text-2xl font-semibold tracking-normal">
          {phase === "invalid"
            ? "This link is invalid or has expired"
            : heading}
        </h1>
        <p
          role={phase === "invalid" ? "alert" : undefined}
          className={
            phase === "invalid"
              ? "mt-3 text-sm leading-relaxed text-red-400"
              : "text-overlook-mist mt-3 text-sm leading-relaxed"
          }
        >
          {phase === "invalid" ? INVALID_LINK_MESSAGE : detail}
        </p>
        {request && phase !== "invalid" && (
          <button
            type="button"
            className="mt-6 w-full rounded-lg bg-teal-400 px-4 py-3 font-semibold tracking-wide text-slate-950 transition-colors hover:bg-teal-300 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={phase === "busy"}
            onClick={() => void confirm(request)}
          >
            {phase === "busy" ? "Confirming…" : action}
          </button>
        )}
        {phase !== "invalid" && notice && (
          <p role="alert" className="mt-4 text-sm leading-relaxed text-red-400">
            {notice}
          </p>
        )}
      </section>
    </main>
  );
}
