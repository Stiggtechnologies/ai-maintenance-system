// Emulate a TOTP authenticator for a freshly created disposable identity.
// Keep the enrollment secret inside the local browser and out of test artifacts.
import { expect, type Page } from "@playwright/test";

export async function activateDisposableAuthenticator(page: Page) {
  if (process.env.GITHUB_ACTIONS !== "true" || new URL(page.url()).origin !== "http://localhost:5173") {
    throw new Error("Requires the disposable browser fixture");
  }
  await page.goto("/settings");
  await page.getByRole("button", { name: "Security", exact: true }).click();
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const code = await page.getByText("Can't scan? Enter this secret manually:", { exact: true })
    .locator("..").locator("code").evaluate(async (element) => {
      const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
      const symbols = (element.textContent ?? "").trim().toUpperCase().replace(/=+$/, "");
      if (!/^[A-Z2-7]+$/.test(symbols)) throw new Error("Invalid test authenticator enrollment");
      const bits = Array.from(symbols, symbol => alphabet.indexOf(symbol).toString(2).padStart(5, "0")).join("");
      const bytes = Uint8Array.from(bits.match(/.{8}/g) ?? [], byte => parseInt(byte, 2));
      const key = await crypto.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
      const counter = new DataView(new ArrayBuffer(8));
      counter.setBigUint64(0, BigInt(Math.floor(Date.now() / 30_000)));
      const digest = new DataView(await crypto.subtle.sign("HMAC", key, counter.buffer));
      const offset = digest.getUint8(digest.byteLength - 1) & 15;
      return String((digest.getUint32(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
    });
  await page.getByRole("textbox", { name: "Verification code" }).fill(code);
  await page.getByRole("button", { name: "Activate", exact: true }).click();
  await expect(page.getByText("Multi-factor authentication is now active on your account.")).toBeVisible();
}
