import { type Page, expect } from "@playwright/test";

// Test-only account seeded into the throwaway e2e database by playwright.config.ts. Not a real credential.
export const E2E_USERNAME = "e2e-handler";
export const E2E_PASSWORD = "e2e-password-123";

export async function logIn(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/admin\//);
}
