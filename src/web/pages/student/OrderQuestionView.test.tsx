import type { PublicQuestion, QuestionProgress } from "@shared/types";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OrderQuestionView } from "./OrderQuestionView";
import { onboarding, result } from "./test-fixtures";

vi.mock("../../api", async (orig) => ({ ...(await orig<typeof import("../../api")>()), postAnswer: vi.fn() }));
import { postAnswer } from "../../api";

const q = onboarding.categories[1]!.steps[1]!.questions[0]! as Extract<PublicQuestion, { type: "order" }>;
const renderQ = (progress?: QuestionProgress) => {
  const onResult = vi.fn();
  render(<OrderQuestionView question={q} progress={progress} token="tok" onResult={onResult} disabled={false} />);
  return onResult;
};
const items = () => within(screen.getByRole("list", { name: "Put the phases in order" })).getAllByRole("listitem");
const texts = () => items().map((li) => li.querySelector("[data-item-text]")!.textContent);
const btn = (name: RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;

beforeEach(() => vi.resetAllMocks());

describe("OrderQuestionView", () => {
  it("lists the items in the order given", () => {
    renderQ();
    expect(texts()).toEqual(["Wrap-up", "Intro", "Project work"]);
  });

  it("Move up/down changes the order and announces the new position in a status region", async () => {
    const user = userEvent.setup();
    renderQ();
    await user.click(btn(/move up: intro/i));
    expect(texts()).toEqual(["Intro", "Wrap-up", "Project work"]);
    expect(screen.getByText("Intro moved to position 1 of 3").closest('[role="status"]')).not.toBeNull();
    await user.click(btn(/move down: wrap-up/i));
    expect(texts()).toEqual(["Intro", "Project work", "Wrap-up"]);
    expect(screen.getByText("Wrap-up moved to position 3 of 3")).toBeTruthy();
  });

  it("first item cannot move up, last cannot move down", () => {
    renderQ();
    expect(btn(/move up: wrap-up/i).disabled).toBe(true);
    expect(btn(/move down: wrap-up/i).disabled).toBe(false);
    expect(btn(/move down: project work/i).disabled).toBe(true);
    expect(btn(/move up: project work/i).disabled).toBe(false);
  });

  it("submitting sends the ids in the displayed order", async () => {
    const user = userEvent.setup();
    vi.mocked(postAnswer).mockResolvedValue(result());
    const onResult = renderQ();
    await user.click(btn(/move up: intro/i));
    await user.click(screen.getByRole("button", { name: "Check" }));
    expect(postAnswer).toHaveBeenCalledWith("tok", "q4", { order: ["i1", "i3", "i2"] });
    await waitFor(() => expect(onResult).toHaveBeenCalled());
  });

  it("marks misplaced items Incorrect (never colour only) and shows no answer key", async () => {
    const user = userEvent.setup();
    vi.mocked(postAnswer).mockResolvedValue(result({ correct: false, wrong: ["i3", "i2"], attempts: 1, attemptsLeft: 2 }));
    renderQ();
    await user.click(btn(/move up: intro/i));
    await user.click(screen.getByRole("button", { name: "Check" }));
    await screen.findByRole("button", { name: "Retry" });
    const [first, second, third] = items();
    expect(within(first!).getByText("Correct")).toBeTruthy();
    expect(within(second!).getByText("Incorrect")).toBeTruthy();
    expect(within(third!).getByText("Incorrect")).toBeTruthy();
    expect(screen.queryByText(/correct answer|correct order/i)).toBeNull();
    expect(btn(/move up: project work/i).disabled).toBe(true);
  });

  it("Retry keeps nothing marked and lets the student change again", async () => {
    const user = userEvent.setup();
    vi.mocked(postAnswer).mockResolvedValue(result({ correct: false, wrong: ["i3", "i2"], attempts: 1, attemptsLeft: 2 }));
    renderQ();
    await user.click(screen.getByRole("button", { name: "Check" }));
    await user.click(await screen.findByRole("button", { name: "Retry" }));
    expect(screen.queryByText("Incorrect")).toBeNull();
    expect(screen.queryByText("Correct")).toBeNull();
    expect(btn(/move up: project work/i).disabled).toBe(false);
  });

  it("shows the correct order once the tries are used up", () => {
    renderQ({ attempts: 3, correct: false, answer: { order: ["i3", "i1", "i2"] }, solution: { order: ["i1", "i2", "i3"] }, explanation: "" });
    expect(screen.getByText("Correct order:")).toBeTruthy();
    const sol = screen.getByRole("list", { name: "Correct order" });
    expect(within(sol).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Intro", "Project work", "Wrap-up"]);
  });

  it("keyboard only: move with buttons and keep focus on the moved item", async () => {
    const user = userEvent.setup();
    vi.mocked(postAnswer).mockResolvedValue(result());
    renderQ();
    btn(/move up: intro/i).focus();
    await user.keyboard("{Enter}");
    expect(texts()).toEqual(["Intro", "Wrap-up", "Project work"]);
    // Intro is now first, so its Move up is disabled: focus moves to its Move down button.
    expect(document.activeElement).toBe(btn(/move down: intro/i));
    btn(/move down: wrap-up/i).focus();
    await user.keyboard(" ");
    expect(texts()).toEqual(["Intro", "Project work", "Wrap-up"]);
    expect(document.activeElement).toBe(btn(/move up: wrap-up/i));
    screen.getByRole("button", { name: "Check" }).focus();
    await user.keyboard("{Enter}");
    expect(postAnswer).toHaveBeenCalledWith("tok", "q4", { order: ["i1", "i2", "i3"] });
  });
});
