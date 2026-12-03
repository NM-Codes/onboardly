import type { AdminAnswerRow, AdminOnboardingDto, OnboardingContent, TemplateDto } from "@shared/types";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api";
import { OnboardingProgress } from "./OnboardingProgress";

vi.mock("../../api", async (orig) => ({
  ...(await orig<typeof import("../../api")>()),
  getTemplate: vi.fn(),
  getOnboardingProgress: vi.fn(),
  completeStepForStudent: vi.fn(),
}));
import { completeStepForStudent, getOnboardingProgress, getTemplate } from "../../api";

const onboarding: OnboardingContent = {
  categories: [
    {
      id: "k3f9", title: "Before you start", steps: [
        {
          id: "w81m", title: "Welcome", body: "", questions: [
            { id: "q5n2", type: "choice", prompt: "Which day?", explanation: "", options: [{ id: "o9d4", text: "Mon" }, { id: "oa31", text: "Fri" }], correctOptionId: "o9d4" },
            { id: "q7t1", type: "text", prompt: "What do you hope to learn?" },
          ],
        },
        {
          id: "a7zq", title: "Tools", body: "", questions: [
            { id: "q2r6", type: "order", prompt: "Order the day", explanation: "", items: [{ id: "i1", text: "a" }, { id: "i2", text: "b" }, { id: "i3", text: "c" }] },
            { id: "q8m3", type: "choice", prompt: "Which chat?", explanation: "", options: [{ id: "o1", text: "Slack" }, { id: "o2", text: "Mail" }], correctOptionId: "o1" },
          ],
        },
      ],
    },
    { id: "m2pp", title: "First day", steps: [{ id: "z4ck", title: "Meet the team", body: "", questions: [] }] },
  ],
};
const template = { onboarding } as TemplateDto;

const row = (over: Partial<AdminAnswerRow>): AdminAnswerRow => ({
  questionId: "q5n2", stepId: "w81m", stepTitle: "Welcome", type: "choice", prompt: "Which day?",
  attempts: 1, correct: true, triesUsedUp: false, firstTryCorrect: true, answer: { optionId: "o9d4" }, ...over,
});

const progress = (over: Partial<AdminOnboardingDto> = {}): AdminOnboardingDto => ({
  notes: "", completedStepIds: [], byHandlerStepIds: [], answers: [], ...over,
});

const stepCard = (title: string) => screen.getByRole("heading", { name: title }).closest("li")!;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getTemplate).mockResolvedValue(template);
});

describe("OnboardingProgress", () => {
  it("shows an empty state when the student has not started, with every step listed as not started", async () => {
    vi.mocked(getOnboardingProgress).mockResolvedValue(progress());
    render(<OnboardingProgress placementId={7} />);
    expect(screen.getByRole("status").textContent).toMatch(/loading/i);
    expect(await screen.findByText("The student has not started yet.")).toBeTruthy();
    expect(getOnboardingProgress).toHaveBeenCalledWith(7);
    expect(screen.getByText(/0 of 3 steps done/i)).toBeTruthy();
    expect(within(stepCard("Welcome")).getByText("Not started")).toBeTruthy();
    expect(within(stepCard("Meet the team")).getByText("Not started")).toBeTruthy();
  });

  it("shows progress per step and the result of each question", async () => {
    vi.mocked(getOnboardingProgress).mockResolvedValue(progress({
      completedStepIds: ["w81m", "z4ck"],
      byHandlerStepIds: ["z4ck"],
      answers: [
        row({}),
        row({ questionId: "q7t1", type: "text", prompt: "What do you hope to learn?", attempts: 1, correct: true, firstTryCorrect: null, answer: { text: "React\nand SQL" } }),
        row({ questionId: "q2r6", stepId: "a7zq", stepTitle: "Tools", type: "order", attempts: 3, correct: false, triesUsedUp: true, firstTryCorrect: false, answer: { order: ["i2", "i1", "i3"] } }),
        row({ questionId: "q8m3", stepId: "a7zq", stepTitle: "Tools", attempts: 2, correct: true, firstTryCorrect: false, answer: { optionId: "o1" } }),
      ],
    }));
    render(<OnboardingProgress placementId={7} />);

    await screen.findByRole("heading", { name: "Welcome" });
    expect(screen.getByText(/2 of 3 steps done/i)).toBeTruthy();
    const welcome = stepCard("Welcome");
    expect(within(welcome).getByText("Completed")).toBeTruthy();
    expect(within(welcome).getByText("Correct on first try")).toBeTruthy();
    expect(within(welcome).getByText(/React\s+and SQL/)).toBeTruthy();
    expect(within(welcome).queryByRole("button", { name: /let them continue/i })).toBeNull();

    const tools = stepCard("Tools");
    expect(within(tools).getByText("In progress")).toBeTruthy();
    expect(within(tools).getByText("Used all 3 tries")).toBeTruthy();
    expect(within(tools).getByText("Needed 2 tries")).toBeTruthy();

    const meet = stepCard("Meet the team");
    expect(within(meet).getByText(/completed by you/i)).toBeTruthy();
    expect(screen.queryByText("The student has not started yet.")).toBeNull();
  });

  it("renders free-text answers as text, never as HTML, and leaves the notes to the Notes tab", async () => {
    const evil = '<script>alert(1)</script><img src=x onerror="alert(2)">';
    vi.mocked(getOnboardingProgress).mockResolvedValue(progress({
      notes: `Notes ${evil}`,
      answers: [row({ questionId: "q7t1", type: "text", prompt: "What do you hope to learn?", firstTryCorrect: null, answer: { text: evil } })],
    }));
    const { container } = render(<OnboardingProgress placementId={7} />);
    expect(await screen.findByText(evil)).toBeTruthy();
    expect(screen.queryByText(`Notes ${evil}`)).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
  });

  it("Let them continue completes the step for the student and updates the row", async () => {
    const user = userEvent.setup();
    vi.mocked(getOnboardingProgress)
      .mockResolvedValueOnce(progress({ answers: [row({ correct: false, firstTryCorrect: false, attempts: 3, triesUsedUp: true })] }))
      .mockResolvedValueOnce(progress({ completedStepIds: ["w81m"], byHandlerStepIds: ["w81m"] }));
    vi.mocked(completeStepForStudent).mockResolvedValue();
    const onChanged = vi.fn();
    render(<OnboardingProgress placementId={7} onChanged={onChanged} />);

    await user.click(await screen.findByRole("button", { name: "Let them continue: Welcome" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Yes, let them continue" }));
    expect(completeStepForStudent).toHaveBeenCalledWith(7, "w81m");
    await waitFor(() => expect(within(stepCard("Welcome")).getByText(/completed by you/i)).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Let them continue: Welcome" })).toBeNull();
    expect(getOnboardingProgress).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/1 of 3 steps done/i)).toBeTruthy();
    // focus is not lost when the button disappears
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Welcome" }));
    expect(screen.getByText(/Welcome.*marked as done/i)).toBeTruthy();
    // the page around it can refresh its own counts
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("asks for confirmation before Let them continue; Cancel does nothing and returns focus", async () => {
    const user = userEvent.setup();
    vi.mocked(getOnboardingProgress).mockResolvedValue(progress());
    render(<OnboardingProgress placementId={7} />);
    const trigger = await screen.findByRole("button", { name: "Let them continue: Welcome" });
    await user.click(trigger);
    expect(completeStepForStudent).not.toHaveBeenCalled();
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toMatch(/cannot be undone/i);
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Cancel" }));
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(completeStepForStudent).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Let them continue: Welcome" }));
  });

  it("shows an error from Let them continue in a role=alert and keeps the button", async () => {
    const user = userEvent.setup();
    vi.mocked(getOnboardingProgress).mockResolvedValue(progress());
    vi.mocked(completeStepForStudent).mockRejectedValue(new ApiError(404, "Not found"));
    render(<OnboardingProgress placementId={7} />);
    await user.click(await screen.findByRole("button", { name: "Let them continue: Tools" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Yes, let them continue" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Not found");
    expect(screen.getByRole("button", { name: "Let them continue: Tools" })).toBeTruthy();
  });

  it("shows a load error with Try again", async () => {
    const user = userEvent.setup();
    vi.mocked(getOnboardingProgress).mockRejectedValueOnce(new ApiError(500, "Something went wrong. Please try again."));
    render(<OnboardingProgress placementId={7} />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/something went wrong/i);
    vi.mocked(getOnboardingProgress).mockResolvedValue(progress());
    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("The student has not started yet.")).toBeTruthy();
  });

  it("says so when the template has no steps", async () => {
    vi.mocked(getTemplate).mockResolvedValue({ onboarding: { categories: [] } } as unknown as TemplateDto);
    vi.mocked(getOnboardingProgress).mockResolvedValue(progress());
    render(<MemoryRouter><OnboardingProgress placementId={7} /></MemoryRouter>);
    expect(await screen.findByText(/no onboarding steps yet/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: /add them under onboarding/i }).getAttribute("href")).toBe("/admin/onboarding");
  });
});
