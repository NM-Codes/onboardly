import AxeBuilder from "@axe-core/playwright";
import { type Browser, type Page, expect, test } from "@playwright/test";

/**
 * End-to-end flow with Chas Academy as the example company.
 * Runs against the real Worker + local D1 (see playwright.config.ts). The handler is signed in through
 * DEV_ACCESS_EMAIL from .dev.vars; the student always opens the link in a brand-new browser context.
 */

const NEUTRAL = "This link does not work. Please contact your placement coordinator.";
const HANDLER_EMAIL = "dev@example.com"; // from .dev.vars.example

let studentLink = "";
let studentId = "";

/** A clean context = a student with no cookies and no handler session. */
async function asStudent<T>(browser: Browser, fn: (page: Page) => Promise<T>, width = 390): Promise<T> {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  try {
    return await fn(await context.newPage());
  } finally {
    await context.close();
  }
}

const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe.serial("handler creates a student, student opens the link", () => {
  test("handler fills in the template for Chas Academy", async ({ page }) => {
    await page.goto("/admin/template");
    await expect(page.getByRole("banner").getByRole("img", { name: "Chas Academy" })).toBeVisible();
    await page.getByLabel("Company name").fill("Chas Academy");
    await page.getByLabel("About the company").fill("Example company for development.");
    await page.getByLabel("Company website").fill("https://chasacademy.se");
    await page.getByLabel("Contact name").fill("Sample Supervisor");

    await page.getByRole("button", { name: "Add checklist item" }).click();
    await page.getByLabel("Checklist item 1 label").fill("Sign the NDA");
    await page.getByRole("button", { name: "Add checklist item" }).click();
    await page.getByLabel("Checklist item 2 label").fill("Get access to the systems");

    await page.getByRole("button", { name: "Add FAQ entry" }).click();
    await page.getByLabel("FAQ 1 question").fill("What is the dress code?");
    await page.getByLabel("FAQ 1 answer").fill("Casual.");

    await page.getByRole("button", { name: "Save template" }).click();
    await expect(page.getByText("Template saved.")).toBeVisible();

    await page.reload();
    await expect(page.getByLabel("Company name")).toHaveValue("Chas Academy");
    await expect(page.getByLabel("Checklist item 2 label")).toHaveValue("Get access to the systems");
  });

  test("handler creates a student and copies the link", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/admin/students");
    await expect(page.getByText(/no students yet/i)).toBeVisible();

    await page.getByLabel("Student name").fill("Maja Lindqvist");
    await page.getByLabel("Student email").fill("maja@example.com");
    // prefilled defaults, which the handler can change
    await expect(page.getByLabel("School")).toHaveValue("Chas Academy");
    await expect(page.getByLabel("Programme")).toHaveValue("Fullstack JavaScript");
    await page.getByLabel("Start date").fill("2026-12-01");
    await page.getByLabel("End date").fill("2099-03-20");
    await page.getByLabel("Internship project").fill("Build a small web app.");
    await page.getByRole("button", { name: "Create student" }).click();

    const panel = page.getByRole("region", { name: /link for maja/i });
    await expect(panel.getByText(/will not be shown again/i)).toBeVisible();
    studentLink = (await panel.locator("p.font-mono").innerText()).trim();
    expect(studentLink).toMatch(/\/s\/[A-Za-z0-9_-]{22}$/);

    await panel.getByRole("button", { name: "Copy link" }).click();
    await expect(panel.getByText("Copied to clipboard.")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(studentLink);

    await page.getByRole("link", { name: "Maja Lindqvist" }).click();
    studentId = new URL(page.url()).pathname.split("/").pop()!;
    expect(studentId).toMatch(/^\d+$/);
  });

  test("student opens the link in a clean browser context and sees the sections", async ({ browser }) => {
    await asStudent(browser, async (page) => {
      const response = await page.goto(studentLink);
      expect(response?.headers()["cache-control"]).toBe("no-store");
      expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
      expect(response?.headers()["x-robots-tag"]).toContain("noindex");

      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome, Maja Lindqvist");
      await expect(page.getByRole("banner").getByRole("img", { name: "Chas Academy" })).toBeVisible();
      for (const name of ["Your placement", "About Chas Academy", "Your preparation", "Your checklist", "FAQ"]) {
        await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
      }
      await expect(page.getByText("Build a small web app.")).toBeVisible();
      const tiles = page.getByRole("list", { name: "At a glance" });
      await expect(tiles.getByText("Fullstack JavaScript")).toBeVisible();
      await expect(tiles.getByText("Chas Academy")).toBeVisible();
      await expect(tiles.getByText("Sample Supervisor")).toBeVisible();
      await expect(page.getByRole("link", { name: "chasacademy.se" })).toHaveAttribute("rel", /noopener/);
      await expect(page.getByText("Sign the NDA")).toBeVisible();
      await expect(page.getByText("Pending", { exact: true })).toHaveCount(2);
      // no handler UI and no handler data
      await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText("maja@example.com");
      await expect(page.locator("body")).not.toContainText(HANDLER_EMAIL);
    });
  });

  test("ticking an item as handler shows up as Done for the student after a reload", async ({ page, browser }) => {
    await page.goto(`/admin/students/${studentId}`);
    await page.getByRole("checkbox", { name: /Sign the NDA/ }).click();
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await expect(page.getByText(new RegExp(`by ${HANDLER_EMAIL}`))).toBeVisible();

    await asStudent(browser, async (student) => {
      await student.goto(studentLink);
      await expect(student.locator('[data-status="done"]')).toHaveCount(1);
      await expect(student.getByText("1 done", { exact: true })).toBeVisible();
      // the student never sees who ticked it
      await expect(student.locator("body")).not.toContainText(HANDLER_EMAIL);
      await student.reload();
      await expect(student.locator('[data-status="done"]')).toHaveCount(1);
    });
  });

  /** Fails on serious/critical WCAG A/AA violations; also asserts axe really checked something. */
  async function expectNoSeriousViolations(page: Page, label: string) {
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.passes.length, `axe ran no rules on ${label}`).toBeGreaterThan(10);
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`), label).toEqual([]);
  }

  test("keyboard: skip link is first and jumps to main; pages have their own titles", async ({ browser, page }) => {
    await asStudent(browser, async (student) => {
      await student.goto(studentLink);
      await expect(student.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(student).toHaveTitle("Your onboarding – Chas Academy");
      await student.keyboard.press("Tab");
      const skip = student.getByRole("link", { name: "Skip to main content" });
      await expect(skip).toBeFocused();
      await expect(skip).toBeVisible();
      await student.keyboard.press("Enter");
      await expect(student.locator("main#main")).toBeFocused();
    });
    await page.goto("/admin/students");
    await expect(page).toHaveTitle("Students – Onboardly");
    await page.goto("/admin/template");
    await expect(page).toHaveTitle("Template – Onboardly");
  });

  test("student view has no serious accessibility violations (axe)", async ({ browser }) => {
    await asStudent(browser, async (page) => {
      await page.goto(studentLink);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectNoSeriousViolations(page, "student view");
    });
  });

  test("handler pages have no serious accessibility violations (axe)", async ({ page }) => {
    for (const path of ["/admin/template", "/admin/students", `/admin/students/${studentId}`]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectNoSeriousViolations(page, path);
    }
  });

  test("no horizontal scroll at 390, 820 and 1280 px on student and handler pages", async ({ page, browser }) => {
    for (const width of [390, 820, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ["/admin/template", "/admin/students", `/admin/students/${studentId}`]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        expect(await horizontalOverflow(page), `${path} at ${width}px`).toBeLessThanOrEqual(0);
      }
      await asStudent(
        browser,
        async (student) => {
          await student.goto(studentLink);
          await expect(student.getByRole("heading", { level: 1 })).toBeVisible();
          expect(await horizontalOverflow(student), `student view at ${width}px`).toBeLessThanOrEqual(0);
        },
        width,
      );
    }
  });

  test("'New link' makes the old link show the neutral message", async ({ page, browser }) => {
    const oldLink = studentLink;
    await page.goto(`/admin/students/${studentId}`);
    await page.getByRole("button", { name: "New link" }).click();
    await expect(page.getByText(/old link no longer works/i)).toBeVisible();
    studentLink = (await page.locator("p.font-mono").innerText()).trim();
    expect(studentLink).not.toBe(oldLink);

    await asStudent(browser, async (student) => {
      await student.goto(oldLink);
      await expect(student.getByText(NEUTRAL)).toBeVisible();
      await expect(student.getByRole("heading", { name: /phase|checklist/i })).toHaveCount(0);
      await student.goto(studentLink);
      await expect(student.getByRole("heading", { level: 1 })).toHaveText("Welcome, Maja Lindqvist");
    });
  });

  test("'Disable link' gives the same neutral message, indistinguishable from an unknown link", async ({ page, browser }) => {
    await page.goto(`/admin/students/${studentId}`);
    await page.getByRole("button", { name: "Disable link" }).click();
    await expect(page.getByText("Link disabled").first()).toBeVisible();

    await asStudent(browser, async (student) => {
      await student.goto(studentLink);
      const disabled = await student.locator("main").innerText();
      await student.goto("/s/this-token-does-not-exist-1");
      const unknown = await student.locator("main").innerText();
      expect(disabled).toContain(NEUTRAL);
      expect(disabled).toBe(unknown);
    });
  });

  test("deleting the student removes it and its link stops working", async ({ page, browser }) => {
    await page.goto(`/admin/students/${studentId}`);
    await page.getByRole("button", { name: "Delete student" }).click();
    await page.getByRole("button", { name: "Delete permanently" }).click();
    await expect(page).toHaveURL(/\/admin\/students$/);
    await expect(page.getByText(/no students yet/i)).toBeVisible();
    await asStudent(browser, async (student) => {
      await student.goto(studentLink);
      await expect(student.getByText(NEUTRAL)).toBeVisible();
    });
  });
});
