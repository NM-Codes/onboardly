import type { ChoiceQuestion, MatchQuestion, OnboardingContent, OrderQuestion } from "@shared/types";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter, Route, Routes, useLocation, useParams } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { checkOnboarding } from "../lib/onboardingCheck";
import { OnboardingEditor } from "./OnboardingEditor";

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
let latest: OnboardingContent;
let path = "";

function Harness({ initial, showErrors }: { initial: OnboardingContent; showErrors: boolean }) {
  const [value, setValue] = useState(initial);
  latest = value;
  path = useLocation().pathname;
  return <OnboardingEditor value={value} onChange={setValue} showErrors={showErrors} stepId={useParams().stepId ?? null} basePath="/ob" />;
}
const renderEditor = (initial: OnboardingContent = { categories: [] }, { showErrors = false, at = "/ob" } = {}) =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route path="/ob/:stepId?" element={<Harness initial={initial} showErrors={showErrors} />} />
      </Routes>
    </MemoryRouter>,
  );

const outline = () => screen.getByRole("navigation", { name: "Categories and steps" });

const twoSteps = (): OnboardingContent => ({
  categories: [
    {
      id: "k3f9", title: "Before you start", steps: [
        { id: "w81m", title: "Welcome", body: "Hi", questions: [] },
        { id: "a7zq", title: "Tools", body: "", questions: [] },
      ],
    },
  ],
});

const withChoice = (): OnboardingContent => ({
  categories: [{
    id: "k3f9", title: "Start", steps: [{
      id: "w81m", title: "Welcome", body: "", questions: [{
        id: "q5n2", type: "choice", prompt: "Which day?", explanation: "",
        options: [{ id: "o9d4", text: "Monday" }, { id: "oa31", text: "Friday" }, { id: "o0x7", text: "Sunday" }],
        correctOptionId: "oa31",
      }],
    }],
  }],
});

const allIds = (c: OnboardingContent): string[] =>
  c.categories.flatMap((cat) => [cat.id, ...cat.steps.flatMap((s) => [s.id, ...s.questions.flatMap((q) => {
    switch (q.type) {
      case "choice": return [q.id, ...q.options.map((o) => o.id)];
      case "match": return [q.id, ...q.pairs.flatMap((p) => [p.id, p.rightId])];
      case "order": return [q.id, ...q.items.map((i) => i.id)];
      default: return [q.id];
    }
  })])]);

beforeEach(() => {
  latest = { categories: [] };
  path = "";
});

describe("OnboardingEditor", () => {
  it("shows an empty state and builds a category, a step and one question of each type into valid content", async () => {
    const user = userEvent.setup();
    renderEditor();
    expect(screen.getByText(/no categories yet/i)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Add category" }));
    await user.type(screen.getByRole("textbox", { name: "Category 1 title" }), "Before you start");
    await user.click(screen.getByRole("button", { name: "Add step to category 1" }));
    // a new step opens in the step editor
    const stepId = latest.categories[0]!.steps[0]!.id;
    expect(path).toBe(`/ob/${stepId}`);
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Step 1.1 title" }));
    await user.type(screen.getByRole("textbox", { name: "Step 1.1 title" }), "Welcome");
    await user.type(screen.getByRole("textbox", { name: "Step 1.1 text" }), "Read this first.");
    expect(within(outline()).getByRole("link", { name: /1\.1 Welcome/ }).getAttribute("aria-current")).toBe("page");

    await user.click(screen.getByRole("button", { name: "Add multiple choice question to step 1.1" }));
    await user.type(screen.getByRole("textbox", { name: "Question 1 in step 1.1" }), "Which day do we start?");
    await user.type(screen.getByRole("textbox", { name: "Option 1 of question 1 in step 1.1" }), "Monday");
    await user.type(screen.getByRole("textbox", { name: "Option 2 of question 1 in step 1.1" }), "Friday");
    await user.click(screen.getByRole("radio", { name: "Option 1 of question 1 in step 1.1 is correct" }));
    await user.type(screen.getByRole("textbox", { name: "Explanation for question 1 in step 1.1" }), "We start on Mondays.");

    await user.click(screen.getByRole("button", { name: "Add free text question to step 1.1" }));
    await user.type(screen.getByRole("textbox", { name: "Question 2 in step 1.1" }), "What do you hope to learn?");
    expect(screen.queryByRole("textbox", { name: "Explanation for question 2 in step 1.1" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Add matching question to step 1.1" }));
    await user.type(screen.getByRole("textbox", { name: "Question 3 in step 1.1" }), "Match the tool");
    await user.type(screen.getByRole("textbox", { name: "Pair 1 left of question 3 in step 1.1" }), "Slack");
    await user.type(screen.getByRole("textbox", { name: "Pair 1 right of question 3 in step 1.1" }), "Chat");
    await user.type(screen.getByRole("textbox", { name: "Pair 2 left of question 3 in step 1.1" }), "Jira");
    await user.type(screen.getByRole("textbox", { name: "Pair 2 right of question 3 in step 1.1" }), "Tickets");

    await user.click(screen.getByRole("button", { name: "Add ordering question to step 1.1" }));
    await user.type(screen.getByRole("textbox", { name: "Question 4 in step 1.1" }), "Order the day");
    for (const [i, t] of ["Stand-up", "Lunch", "Demo"].entries()) {
      await user.type(screen.getByRole("textbox", { name: `Item ${i + 1} of question 4 in step 1.1` }), t);
    }

    expect(checkOnboarding(latest)).toEqual([]);
    const step = latest.categories[0]!.steps[0]!;
    expect(latest.categories[0]!.title).toBe("Before you start");
    expect(step).toMatchObject({ title: "Welcome", body: "Read this first." });
    expect(step.questions.map((q) => q.type)).toEqual(["choice", "text", "match", "order"]);
    const choice = step.questions[0] as ChoiceQuestion;
    expect(choice.correctOptionId).toBe(choice.options[0]!.id);
    expect(choice.explanation).toBe("We start on Mondays.");
    const match = step.questions[2] as MatchQuestion;
    expect(match.pairs.map((p) => [p.left, p.right])).toEqual([["Slack", "Chat"], ["Jira", "Tickets"]]);
    expect((step.questions[3] as OrderQuestion).items.map((i) => i.text)).toEqual(["Stand-up", "Lunch", "Demo"]);

    const ids = allIds(latest);
    for (const id of ids) expect(id).toMatch(ID);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of match.pairs) expect(p.rightId.includes(p.id) || p.id.includes(p.rightId)).toBe(false);
  });

  it("shows one step at a time: picking a step in the list opens it", async () => {
    const user = userEvent.setup();
    renderEditor(twoSteps());
    expect(screen.getByText(/pick a step/i)).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: /Step 1\.\d title/ })).toBeNull();

    await user.click(within(outline()).getByRole("link", { name: /1\.2 Tools/ }));
    expect(path).toBe("/ob/a7zq");
    expect(screen.getByRole("textbox", { name: "Step 1.2 title" })).toHaveProperty("value", "Tools");
    expect(screen.queryByRole("textbox", { name: "Step 1.1 title" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 2, name: /Step 1\.2/ }));
    expect(within(outline()).getByRole("link", { name: /1\.2 Tools/ }).getAttribute("aria-current")).toBe("page");
  });

  it("an unknown step id goes back to the overview", async () => {
    renderEditor(twoSteps(), { at: "/ob/nope" });
    expect(await screen.findByText(/pick a step/i)).toBeTruthy();
    expect(path).toBe("/ob");
  });

  it("removing the open step goes back to the overview without losing focus", async () => {
    const user = userEvent.setup();
    renderEditor(twoSteps(), { at: "/ob/w81m" });
    await user.click(within(outline()).getByRole("button", { name: "Remove step 1.1" }));
    expect(latest.categories[0]!.steps.map((s) => s.title)).toEqual(["Tools"]);
    expect(path).toBe("/ob");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add step to category 1" }));
  });

  it("choice: exactly one option is marked correct, and choosing another moves the mark", async () => {
    const user = userEvent.setup();
    renderEditor(withChoice(), { at: "/ob/w81m" });
    const radios = within(screen.getByRole("group", { name: "Options for question 1 in step 1.1" })).getAllByRole("radio");
    expect(radios.filter((r) => (r as HTMLInputElement).checked)).toHaveLength(1);
    expect((radios[1] as HTMLInputElement).checked).toBe(true);
    await user.click(radios[2]!);
    expect((latest.categories[0]!.steps[0]!.questions[0] as ChoiceQuestion).correctOptionId).toBe("o0x7");
    expect(radios.filter((r) => (r as HTMLInputElement).checked)).toHaveLength(1);
  });

  it("choice: removing the correct option leaves no answer marked and shows an error until another is chosen", async () => {
    const user = userEvent.setup();
    renderEditor(withChoice(), { showErrors: true, at: "/ob/w81m" });
    expect(screen.queryByText(/mark the correct answer/i)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Remove option 2 of question 1 in step 1.1" }));
    const q = latest.categories[0]!.steps[0]!.questions[0] as ChoiceQuestion;
    expect(q.options.map((o) => o.text)).toEqual(["Monday", "Sunday"]);
    expect(q.correctOptionId).toBe("");
    expect(screen.getAllByRole("radio").some((r) => (r as HTMLInputElement).checked)).toBe(false);
    expect(screen.getByText(/mark the correct answer/i)).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: "Option 1 of question 1 in step 1.1 is correct" }));
    expect(screen.queryByText(/mark the correct answer/i)).toBeNull();
    expect(checkOnboarding(latest)).toEqual([]);
  });

  it("choice: an option cannot be removed when only two are left", async () => {
    const user = userEvent.setup();
    renderEditor(withChoice(), { at: "/ob/w81m" });
    await user.click(screen.getByRole("button", { name: "Remove option 3 of question 1 in step 1.1" }));
    expect((screen.getByRole("button", { name: "Remove option 1 of question 1 in step 1.1" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("moves steps up and down in the list, keeps focus on the moved step's button and disables moves past the ends", async () => {
    const user = userEvent.setup();
    renderEditor(twoSteps());
    const up1 = screen.getByRole("button", { name: "Move step 1.1 up" }) as HTMLButtonElement;
    const down2 = screen.getByRole("button", { name: "Move step 1.2 down" }) as HTMLButtonElement;
    expect(up1.disabled).toBe(true);
    expect(down2.disabled).toBe(true);

    await user.click(screen.getByRole("button", { name: "Move step 1.1 down" }));
    expect(latest.categories[0]!.steps.map((s) => s.title)).toEqual(["Tools", "Welcome"]);
    expect(within(outline()).getAllByRole("link").map((l) => l.textContent)).toEqual(["1.1 Tools", "1.2 Welcome"]);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Move step 1.2 up" }));

    await user.click(screen.getByRole("button", { name: "Move step 1.2 up" }));
    expect(latest.categories[0]!.steps.map((s) => s.title)).toEqual(["Welcome", "Tools"]);
  });

  it("moves categories and questions, and removes a step", async () => {
    const user = userEvent.setup();
    const doc = twoSteps();
    doc.categories.push({ id: "m2pp", title: "First day", steps: [] });
    renderEditor(doc);
    await user.click(screen.getByRole("button", { name: "Move category 2 up" }));
    expect(latest.categories.map((c) => c.title)).toEqual(["First day", "Before you start"]);

    await user.click(screen.getByRole("button", { name: "Remove step 2.1" }));
    expect(latest.categories[1]!.steps.map((s) => s.title)).toEqual(["Tools"]);
    expect(document.activeElement).not.toBe(document.body);

    await user.click(within(outline()).getByRole("link", { name: /2\.1 Tools/ }));
    await user.click(screen.getByRole("button", { name: "Add free text question to step 2.1" }));
    await user.type(screen.getByRole("textbox", { name: "Question 1 in step 2.1" }), "A");
    await user.click(screen.getByRole("button", { name: "Add free text question to step 2.1" }));
    await user.type(screen.getByRole("textbox", { name: "Question 2 in step 2.1" }), "B");
    await user.click(screen.getByRole("button", { name: "Move question 2 in step 2.1 up" }));
    expect(latest.categories[1]!.steps[0]!.questions.map((q) => q.prompt)).toEqual(["B", "A"]);
  });

  it("order: items can be reordered with Move up / Move down", async () => {
    const user = userEvent.setup();
    renderEditor(twoSteps(), { at: "/ob/w81m" });
    await user.click(screen.getByRole("button", { name: "Add ordering question to step 1.1" }));
    for (const [i, t] of ["a", "b", "c"].entries()) {
      await user.type(screen.getByRole("textbox", { name: `Item ${i + 1} of question 1 in step 1.1` }), t);
    }
    await user.click(screen.getByRole("button", { name: "Move item 3 of question 1 in step 1.1 up" }));
    expect((latest.categories[0]!.steps[0]!.questions[0] as OrderQuestion).items.map((i) => i.text)).toEqual(["a", "c", "b"]);
  });

  it("can be used with the keyboard only: adding moves focus to the new field", async () => {
    const user = userEvent.setup();
    renderEditor();
    screen.getByRole("button", { name: "Add category" }).focus();
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Category 1 title" }));
    await user.keyboard("Start");

    screen.getByRole("button", { name: "Add step to category 1" }).focus();
    await user.keyboard(" ");
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Step 1.1 title" }));
    await user.keyboard("Hello");

    screen.getByRole("button", { name: "Add multiple choice question to step 1.1" }).focus();
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Question 1 in step 1.1" }));
    expect(latest.categories[0]).toMatchObject({ title: "Start", steps: [{ title: "Hello" }] });
  });

  it("shows field errors only when asked to, next to the field, and marks the step in the list", async () => {
    const doc = twoSteps();
    doc.categories[0]!.steps[1]!.title = "";
    const { unmount } = renderEditor(doc, { at: "/ob/a7zq" });
    expect(screen.queryByText(/add a title/i)).toBeNull();
    unmount();

    renderEditor(doc, { showErrors: true, at: "/ob/a7zq" });
    const title = screen.getByRole("textbox", { name: "Step 1.2 title" });
    expect(title.getAttribute("aria-invalid")).toBe("true");
    const describedBy = title.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(describedBy)?.textContent).toMatch(/add a title/i);
    expect(within(outline()).getByRole("link", { name: /1\.2.*needs fixing/ })).toBeTruthy();
    expect(within(outline()).queryByRole("link", { name: /1\.1.*needs fixing/ })).toBeNull();
  });

  it("new items always get fresh ids that are unique in the document", async () => {
    const user = userEvent.setup();
    renderEditor(twoSteps(), { at: "/ob/w81m" });
    for (let i = 0; i < 3; i++) await user.click(screen.getByRole("button", { name: "Add matching question to step 1.1" }));
    await user.click(screen.getByRole("button", { name: "Add step to category 1" }));
    const ids = allIds(latest);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(ID);
  });
});
