import AxeBuilder from "@axe-core/playwright";
import { type Browser, type Page, expect, test } from "@playwright/test";

/**
 * End-to-end flow of the guided onboarding, with Chas Academy as the example company.
 * Runs against the real Worker + a fresh local D1 (see playwright.config.ts). The handler is signed in through
 * seeded e2e account (see playwright.config.ts) and logs in before each test; a student always opens the link in a
 * brand-new browser context.
 */

import { E2E_PASSWORD, E2E_USERNAME, logIn } from "./helpers";

const NEUTRAL = "This link does not work. Please contact your placement coordinator.";
const HANDLER_NAME = E2E_USERNAME; // how the handler is recorded on ticked checklist items
const LOCKED_NOTICE = "Please finish the earlier steps first.";

// The onboarding the handler writes in the editor: one category, two steps.
const CATEGORY = "Getting started";
const STEP1 = { title: "Who we are", body: "We build web apps in small, cross-functional teams." };
const CHOICE = {
  prompt: "How do we mostly work?",
  options: ["Alone, one task at a time", "In small, cross-functional teams", "Only in large departments"],
  correct: 1,
  explanation: "Teams are small and mix different skills.",
};
const STEP2 = { title: "Your first day", body: "You arrive, meet the team and set up your laptop." };
const TEXT_PROMPT = "What do you most want to learn first?";
const ORDER = { prompt: "Put your first day in order.", items: ["Arrive at the reception", "Meet the team", "Set up your laptop"] };

const maja = { link: "", id: "" };
let ali = { link: "", id: "" };
let stepIds: string[] = [];

/** A clean context = a student with no cookies and no handler session. */
async function asStudent<T>(browser: Browser, fn: (page: Page) => Promise<T>, width = 1280): Promise<T> {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  try {
    return await fn(await context.newPage());
  } finally {
    await context.close();
  }
}

/** Every response body the student's page receives from the student API. */
function recordStudentApi(page: Page): string[] {
  const bodies: string[] = [];
  page.on("response", async (r) => {
    if (!new URL(r.url()).pathname.startsWith("/api/student/")) return;
    try {
      bodies.push(await r.text());
    } catch {
      // a response without a body (e.g. aborted on navigation) cannot leak anything
    }
  });
  return bodies;
}

const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Fails on serious/critical WCAG A/AA violations; also asserts axe really checked something. */
async function expectNoSeriousViolations(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.passes.length, `axe ran no rules on ${label}`).toBeGreaterThan(10);
  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`), label).toEqual([]);
}

const stepsNav = (page: Page) => page.getByRole("navigation", { name: "Onboarding steps" });

const mainNav = (page: Page) => page.getByRole("navigation", { name: "Main" });

/** Creates a student through the "Add student" dialog and opens the student; returns the one-time link and the id. */
async function createStudent(page: Page, name: string, email: string) {
  await page.goto("/admin/students");
  await mainNav(page).getByRole("button", { name: "Add student" }).click();
  const dialog = page.getByRole("dialog", { name: "Add student" });
  await dialog.getByLabel("Student name").fill(name);
  await dialog.getByLabel("Student email").fill(email);
  await dialog.getByLabel("Start date").fill("2026-12-01");
  await dialog.getByLabel("End date").fill("2099-03-20");
  await dialog.getByLabel("Internship project").fill("Build a small web app.");
  await dialog.getByRole("button", { name: "Create student" }).click();
  const panel = dialog.getByRole("region", { name: new RegExp(`link for ${name}`, "i") });
  await expect(panel.getByText(/will not be shown again/i)).toBeVisible();
  const link = (await panel.locator("p.font-mono").innerText()).trim();
  expect(link).toMatch(/\/s\/[A-Za-z0-9_-]{22}$/);
  await dialog.getByRole("link", { name: "Open student" }).click();
  await expect(page).toHaveURL(/\/admin\/students\/\d+\/overview$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const id = new URL(page.url()).pathname.split("/")[3]!;
  return { link, id };
}

test.describe.serial("guided onboarding: handler writes it, student goes through it", () => {
  test.beforeEach(async ({ page }) => {
    await logIn(page, E2E_USERNAME, E2E_PASSWORD);
  });

  test("handler fills in the company tabs and saves them together", async ({ page }) => {
    await page.goto("/admin/template");
    await expect(page).toHaveURL(/\/admin\/company\/company$/);
    await expect(page.getByRole("banner").getByRole("img", { name: "Chas Academy" })).toBeVisible();
    await expect(mainNav(page).getByRole("link", { name: "Company" })).toHaveAttribute("aria-current", "page");
    const tabs = page.getByRole("navigation", { name: "Company sections" });
    await page.getByLabel("Company name").fill("Chas Academy");
    await page.getByLabel("About the company").fill("Example company for development.");
    await page.getByLabel("Company website").fill("https://chasacademy.se");

    await tabs.getByRole("link", { name: "Contact & place" }).click();
    await expect(page).toHaveURL(/\/admin\/company\/contact$/);
    await page.getByLabel("Contact name").fill("Sample Supervisor");

    await tabs.getByRole("link", { name: "Checklist" }).click();
    await page.getByRole("button", { name: "Add checklist item" }).click();
    await page.getByLabel("Checklist item 1 label").fill("Sign the NDA");
    await page.getByRole("button", { name: "Add checklist item" }).click();
    await page.getByLabel("Checklist item 2 label").fill("Get access to the systems");

    await tabs.getByRole("link", { name: "FAQ & glossary" }).click();
    await page.getByRole("button", { name: "Add FAQ entry" }).click();
    await page.getByLabel("FAQ 1 question").fill("What is the dress code?");
    await page.getByLabel("FAQ 1 answer").fill("Casual.");

    await expect(page.getByText("Unsaved changes")).toBeVisible();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Changes saved.")).toBeVisible();

    await page.goto("/admin/company/company");
    await expect(page.getByLabel("Company name")).toHaveValue("Chas Academy");
    await page.goto("/admin/company/contact");
    await expect(page.getByLabel("Contact name")).toHaveValue("Sample Supervisor");
  });

  test("handler writes the onboarding: one category and two steps, one step at a time", async ({ page }) => {
    await page.goto("/admin/onboarding");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Onboarding");
    const label = (name: string) => page.getByLabel(name, { exact: true });
    const list = page.getByRole("navigation", { name: "Categories and steps" });
    await page.getByRole("button", { name: "Add category" }).click();
    await expect(label("Category 1 title")).toBeFocused();
    await label("Category 1 title").fill(CATEGORY);

    await page.getByRole("button", { name: "Add step to category 1" }).click();
    await expect(page).toHaveURL(/\/admin\/onboarding\/[A-Za-z0-9_-]+$/);
    await expect(label("Step 1.1 title")).toBeFocused();
    await label("Step 1.1 title").fill(STEP1.title);
    await label("Step 1.1 text").fill(STEP1.body);
    await page.getByRole("button", { name: "Add multiple choice question to step 1.1" }).click();
    const q1 = "question 1 in step 1.1";
    await label(`Question 1 in step 1.1`).fill(CHOICE.prompt);
    await page.getByRole("button", { name: `Add option to ${q1}` }).click();
    for (const [i, text] of CHOICE.options.entries()) await label(`Option ${i + 1} of ${q1}`).fill(text);
    await label(`Option ${CHOICE.correct + 1} of ${q1} is correct`).check();
    await label(`Explanation for ${q1}`).fill(CHOICE.explanation);

    await page.getByRole("button", { name: "Add step to category 1" }).click();
    await expect(label("Step 1.2 title")).toBeFocused();
    // only the open step is shown
    await expect(label("Step 1.1 title")).toHaveCount(0);
    await label("Step 1.2 title").fill(STEP2.title);
    await label("Step 1.2 text").fill(STEP2.body);
    await page.getByRole("button", { name: "Add free text question to step 1.2" }).click();
    await label("Question 1 in step 1.2").fill(TEXT_PROMPT);
    await page.getByRole("button", { name: "Add ordering question to step 1.2" }).click();
    const q2 = "question 2 in step 1.2";
    await label("Question 2 in step 1.2").fill(ORDER.prompt);
    for (const [i, text] of ORDER.items.entries()) await label(`Item ${i + 1} of ${q2}`).fill(text);

    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Changes saved.")).toBeVisible();

    await page.reload();
    await expect(label("Step 1.2 title")).toHaveValue(STEP2.title);
    await expect(label(`Item 3 of ${q2}`)).toHaveValue(ORDER.items[2]!);
    await list.getByRole("link", { name: new RegExp(`1\\.1 ${STEP1.title}`) }).click();
    await expect(label(`Option 2 of ${q1} is correct`)).toBeChecked();
    // the company tabs were not touched by this save
    await page.goto("/admin/company/company");
    await expect(page.getByLabel("Company name")).toHaveValue("Chas Academy");
  });

  test("handler creates a student in the dialog and copies the link", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/admin/students");
    await expect(page.getByText(/no students yet/i)).toBeVisible();
    await page.getByRole("main").getByRole("button", { name: "Add student" }).click();
    const dialog = page.getByRole("dialog", { name: "Add student" });
    await expect(dialog.getByLabel("Student name")).toBeFocused();
    // prefilled defaults, which the handler can change
    await expect(dialog.getByLabel("School")).toHaveValue("Chas Academy");
    await expect(dialog.getByLabel("Programme")).toHaveValue("Fullstack JavaScript");

    await dialog.getByLabel("Student name").fill("Maja Lindqvist");
    await dialog.getByLabel("Student email").fill("maja@example.com");
    await dialog.getByLabel("Start date").fill("2026-12-01");
    await dialog.getByLabel("End date").fill("2099-03-20");
    await dialog.getByLabel("Internship project").fill("Build a small web app.");
    await dialog.getByRole("button", { name: "Create student" }).click();

    const panel = dialog.getByRole("region", { name: /link for maja/i });
    await expect(panel.getByText(/will not be shown again/i)).toBeVisible();
    maja.link = (await panel.locator("p.font-mono").innerText()).trim();
    expect(maja.link).toMatch(/\/s\/[A-Za-z0-9_-]{22}$/);
    await expect(panel.getByRole("link", { name: "Email link to Maja Lindqvist" })).toHaveAttribute("href", /^mailto:maja@example\.com\?/);

    await panel.getByRole("button", { name: "Copy link" }).click();
    await expect(panel.getByText("Copied to clipboard.")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(maja.link);
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // the list updated without a reload
    await expect(page.getByText("0 of 2 steps")).toBeVisible();

    // the navbar's Students menu lists her too
    await mainNav(page).getByRole("button", { name: "Students" }).click();
    const menu = page.getByRole("region", { name: "Students" });
    await expect(page.getByRole("searchbox", { name: "Find a student" })).toBeFocused();
    await menu.getByRole("link", { name: /Maja Lindqvist/ }).click();
    await expect(page).toHaveURL(/\/admin\/students\/\d+\/overview$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Maja Lindqvist");
    maja.id = new URL(page.url()).pathname.split("/")[3]!;
    expect(maja.id).toMatch(/^\d+$/);
  });

  test("student opens the link: Home hub, sidebar with the first step current and the rest locked", async ({ browser }) => {
    await asStudent(browser, async (page) => {
      const bodies = recordStudentApi(page);
      const response = await page.goto(maja.link);
      expect(response?.headers()["cache-control"]).toBe("no-store");
      expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
      expect(response?.headers()["x-robots-tag"]).toContain("noindex");

      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome, Maja!");
      await expect(page).toHaveTitle("Your onboarding – Chas Academy");
      await expect(page.getByRole("banner").getByRole("img", { name: "Chas Academy" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Start onboarding" })).toBeVisible();

      const nav = stepsNav(page);
      await expect(nav.getByRole("link", { name: new RegExp(`${STEP1.title}\\s*, Current$`) })).toBeVisible();
      await expect(nav.getByText(`${STEP2.title}, Locked`)).toBeVisible();
      // a locked step is not a link
      await expect(nav.getByRole("link", { name: new RegExp(STEP2.title) })).toHaveCount(0);
      for (const name of ["Your internship", "My notes", "Reference"]) await expect(nav.getByRole("link", { name })).toBeVisible();

      // no handler UI and no handler data
      await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText("maja@example.com");
      await expect(page.locator("body")).not.toContainText(HANDLER_NAME);

      // the step ids, for the deep-link tests below (the student API itself is the source)
      const view = JSON.parse(bodies.find((b) => b.includes('"onboarding"')) ?? "{}");
      stepIds = view.onboarding.categories.flatMap((c: { steps: { id: string }[] }) => c.steps.map((s) => s.id));
      expect(stepIds).toHaveLength(2);
      expect(bodies.join("\n")).not.toContain("correctOptionId");
      expect(bodies.join("\n")).not.toContain(CHOICE.explanation);
    });
  });

  test("a deep link to a locked or unknown step goes to the current step with a message", async ({ browser }) => {
    await asStudent(browser, async (page) => {
      for (const target of [stepIds[1]!, "no-such-step"]) {
        await page.goto(`${maja.link}/${target}`);
        await expect(page).toHaveURL(`${maja.link}/${stepIds[0]}`);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(STEP1.title);
        await expect(page.getByRole("status").filter({ hasText: LOCKED_NOTICE })).toBeVisible();
      }
    });
  });

  test("keyboard only through step 1: wrong answer, Retry, right answer, Continue", async ({ browser }) => {
    await asStudent(browser, async (page) => {
      const bodies = recordStudentApi(page);
      await page.goto(maja.link);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      // Skip link first, then into the main content and the call to action.
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("main#main")).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Start onboarding" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${maja.link}/${stepIds[0]}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(STEP1.title);
      await expect(page.locator("main#main")).toBeFocused();
      await expect(page).toHaveTitle(`${STEP1.title} – Your onboarding – Chas Academy`);

      const radio = (i: number) => page.getByRole("radio", { name: CHOICE.options[i] });
      const check = page.getByRole("button", { name: "Check" });
      const continueBtn = page.getByRole("button", { name: "Continue" });
      await expect(continueBtn).toBeDisabled();

      // Wrong answer: option 1.
      await page.keyboard.press("Tab");
      await expect(radio(0)).toBeFocused();
      await page.keyboard.press("Space");
      await expect(radio(0)).toBeChecked();
      await page.keyboard.press("Tab");
      await expect(check).toBeFocused();
      await page.keyboard.press("Enter");
      const status = page.getByRole("status").filter({ hasText: "Not quite" });
      await expect(status).toHaveText(/Not quite\s*· Try 2 of 3/);
      await expect(status).toBeFocused();
      await expect(continueBtn).toBeDisabled();
      // the right answer is not revealed after a wrong try
      await expect(page.getByText(`Correct answer: ${CHOICE.options[CHOICE.correct]}`)).toHaveCount(0);

      // Retry clears the choice and puts focus back in the question.
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Retry" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(radio(0)).toBeFocused();
      await expect(radio(0)).not.toBeChecked();
      await page.keyboard.press("ArrowDown");
      await expect(radio(1)).toBeChecked();
      await page.keyboard.press("Tab");
      await expect(check).toBeFocused();
      await page.keyboard.press("Enter");
      const correct = page.getByRole("status").filter({ hasText: "Correct" });
      await expect(correct).toContainText(CHOICE.explanation);
      await expect(correct).toBeFocused();

      await page.keyboard.press("Tab");
      await expect(continueBtn).toBeEnabled();
      await expect(continueBtn).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${maja.link}/${stepIds[1]}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(STEP2.title);
      await expect(stepsNav(page).getByRole("link", { name: new RegExp(`${STEP1.title}\\s*, Completed$`) })).toBeVisible();

      expect(bodies.length).toBeGreaterThan(2);
      expect(bodies.join("\n")).not.toContain("correctOptionId");
    });
  });

  test("a reload resumes where the student left off", async ({ browser }) => {
    await asStudent(browser, async (page) => {
      await page.goto(maja.link);
      const resume = page.getByRole("link", { name: "Continue where you left off" });
      await expect(resume).toHaveAttribute("href", `${new URL(maja.link).pathname}/${stepIds[1]}`);
      await page.goto(`${maja.link}/${stepIds[1]}`);
      await page.reload();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(STEP2.title);
      await expect(stepsNav(page).getByRole("link", { name: new RegExp(`${STEP2.title}\\s*, Current$`) })).toBeVisible();
      // step 1 stays answered and done after a reload
      await page.goto(`${maja.link}/${stepIds[0]}`);
      await expect(page.getByRole("status").filter({ hasText: "Correct" })).toBeVisible();
      await expect(page.getByRole("radio", { name: CHOICE.options[CHOICE.correct] })).toBeChecked();
    });
  });

  test("step 2: free text, three wrong orders show the solution, Continue ends with You're all set", async ({ browser }) => {
    await asStudent(browser, async (page) => {
      const bodies = recordStudentApi(page);
      await page.goto(`${maja.link}/${stepIds[1]}`);
      const continueBtn = page.getByRole("button", { name: "Continue" });
      await expect(continueBtn).toBeDisabled();

      await page.getByRole("textbox", { name: TEXT_PROMPT }).fill("How the team reviews code.");
      await page.getByRole("button", { name: "Save answer" }).click();
      await expect(page.getByText("Answer saved")).toBeVisible();
      await expect(continueBtn).toBeDisabled();

      // The items arrive shuffled and never in the right order, so checking without moving is a wrong try.
      const orderCard = page.locator("section").filter({ has: page.getByText(ORDER.prompt, { exact: true }) });
      const notQuite = orderCard.getByRole("status").filter({ hasText: "Not quite" });
      for (const tryNo of [2, 3]) {
        await orderCard.getByRole("button", { name: "Check" }).click();
        await expect(notQuite).toHaveText(new RegExp(`Not quite\\s*· Try ${tryNo} of 3`));
        await expect(orderCard.getByText("Incorrect").first()).toBeVisible();
        await expect(continueBtn).toBeDisabled();
        await orderCard.getByRole("button", { name: "Retry" }).click();
      }
      await orderCard.getByRole("button", { name: "Check" }).click();

      // After the 3rd wrong try: the correct order and the student may continue.
      const solution = orderCard.getByRole("list", { name: "Correct order" });
      await expect(solution.getByRole("listitem")).toHaveText(ORDER.items);
      await expect(orderCard.getByText("You can continue.")).toBeVisible();
      await expect(orderCard.getByRole("button", { name: "Retry" })).toHaveCount(0);
      await expect(continueBtn).toBeEnabled();
      await continueBtn.click();

      await expect(page.getByRole("heading", { level: 1 })).toHaveText("You're all set");
      await page.goto(maja.link);
      await expect(page.getByText("You have finished every step.")).toBeVisible();

      expect(bodies.join("\n")).not.toContain("correctOptionId");
    });
  });

  test("Your internship, My notes and Reference are always open", async ({ browser }) => {
    await asStudent(browser, async (page) => {
      await page.goto(maja.link);
      await stepsNav(page).getByRole("link", { name: "Your internship" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your internship");
      await expect(page.getByText("Build a small web app.")).toBeVisible();
      const glance = page.getByRole("list", { name: "At a glance" });
      await expect(glance.getByText("Fullstack JavaScript")).toBeVisible();
      await expect(page.getByText("Sign the NDA")).toBeVisible();
      await expect(page.getByText("Pending", { exact: true })).toHaveCount(2);

      await stepsNav(page).getByRole("link", { name: "My notes" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("My notes");
      await page.getByLabel("Your notes").fill("Ask about the <b>code review</b> routine.");
      await page.getByRole("button", { name: "Save notes" }).click();
      await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
      await page.reload();
      await expect(page.getByLabel("Your notes")).toHaveValue("Ask about the <b>code review</b> routine.");

      await stepsNav(page).getByRole("link", { name: "Reference" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reference");
      await expect(page.getByText("What is the dress code?")).toBeVisible();
    });
  });

  test("handler sees the answers, tries and notes; ticking an item shows up for the student", async ({ page, browser }) => {
    await page.goto("/admin/students");
    await expect(page.getByText("2 of 2 steps")).toBeVisible();

    await page.goto(`/admin/students/${maja.id}/overview`);
    await expect(page.getByRole("region", { name: "Progress" }).getByText("2 of 2 steps done")).toBeVisible();
    await expect(page.getByText("1 question with all tries used")).toBeVisible();

    const tabs = page.getByRole("navigation", { name: "Student sections" });
    await tabs.getByRole("link", { name: "Answers" }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/students/${maja.id}/answers$`));
    const progress = page.getByRole("region", { name: "Answers" });
    await expect(progress.getByText("2 of 2 steps done")).toBeVisible();
    await expect(progress.getByText("Needed 2 tries")).toBeVisible();
    await expect(progress.getByText("Used all 3 tries")).toBeVisible();
    await expect(progress.getByText("How the team reviews code.")).toBeVisible();
    await expect(progress.getByRole("button", { name: /Let them continue/ })).toHaveCount(0);

    await tabs.getByRole("link", { name: "Notes & checklist" }).click();
    const notes = page.getByRole("region", { name: "Student's notes" });
    // student text is shown as text, never as HTML
    await expect(notes.getByText("Ask about the <b>code review</b> routine.")).toBeVisible();
    await expect(notes.locator("b")).toHaveCount(0);

    await page.getByRole("checkbox", { name: /Sign the NDA/ }).click();
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await expect(page.getByText(new RegExp(`by ${HANDLER_NAME}`))).toBeVisible();

    await asStudent(browser, async (student) => {
      await student.goto(`${maja.link}/_internship`);
      await expect(student.locator('[data-status="done"]')).toHaveCount(1);
      await expect(student.getByText("1 of 2 done", { exact: true })).toBeVisible();
      // the student never sees who ticked it
      await expect(student.locator("body")).not.toContainText(HANDLER_NAME);
    });
  });

  test("handler lets a student continue past a step (with confirmation)", async ({ page, browser }) => {
    ali = await createStudent(page, "Ali Hassan", "ali@example.com");
    await page.getByRole("navigation", { name: "Student sections" }).getByRole("link", { name: "Answers" }).click();
    const progress = page.getByRole("region", { name: "Answers" });
    await expect(progress.getByText("The student has not started yet.")).toBeVisible();

    const trigger = progress.getByRole("button", { name: `Let them continue: ${STEP1.title}` });
    await trigger.click();
    const dialog = progress.getByRole("alertdialog", { name: `Let the student continue past “${STEP1.title}”?` });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await trigger.click();
    await dialog.getByRole("button", { name: "Yes, let them continue" }).click();
    await expect(progress.getByText("Completed by you")).toBeVisible();
    await expect(progress.getByText("1 of 2 steps done")).toBeVisible();
    // the header's count follows
    await expect(page.getByText("1 of 2 steps", { exact: true })).toBeVisible();

    await asStudent(browser, async (student) => {
      await student.goto(ali.link);
      await expect(stepsNav(student).getByRole("link", { name: new RegExp(`${STEP1.title}\\s*, Completed$`) })).toBeVisible();
      await expect(stepsNav(student).getByRole("link", { name: new RegExp(`${STEP2.title}\\s*, Current$`) })).toBeVisible();
      await expect(student.getByRole("link", { name: "Continue where you left off" })).toBeVisible();
    });
  });

  test("student pages have no serious accessibility violations (axe)", async ({ browser }) => {
    await asStudent(browser, async (page) => {
      // Ali: Home and step 2 (with an unanswered and a wrong question shown).
      await page.goto(ali.link);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectNoSeriousViolations(page, "Home");
      await page.goto(`${ali.link}/${stepIds[1]}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(STEP2.title);
      await page.getByRole("button", { name: "Check" }).click();
      await expect(page.getByText(/Not quite/)).toBeVisible();
      await expectNoSeriousViolations(page, "step (wrong answer)");
      for (const [path, title] of [
        ["_internship", "Your internship"],
        ["_notes", "My notes"],
        ["_reference", "Reference"],
      ]) {
        await page.goto(`${ali.link}/${path}`);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(title!);
        await expectNoSeriousViolations(page, title!);
      }
    });
    // The compact menu (narrow screens) opened as a dialog.
    await asStudent(
      browser,
      async (page) => {
        await page.goto(ali.link);
        await page.getByRole("button", { name: /Menu/ }).click();
        await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
        await expectNoSeriousViolations(page, "mobile menu");
      },
      390,
    );
  });

  /** Every handler page, with something on it that shows the page has loaded. */
  const adminPages = () => [
    { path: "/admin/students", ready: (p: Page) => p.getByText("2 of 2 steps") },
    { path: "/admin/onboarding", ready: (p: Page) => p.getByLabel("Category 1 title", { exact: true }) },
    { path: `/admin/onboarding/${stepIds[1]}`, ready: (p: Page) => p.getByLabel("Step 1.2 title", { exact: true }) },
    ...["company", "links", "contact", "first-day", "checklist", "faq"].map((tab) => ({
      path: `/admin/company/${tab}`,
      ready: (p: Page) => p.getByRole("button", { name: "Save changes" }),
    })),
    { path: `/admin/students/${maja.id}/overview`, ready: (p: Page) => p.getByText("2 of 2 steps done") },
    { path: `/admin/students/${maja.id}/agreement`, ready: (p: Page) => p.getByLabel("Student name") },
    { path: `/admin/students/${maja.id}/answers`, ready: (p: Page) => p.getByText("2 of 2 steps done") },
    { path: `/admin/students/${maja.id}/notes`, ready: (p: Page) => p.getByText("Ask about the <b>code review</b> routine.") },
    { path: `/admin/students/${maja.id}/link`, ready: (p: Page) => p.getByRole("button", { name: "Delete student" }) },
  ];

  test("handler pages have no serious accessibility violations (axe)", async ({ page }) => {
    for (const { path, ready } of adminPages()) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(ready(page)).toBeVisible();
      await expectNoSeriousViolations(page, path);
    }
    // Open overlays: the Students menu and the Add student dialog.
    await page.goto("/admin/students");
    await mainNav(page).getByRole("button", { name: "Students" }).click();
    await expect(page.getByRole("region", { name: "Students" }).getByRole("link", { name: /Maja/ })).toBeVisible();
    await expectNoSeriousViolations(page, "Students menu");
    await page.keyboard.press("Escape");
    await expect(mainNav(page).getByRole("button", { name: "Students" })).toBeFocused();
    await mainNav(page).getByRole("button", { name: "Add student" }).click();
    await expect(page.getByRole("dialog", { name: "Add student" })).toBeVisible();
    await expectNoSeriousViolations(page, "Add student dialog");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // The menu drawer on narrow screens.
    await page.setViewportSize({ width: 390, height: 900 });
    await page.getByRole("button", { name: "Menu" }).click();
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await expect(drawer.getByRole("link", { name: "Onboarding" })).toBeVisible();
    await expectNoSeriousViolations(page, "admin menu drawer");
    await drawer.getByRole("link", { name: "Onboarding" }).click();
    await expect(page).toHaveURL(/\/admin\/onboarding$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("no horizontal scroll at 320, 390, 820 and 1280 px on student and handler pages", async ({ page, browser }) => {
    for (const width of [320, 390, 820, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const { path, ready } of adminPages()) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(ready(page)).toBeVisible();
        expect(await horizontalOverflow(page), `${path} at ${width}px`).toBeLessThanOrEqual(0);
      }
      await asStudent(
        browser,
        async (student) => {
          for (const sub of ["", `/${stepIds[0]}`, `/${stepIds[1]}`, "/_internship", "/_notes", "/_reference", "/_done"]) {
            await student.goto(`${maja.link}${sub}`);
            await expect(student.getByRole("heading", { level: 1 })).toBeVisible();
            expect(await horizontalOverflow(student), `student ${sub || "Home"} at ${width}px`).toBeLessThanOrEqual(0);
          }
        },
        width,
      );
    }
  });

  test("'New link' makes the old link show the neutral message", async ({ page, browser }) => {
    const oldLink = maja.link;
    await page.goto(`/admin/students/${maja.id}`);
    await expect(page).toHaveURL(new RegExp(`/admin/students/${maja.id}/overview$`));
    await page.getByRole("navigation", { name: "Student sections" }).getByRole("link", { name: "Link" }).click();
    await page.getByRole("button", { name: "New link" }).click();
    await expect(page.getByText(/old link no longer works/i)).toBeVisible();
    maja.link = (await page.locator("p.font-mono").innerText()).trim();
    expect(maja.link).not.toBe(oldLink);

    await asStudent(browser, async (student) => {
      await student.goto(oldLink);
      await expect(student.getByText(NEUTRAL)).toBeVisible();
      await expect(student.getByRole("navigation", { name: "Onboarding steps" })).toHaveCount(0);
      await student.goto(`${oldLink}/${stepIds[0]}`);
      await expect(student.getByText(NEUTRAL)).toBeVisible();
      await student.goto(maja.link);
      await expect(student.getByRole("heading", { level: 1 })).toHaveText("Welcome, Maja!");
    });
  });

  test("'Disable link' gives the same neutral text as an unknown link", async ({ page, browser }) => {
    await page.goto(`/admin/students/${maja.id}/link`);
    await page.getByRole("button", { name: "Disable link" }).click();
    await expect(page.getByText("Link disabled").first()).toBeVisible();

    await asStudent(browser, async (student) => {
      await student.goto(maja.link);
      await expect(student.getByText(NEUTRAL)).toBeVisible();
      const disabled = await student.locator("main").innerText();
      await student.goto("/s/this-token-does-not-exist-1");
      await expect(student.getByText(NEUTRAL)).toBeVisible();
      const unknown = await student.locator("main").innerText();
      expect(disabled).toBe(unknown);
      // the API says the same for both, also on a write
      const a = await student.request.get(`/api/student/${new URL(maja.link).pathname.split("/").pop()}`);
      const b = await student.request.get("/api/student/this-token-does-not-exist-1");
      expect(a.status()).toBe(404);
      expect(await a.text()).toBe(await b.text());
      const w = await student.request.put(`/api/student/${new URL(maja.link).pathname.split("/").pop()}/notes`, {
        data: { text: "x" },
      });
      expect(w.status()).toBe(404);
    });
  });

  test("deleting a student removes it and its link stops working", async ({ page, browser }) => {
    for (const s of [maja, ali]) {
      await page.goto(`/admin/students/${s.id}/link`);
      await page.getByRole("button", { name: "Delete student" }).click();
      await page.getByRole("button", { name: "Delete permanently" }).click();
      await expect(page).toHaveURL(/\/admin\/students$/);
    }
    await expect(page.getByText(/no students yet/i)).toBeVisible();
    await asStudent(browser, async (student) => {
      await student.goto(ali.link);
      await expect(student.getByText(NEUTRAL)).toBeVisible();
    });
  });
});
