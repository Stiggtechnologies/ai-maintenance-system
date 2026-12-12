// Recipient-side acceptance on the disposable CI stack. The sender's AAL2 UI
// is covered separately. All mail is captured by the local testing mailbox.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export async function stageReviewerInvitation(caseId: string) {
  if (process.env.GITHUB_ACTIONS !== "true") throw new Error("Requires the disposable Actions mail fixture");
  const local = "http://127.0.0.1:54321";
  const settings = execFileSync("supabase", ["status", "-o", "env"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const setting = (name: string) => settings.match(new RegExp("^" + name + '="([^"]+)"$', "m"))?.[1];
  const key = setting("SERVICE_ROLE_KEY");
  if (setting("API_URL") !== local || !key) throw new Error("Disposable local Auth fixture is unavailable");
  const client = createClient(local, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const email = "reviewer-" + randomUUID() + "@example.invalid";
  const redirect = new URL("http://localhost:5173/signin");
  redirect.searchParams.set("returnTo", "/get-started?case=" + caseId + "&view=evaluation");
  const admin = await client.from("user_profiles").select("id,organization_id").eq("email", "admin@syncai.ca").single();
  if (admin.error || !admin.data) throw new Error("Synthetic administrator missing");
  const invited = await client.auth.admin.inviteUserByEmail(email, {
    data: { full_name: "Synthetic reviewer", syncai_invitation: "decision_case" }, redirectTo: redirect.href,
  });
  if (invited.error || !invited.data.user) throw new Error("Local Auth refused the synthetic reviewer invitation");
  const registered = await client.rpc("register_decision_case_invitation", {
    p_actor_id: admin.data.id, p_organization_id: admin.data.organization_id, p_case_id: caseId,
    p_invited_user_id: invited.data.user.id, p_email: email, p_name: "Synthetic reviewer",
    p_delivery_status: "submitted", p_detail: "Submitted to the disposable local mail provider.",
  });
  if (registered.error || registered.data?.status !== "submitted") throw new Error("Reviewer registration did not return a submitted receipt");
  return email;
}

export async function readReviewerLink(email: string) {
  const mailbox = "http://127.0.0.1:54324/api/v1";
  const index = await fetch(mailbox + "/messages");
  if (!index.ok) throw new Error("Local test mailbox unavailable");
  const { messages } = await index.json() as { messages: { ID: string; To: { Address: string }[] }[] };
  const message = messages.find(entry => entry.To.some(recipient => recipient.Address === email));
  if (!message) return null;
  const response = await fetch(mailbox + "/message/" + encodeURIComponent(message.ID));
  if (!response.ok) throw new Error("Synthetic invitation email unavailable");
  const { HTML } = await response.json() as { HTML: string };
  const href = HTML.match(/href="([^"]+)"/i)?.[1];
  if (!href) throw new Error("Invitation email contained no review link");
  const url = new URL(href.replaceAll("&amp;", "&"));
  if (url.origin !== "http://localhost:5173" || url.pathname !== "/signin" ||
      !new URLSearchParams(url.hash.slice(1)).get("review_invite")) throw new Error("Invitation email has an unexpected local destination");
  return url.href;
}
