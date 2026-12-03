import type { PublicQuestion, QuestionProgress } from "@shared/types";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MatchQuestionView } from "./MatchQuestionView";
import { onboarding, result } from "./test-fixtures";

vi.mock("../../api", async (orig) => ({ ...(await orig<typeof import("../../api")>()), postAnswer: vi.fn() }));
import { postAnswer } from "../../api";

const q = onboarding.categories[1]!.steps[0]!.questions[0]! as Extract<PublicQuestion, { type: "match" }>;
const renderQ = (progress?: QuestionProgress) => {
  const onResult = vi.fn();
  render(<MatchQuestionView question={q} progress={progress} token="tok" onResult={onResult} disabled={false} />);
  return onResult;
};
const check = () => screen.getByRole("button", { name: "Check" }) as HTMLButtonElement;
// TS 7's DOM lib makes HTMLSelectElement incompatible with HTMLElement casts, so read the two fields we need.
const field = (el: Element) => el as unknown as { value: string; disabled: boolean };
const row = (label: string) => screen.getByRole("combobox", { name: label }).closest("li")!;

beforeEach(() => vi.resetAllMocks());

describe("MatchQuestionView", () => {
  it("has a labelled select per row and Check is disabled until every row has a choice", async () => {
    const user = userEvent.setup();
    renderQ();
    expect(check().disabled).toBe(true);
    await user.selectOptions(screen.getByRole("combobox", { name: "Urgent bug" }), "Phone");
    expect(check().disabled).toBe(true);
    await user.selectOptions(screen.getByRole("combobox", { name: "Lunch plans" }), "Chat");
    expect(check().disabled).toBe(false);
  });

  it("sends the pairs as row id -> choice id", async () => {
    const user = userEvent.setup();
    vi.mocked(postAnswer).mockResolvedValue(result());
    const onResult = renderQ();
    await user.selectOptions(screen.getByRole("combobox", { name: "Urgent bug" }), "Phone");
    await user.selectOptions(screen.getByRole("combobox", { name: "Lunch plans" }), "Chat");
    await user.click(check());
    expect(postAnswer).toHaveBeenCalledWith("tok", "q3", { pairs: { r1: "k4", r2: "k9" } });
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(result(), { pairs: { r1: "k4", r2: "k9" } }));
  });

  it("marks wrong rows Incorrect and correct rows Correct, and shows no answer key", async () => {
    const user = userEvent.setup();
    vi.mocked(postAnswer).mockResolvedValue(result({ correct: false, wrong: ["r2"], attempts: 1, attemptsLeft: 2 }));
    renderQ();
    await user.selectOptions(screen.getByRole("combobox", { name: "Urgent bug" }), "Phone");
    await user.selectOptions(screen.getByRole("combobox", { name: "Lunch plans" }), "Phone");
    await user.click(check());
    await screen.findByRole("button", { name: "Retry" });
    expect(within(row("Lunch plans")).getByText("Incorrect")).toBeTruthy();
    expect(within(row("Urgent bug")).getByText("Correct")).toBeTruthy();
    expect(screen.queryByText(/correct answer/i)).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("Not quite");
    expect(screen.getByRole("status").textContent).toContain("Try 2 of 3");
  });

  it("Retry keeps nothing marked and lets the student change again", async () => {
    const user = userEvent.setup();
    vi.mocked(postAnswer).mockResolvedValue(result({ correct: false, wrong: ["r2"], attempts: 1, attemptsLeft: 2 }));
    renderQ();
    await user.selectOptions(screen.getByRole("combobox", { name: "Urgent bug" }), "Phone");
    await user.selectOptions(screen.getByRole("combobox", { name: "Lunch plans" }), "Phone");
    await user.click(check());
    const lunch = field(screen.getByRole("combobox", { name: "Lunch plans" }));
    expect(lunch.disabled).toBe(true);
    await user.click(await screen.findByRole("button", { name: "Retry" }));
    expect(screen.queryByText("Incorrect")).toBeNull();
    expect(screen.queryByText("Correct")).toBeNull();
    expect(lunch.disabled).toBe(false);
    expect(lunch.value).toBe(""); // the wrong row is cleared
    expect(field(screen.getByRole("combobox", { name: "Urgent bug" })).value).toBe("k4");
  });

  it("shows the correct pairs once the tries are used up", () => {
    renderQ({ attempts: 3, correct: false, answer: { pairs: { r1: "k9", r2: "k4" } }, solution: { pairs: { r1: "k4", r2: "k9" } }, explanation: "" });
    expect(within(row("Urgent bug")).getByText("Correct answer: Phone")).toBeTruthy();
    expect(within(row("Lunch plans")).getByText("Correct answer: Chat")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Check" })).toBeNull();
  });

  it("keyboard only", async () => {
    const user = userEvent.setup();
    vi.mocked(postAnswer).mockResolvedValue(result());
    renderQ();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Urgent bug" }));
    await user.selectOptions(document.activeElement!, "Phone");
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Lunch plans" }));
    await user.selectOptions(document.activeElement!, "Chat");
    await user.tab();
    expect(document.activeElement).toBe(check());
    await user.keyboard("{Enter}");
    expect(postAnswer).toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Correct"));
  });
});
