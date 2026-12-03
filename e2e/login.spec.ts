import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";
import { E2E_PASSWORD, E2E_USERNAME, logIn } from "./helpers";

/**
 * Login, demo workspaces and logout. Every demo start counts towards the demo cap (5 per IP per hour, and all e2e
 * requests come from the same IP), so this file starts exactly 4 demos: keep the whole e2e run at 5 or fewer.
 */

async function startDemo(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/admin\//);
}

test.describe("login", () => {
  test("the owner account logs in and out", async ({ page }) => {
    await logIn(page, E2E_USERNAME, E2E_PASSWORD);
    await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Log out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto("/admin/students");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("a wrong password shows an error and stays on /login", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Username").fill(E2E_USERNAME);
    await page.getByLabel("Password").fill("not-the-password");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByText("Wrong username or password.")).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("unauthenticated /admin/students redirects to /login", async ({ page }) => {
    await page.goto("/admin/students");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("the site root sends a visitor without a session to /login without a 'session ended' message", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    await expect(page.getByText("Your session has ended.")).toHaveCount(0);
  });

  test("an unknown path ends on /login for a visitor without a session", async ({ page }) => {
    await page.goto("/no-such-page");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText("Your session has ended.")).toHaveCount(0);
  });

  test("/login has no accessibility violations and no horizontal scroll at 320px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(results.passes.length).toBeGreaterThan(10);
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe("demo workspace", () => {
  test("Try the demo shows the example students and the banner, and Log out returns to /login", async ({ page }) => {
    await startDemo(page);
    await expect(page.getByText("Demo workspace · deleted in 24 h")).toBeVisible();
    await page.goto("/admin/students");
    for (const name of ["Maja Berg", "Omar Haddad", "Elin Strand"]) await expect(page.getByText(name).first()).toBeVisible();
    await page.getByRole("button", { name: "Log out" }).first().click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("two visitors each get their own demo and do not see each other's students", async ({ browser }) => {
    const a = await browser.newContext();
    const b = await browser.newContext();
    try {
      const pageA = await a.newPage();
      const pageB = await b.newPage();
      await startDemo(pageA);
      await startDemo(pageB);

      await pageA.goto("/admin/students");
      await pageA.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Add student" }).click();
      const dialog = pageA.getByRole("dialog", { name: "Add student" });
      await dialog.getByLabel("Student name").fill("Only In A");
      await dialog.getByLabel("Start date").fill("2026-12-01");
      await dialog.getByLabel("End date").fill("2099-03-20");
      await dialog.getByLabel("Internship project").fill("Build a small web app.");
      await dialog.getByRole("button", { name: "Create student" }).click();
      await expect(dialog.getByRole("region", { name: /link for Only In A/i })).toBeVisible();
      await pageA.goto("/admin/students");
      await expect(pageA.getByText("Only In A").first()).toBeVisible();

      await pageB.goto("/admin/students");
      await expect(pageB.getByText("Maja Berg").first()).toBeVisible();
      await expect(pageB.getByText("Only In A")).toHaveCount(0);
    } finally {
      await a.close();
      await b.close();
    }
  });

  test("Open student view opens the student view in a new tab", async ({ page, context }) => {
    await startDemo(page);
    await page.goto("/admin/students");
    await page.getByText("Maja Berg").first().click();
    const [student] = await Promise.all([context.waitForEvent("page"), page.getByRole("button", { name: "Open student view" }).first().click()]);
    await expect(student.getByText("Welcome, Maja!")).toBeVisible();

    // The banner's one-click glimpse opens the student who is halfway through (same demo: the demo cap is tight).
    const banner = page.getByRole("complementary", { name: "Demo workspace" });
    const [omar] = await Promise.all([context.waitForEvent("page"), banner.getByRole("button", { name: /See the student view/ }).click()]);
    await expect(omar.getByText("Welcome, Omar!")).toBeVisible();
  });
});
