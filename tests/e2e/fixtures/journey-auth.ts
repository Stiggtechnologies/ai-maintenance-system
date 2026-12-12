import { expect, type Page } from "@playwright/test";

export const ADMIN = { email: "admin@syncai.ca", password: "Admin123!@#", name: "Avery Cole" }; // admin, same tenant

export function assertLocalBackend() {
  const backend = new URL(process.env.E2E_SUPABASE_URL ?? "http://127.0.0.1:54321");
  expect(["localhost", "127.0.0.1", "[::1]"]).toContain(backend.hostname);
}

export async function signIn(page: Page, who: { email: string; password: string }, navigate = true) {
  if (navigate && !new URL(page.url()).pathname.startsWith("/signin")) await page.goto("/signin");
  const email = page.getByRole("textbox", { name: /work email/i });
  await expect(email).toBeVisible({ timeout: 20_000 });
  await email.fill(who.email);
  await page.locator('input[type="password"]').fill(who.password);
  await page.getByRole("button", { name: /access syncai/i }).click();
  await expect(page).not.toHaveURL(/\/signin/, { timeout: 30_000 });
}
