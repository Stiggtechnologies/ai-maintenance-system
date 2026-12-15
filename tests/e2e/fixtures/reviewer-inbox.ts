// Identity setup only. The product sends the invitation to the local testing mailbox.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export async function createDisposableReviewAdministrator() {
  if (process.env.GITHUB_ACTIONS !== "true") throw new Error("Requires the disposable Actions mail fixture");
  const local = "http://127.0.0.1:54321";
  const settings = execFileSync("supabase", ["status", "-o", "env"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const setting = (name: string) => settings.match(new RegExp("^" + name + '="([^"]+)"$', "m"))?.[1];
  const key = setting("SERVICE_ROLE_KEY");
  if (setting("API_URL") !== local || !key) throw new Error("Disposable local Auth fixture is unavailable");
  const client = createClient(local, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const email = "journey-admin-" + randomUUID() + "@example.invalid";
  const password = randomUUID() + "aA1!";
  const created = await client.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) throw new Error("Could not create disposable reviewer");
  const profile = await client.from("user_profiles").upsert({
    id: created.data.user.id, organization_id: "11111111-1111-1111-1111-111111111111",
    role: "admin", email, full_name: "Journey test reviewer",
  });
  if (profile.error) throw new Error("Could not prepare the disposable reviewer profile");
  return { email, password };
}

async function readLocalMailLink(email: string) {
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
  return url;
}

export async function readSignupConfirmationLink(email: string) {
  const url = await readLocalMailLink(email);
  if (!url) return null;
  if (!["http://127.0.0.1:54321", "http://localhost:54321"].includes(url.origin) ||
      url.pathname !== "/auth/v1/verify" || url.searchParams.get("type") !== "signup") {
    throw new Error("Unexpected disposable signup confirmation destination");
  }
  return url.href;
}

export async function readReviewerLink(email: string) {
  const url = await readLocalMailLink(email);
  if (!url) return null;
  if (url.origin !== "http://localhost:5173" || url.pathname !== "/signin" ||
      !new URLSearchParams(url.hash.slice(1)).get("review_invite")) throw new Error("Invitation email has an unexpected local destination");
  return url.href;
}
