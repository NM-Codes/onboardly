import type { PublicStep, StudentProgress } from "@shared/types";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api";
import { StepView } from "./StepView";
import { emptyProgress, onboarding, result } from "./test-fixtures";
import { type StudentSession, StudentSessionContext } from "./session";
import { applyAnswerToProgress } from "./useOnboarding";

vi.mock("../../api", async (orig) => ({
  ...(await orig<typeof import("../../api")>()),
  postAnswer: vi.fn(),
  completeStep: vi.fn(),
}));
import { completeStep, postAnswer } from "../../api";

const s1 = onboarding.categories[0]!.steps[0]!; // choice q1 + text q2
const choiceOnly: PublicStep = { ...s1, questions: [s1.questions[0]!] };
const textOnly: PublicStep = { ...s1, questions: [s1.questions[1]!] };

function Harness({
  step,
  initial,
  onCompleted,
  session = { conflict: () => {}, linkInvalid: () => {} },
}: {
  step: PublicStep;
  initial?: StudentProgress;
  onCompleted?: () => void;
  session?: StudentSession;
}) {
  const [progress, setProgress] = useState(initial ?? emptyProgress());
  return (
    <StudentSessionContext.Provider value={session}>
    <StepView
      step={step}
      progress={progress}
      token="tok"
      nextStepId="s2"
      onAnswered={(qid, a, r) => setProgress((p) => applyAnswerToProgress(p, qid, a, r))}
      onCompleted={onCompleted ?? (() => {})}
    />
    </StudentSessionContext.Provider>
  );
}

const continueBtn = () => screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement;
const statusOf = (prompt: string) => {
  const card = screen.getByRole("group", { name: prompt });
  return within(card.closest("section")!).getByRole("status");
};

beforeEach(() => vi.resetAllMocks());

describe("StepView", () => {
  it("shows the step title and text with line breaks kept", () => {
    render(<Harness step={s1} />);
    expect(screen.getByRole("heading", { level: 1, name: "Who are we?" })).toBeTruthy();
    expect(screen.getByText(/We build learning tools/).className).toMatch(/whitespace-pre-wrap/);
  });

  it("choice: selecting an option and pressing Check sends the answer and shows Correct", async () => {
    const user = userEvent.setup();
    vi.mocked(postAnswer).mockResolvedValue(result({ explanation: "We make apps for schools." }));
    render(<Harness step={choiceOnly} />);
    await user.click(screen.getByRole("radio", { name: "Learning tools" }));
    await user.click(screen.getByRole("button", { name: "Check" }));
    expect(postAnswer).toHaveBeenCalledWith("tok", "q1", { optionId: "o2" });
    const status = statusOf("What do we build?");
    await waitFor(() => expect(status.textContent).toContain("Correct"));
    expect(status.textContent).toContain("We make apps for schools.");
    expect(document.activeElement).toBe(status);
  });

  it("shows which try the student is on before answering", () => {
    render(<Harness step={choiceOnly} />);
    expect(screen.getByText("Try 1 of 3")).toBeTruthy();
  });

  it("a wrong choice shows Not quite, the next try and Retry, and Continue stays disabled", async () => {
    const user = userEvent.setup();
    vi.mocked(postAnswer).mockResolvedValue(result({ correct: false, attempts: 1, attemptsLeft: 2 }));
    render(<Harness step={choiceOnly} />);
    await user.click(screen.getByRole("radio", { name: "Boats" }));
    await user.click(screen.getByRole("button", { name: "Check" }));
    const status = statusOf("What do we build?");
    await waitFor(() => expect(status.textContent).toContain("Not quite"));
    expect(status.textContent).toContain("Try 2 of 3");
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
    expect(continueBtn().disabled).toBe(true);
  });

  it("Retry lets the student choose again", async () => {
    const user = userEvent.setup();
    vi.mocked(postAnswer).mockResolvedValueOnce(result({ correct: false, attempts: 1, attemptsLeft: 2 }));
    vi.mocked(postAnswer).mockResolvedValueOnce(result({ correct: true, attempts: 2, attemptsLeft: 1 }));
    render(<Harness step={choiceOnly} />);
    await user.click(screen.getByRole("radio", { name: "Boats" }));
    await user.click(screen.getByRole("button", { name: "Check" }));
    await user.click(await screen.findByRole("button", { name: "Retry" }));
    const boats = screen.getByRole("radio", { name: "Boats" }) as HTMLInputElement;
    expect(boats.checked).toBe(false);
    expect(boats.disabled).toBe(false);
    expect(statusOf("What do we build?").textContent).toBe("");
    await user.click(screen.getByRole("radio", { name: "Learning tools" }));
    await user.click(screen.getByRole("button", { name: "Check" }));
    await waitFor(() => expect(statusOf("What do we build?").textContent).toContain("Correct"));
    expect(postAnswer).toHaveBeenLastCalledWith("tok", "q1", { optionId: "o2" });
  });

  it("the correct answer of a wrong choice is never shown while tries are left", async () => {
    const user = userEvent.setup();
    vi.mocked(postAnswer).mockResolvedValue(result({ correct: false, attempts: 2, attemptsLeft: 1 }));
    render(<Harness step={choiceOnly} />);
    await user.click(screen.getByRole("radio", { name: "Boats" }));
    await user.click(screen.getByRole("button", { name: "Check" }));
    await screen.findByRole("button", { name: "Retry" });
    expect(screen.queryByText(/correct answer/i)).toBeNull();
    expect(statusOf("What do we build?").textContent).toContain("Try 3 of 3");
  });

  it("after the third wrong try shows the correct answer and the explanation, and the student may continue", async () => {
    const user = userEvent.setup();
    const onCompleted = vi.fn();
    vi.mocked(postAnswer).mockResolvedValue(
      result({ correct: false, attempts: 3, attemptsLeft: 0, solution: { optionId: "o2" }, explanation: "We make apps." }),
    );
    vi.mocked(completeStep).mockResolvedValue(undefined);
    render(<Harness step={choiceOnly} onCompleted={onCompleted} />);
    await user.click(screen.getByRole("radio", { name: "Bread" }));
    await user.click(screen.getByRole("button", { name: "Check" }));
    const status = statusOf("What do we build?");
    await waitFor(() => expect(status.textContent).toContain("Correct answer: Learning tools"));
    expect(status.textContent).toContain("We make apps.");
    expect(status.textContent).toMatch(/you can continue/i);
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(continueBtn().disabled).toBe(false);
    await user.click(continueBtn());
    expect(completeStep).toHaveBeenCalledWith("tok", "s1");
    await waitFor(() => expect(onCompleted).toHaveBeenCalled());
  });

  it("after a correct answer Continue becomes enabled and completes the step", async () => {
    const user = userEvent.setup();
    const onCompleted = vi.fn();
    vi.mocked(postAnswer).mockResolvedValue(result());
    vi.mocked(completeStep).mockResolvedValue(undefined);
    render(<Harness step={choiceOnly} onCompleted={onCompleted} />);
    expect(continueBtn().disabled).toBe(true);
    await user.click(screen.getByRole("radio", { name: "Learning tools" }));
    await user.click(screen.getByRole("button", { name: "Check" }));
    await waitFor(() => expect(continueBtn().disabled).toBe(false));
    await user.click(continueBtn());
    expect(completeStep).toHaveBeenCalledWith("tok", "s1");
    await waitFor(() => expect(onCompleted).toHaveBeenCalled());
  });

  it("a step without questions can be continued at once", () => {
    render(<Harness step={{ id: "s2", title: "Team", body: "x", questions: [] }} />);
    expect(continueBtn().disabled).toBe(false);
  });

  it("text question: Continue is disabled until an answer has been sent; no try counter", async () => {
    const user = userEvent.setup();
    vi.mocked(postAnswer).mockResolvedValue(result({ attemptsLeft: 199 }));
    render(<Harness step={textOnly} />);
    expect(continueBtn().disabled).toBe(true);
    expect(screen.queryByText(/try \d of 3/i)).toBeNull();
    const box = screen.getByRole("textbox", { name: "What do you look forward to?" });
    const save = screen.getByRole("button", { name: "Save answer" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    await user.type(box, "   ");
    expect(save.disabled).toBe(true);
    await user.type(box, "Meeting the team");
    await user.click(save);
    expect(postAnswer).toHaveBeenCalledWith("tok", "q2", { text: "Meeting the team" });
    await waitFor(() => expect(continueBtn().disabled).toBe(false));
    expect(statusOf("What do you look forward to?").textContent).toContain("Answer saved");
    expect(screen.queryByText(/try \d of 3/i)).toBeNull();
  });

  it("a question that is already correct is shown as answered (from progress) and not editable", () => {
    render(
      <Harness
        step={choiceOnly}
        initial={{
          completedStepIds: [],
          questions: { q1: { attempts: 1, correct: true, answer: { optionId: "o2" }, solution: null, explanation: "" } },
        }}
      />,
    );
    const chosen = screen.getByRole("radio", { name: "Learning tools" }) as HTMLInputElement;
    expect(chosen.checked).toBe(true);
    expect(chosen.disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Check" })).toBeNull();
    expect(statusOf("What do we build?").textContent).toContain("Correct");
    expect(continueBtn().disabled).toBe(false);
  });

  it("a question whose tries were used up shows the correct answer after a reload", () => {
    render(
      <Harness
        step={choiceOnly}
        initial={{
          completedStepIds: [],
          questions: { q1: { attempts: 3, correct: false, answer: { optionId: "o1" }, solution: { optionId: "o2" }, explanation: "We make apps." } },
        }}
      />,
    );
    expect(screen.getByText("Correct answer: Learning tools")).toBeTruthy();
    expect(screen.getByText("We make apps.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Check" })).toBeNull();
    expect(continueBtn().disabled).toBe(false);
  });

  it("continues the try count after a reload", () => {
    render(
      <Harness
        step={choiceOnly}
        initial={{ completedStepIds: [], questions: { q1: { attempts: 1, correct: false, answer: { optionId: "o1" }, solution: null, explanation: "" } } }}
      />,
    );
    expect(screen.getByText("Try 2 of 3")).toBeTruthy();
    expect((screen.getByRole("radio", { name: "Boats" }) as HTMLInputElement).disabled).toBe(false);
  });

  it("keyboard only: select with arrow keys, submit with Enter, result announced in a status region", async () => {
    const user = userEvent.setup();
    vi.mocked(postAnswer).mockResolvedValue(result());
    render(<Harness step={choiceOnly} />);
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Boats" }));
    await user.keyboard(" ");
    await user.keyboard("{ArrowDown}");
    expect((screen.getByRole("radio", { name: "Learning tools" }) as HTMLInputElement).checked).toBe(true);
    await user.keyboard("{Enter}");
    expect(postAnswer).toHaveBeenCalledWith("tok", "q1", { optionId: "o2" });
    await waitFor(() => expect(statusOf("What do we build?").textContent).toContain("Correct"));
  });

  it("text answer with <script> is rendered as text", async () => {
    const evil = '<script>window.__pwned = true</script><img src=x onerror="window.__pwned=true">';
    const { container } = render(
      <Harness
        step={{ ...textOnly, title: evil, body: evil, questions: [{ id: "q2", type: "text", prompt: evil }] }}
        initial={{ completedStepIds: [], questions: { q2: { attempts: 1, correct: true, answer: { text: evil }, solution: null, explanation: "" } } }}
      />,
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(evil);
    expect((window as unknown as { __pwned?: boolean }).__pwned).toBeUndefined();
  });

  it("server error shows an alert and does not change state", async () => {
    const user = userEvent.setup();
    vi.mocked(postAnswer).mockRejectedValue(new ApiError(500, "Something went wrong. Please try again."));
    render(<Harness step={choiceOnly} />);
    await user.click(screen.getByRole("radio", { name: "Boats" }));
    await user.click(screen.getByRole("button", { name: "Check" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/went wrong/i);
    expect(statusOf("What do we build?").textContent).toBe("");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect((screen.getByRole("radio", { name: "Boats" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText("Try 1 of 3")).toBeTruthy();
  });

  it("an error when completing the step is shown as an alert", async () => {
    const user = userEvent.setup();
    const onCompleted = vi.fn();
    vi.mocked(completeStep).mockRejectedValue(new ApiError(500, "Something went wrong. Please try again."));
    render(<Harness step={{ id: "s2", title: "Team", body: "x", questions: [] }} onCompleted={onCompleted} />);
    await user.click(continueBtn());
    expect((await screen.findByRole("alert")).textContent).toMatch(/could not continue/i);
    expect(onCompleted).not.toHaveBeenCalled();
  });

  it("splits the step text on blank lines into paragraphs and keeps single line breaks", () => {
    const { container } = render(<Harness step={{ ...s1, body: "First para\nsame para\n\n\nSecond para", questions: [] }} />);
    const ps = [...container.querySelectorAll("article p")].filter((p) => /para/.test(p.textContent ?? ""));
    expect(ps.map((p) => p.textContent)).toEqual(["First para\nsame para", "Second para"]);
    for (const p of ps) expect(p.className).toMatch(/whitespace-pre-wrap/);
  });

  it("a 409 on an answer asks the shell to reload and shows no result or alert of its own", async () => {
    const user = userEvent.setup();
    const session = { conflict: vi.fn(), linkInvalid: vi.fn() };
    vi.mocked(postAnswer).mockRejectedValue(new ApiError(409, "Something went wrong. Please try again.", "tries_exhausted"));
    render(<Harness step={choiceOnly} session={session} />);
    await user.click(screen.getByRole("radio", { name: "Boats" }));
    await user.click(screen.getByRole("button", { name: "Check" }));
    await waitFor(() => expect(session.conflict).toHaveBeenCalledTimes(1));
    expect(session.linkInvalid).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(statusOf("What do we build?").textContent).toBe("");
  });

  it("a 404 link_invalid on an answer reports the link as not working", async () => {
    const user = userEvent.setup();
    const session = { conflict: vi.fn(), linkInvalid: vi.fn() };
    vi.mocked(postAnswer).mockRejectedValue(new ApiError(404, "Something went wrong. Please try again.", "link_invalid"));
    render(<Harness step={choiceOnly} session={session} />);
    await user.click(screen.getByRole("radio", { name: "Boats" }));
    await user.click(screen.getByRole("button", { name: "Check" }));
    await waitFor(() => expect(session.linkInvalid).toHaveBeenCalledTimes(1));
    expect(session.conflict).not.toHaveBeenCalled();
  });

  it("a 409 on Continue asks the shell to reload instead of showing an alert", async () => {
    const user = userEvent.setup();
    const session = { conflict: vi.fn(), linkInvalid: vi.fn() };
    const onCompleted = vi.fn();
    vi.mocked(completeStep).mockRejectedValue(new ApiError(409, "Something went wrong. Please try again.", "step_not_ready"));
    render(<Harness step={{ id: "s2", title: "Team", body: "x", questions: [] }} session={session} onCompleted={onCompleted} />);
    await user.click(continueBtn());
    await waitFor(() => expect(session.conflict).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onCompleted).not.toHaveBeenCalled();
  });
});
