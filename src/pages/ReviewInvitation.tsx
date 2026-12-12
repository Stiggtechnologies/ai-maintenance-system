import { useEffect, useRef, useState } from "react";
import { hasWorkspaceMembership } from "../lib/auth";
import { supabase } from "../lib/supabase";

export function ReviewInvitation({ tokenHash, returnTo }: { tokenHash: string; returnTo: string }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const confirmedUser = useRef<string | null>(null);
  useEffect(() => {
    // Keep the one-time invitation out of browser history after the page opens.
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  }, []);

  async function accept() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      if (data.session && data.session.user.id !== confirmedUser.current) {
        setMessage("This browser is already signed in. Open the invitation from your email in a private window to use the invited account.");
        return;
      }
      if (!confirmedUser.current) {
        const result = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "invite" });
        if (result.error || !result.data.session) {
          setMessage("This invitation could not be verified. Reopen the latest invitation email or ask the sender for a new link.");
          return;
        }
        confirmedUser.current = result.data.session.user.id;
      }
      if (!await hasWorkspaceMembership(confirmedUser.current)) {
        setMessage("Your email is verified. Workspace access is still pending. Try again or contact the sender.");
        return;
      }
      window.location.assign(returnTo);
    } catch {
      setMessage("SyncAI could not complete the check. Please try again.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-lg space-y-4 p-8">
      <h1 className="text-2xl font-semibold">Review a case in SyncAI</h1>
      <p>Accept the invitation to open the case shared with your email address.</p>
      <button className="rounded-md bg-teal-500 px-4 py-2 font-medium text-slate-950" disabled={busy} onClick={() => void accept()}>
        {busy ? "Checking access…" : confirmedUser.current ? "Check workspace access" : "Accept invitation"}
      </button>
      {message && <p role="status">{message}</p>}
    </main>
  );
}
