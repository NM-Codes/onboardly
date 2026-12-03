import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { StudentView } from "./StudentView";
import { result, view } from "./student/test-fixtures";

vi.mock("../api", async (orig) => ({
  ...(await orig<typeof import("../api")>()),
  getStudentView: vi.fn(),
  completeStep: vi.fn(),
  postAnswer: vi.fn(),
  saveNotes: vi.fn(),
}));
import { completeStep, getStudentView, postAnswer } from "../api";

const renderPage = (path = "/s/tok123") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/s/:token/:stepId?" element={<StudentView />} />
      </Routes>
    </MemoryRouter>,
  );
const h1 = () => screen.findByRole("heading", { level: 1 });

beforeEach(() => vi.resetAllMocks());

describe("StudentView shell", () => {
  it("loads by the token in the URL and shows loading first", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    renderPage();
    expect(screen.getByRole("status").textContent).toMatch(/loading/i);
    await h1();
    expect(getStudentView).toHaveBeenCalledWith("tok123");
  });

  it("shows the company logo in the page banner", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    renderPage();
    await h1();
    expect(within(screen.getByRole("banner")).getByRole("img", { name: "Chas Academy" })).toBeTruthy();
  });

  it("sets a descriptive page title, also for an invalid link", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    const { unmount } = renderPage();
    await h1();
    expect(document.title).toBe("Your onboarding – Chas Academy");
    unmount();
    vi.mocked(getStudentView).mockRejectedValue(new ApiError(404, "x"));
    renderPage();
    await screen.findByText(/this link does not work/i);
    await waitFor(() => expect(document.title).toBe("Link not working – Onboardly"));
  });

  it("has a skip link to the main content and exactly one h1", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    const { container } = renderPage();
    await h1();
    expect(screen.getByRole("link", { name: /skip to main content/i }).getAttribute("href")).toBe("#main");
    expect(container.querySelector("main#main")).not.toBeNull();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("shows the section nav with every category and step", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    renderPage();
    await h1();
    const nav = screen.getByRole("navigation", { name: "Onboarding steps" });
    for (const t of ["Welcome & company", "Everyday & culture", "Who are we?", "Team & roles", "Communication", "Practical"]) {
      expect(within(nav).getByText(t), t).toBeTruthy();
    }
  });

  it("offers help: the supervisor and how to reach them", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    renderPage();
    await h1();
    const help = screen.getByRole("region", { name: /need help/i });
    expect(within(help).getByText("Sam Supervisor")).toBeTruthy();
    expect(within(help).getByRole("link", { name: "sam@example.com" }).getAttribute("href")).toBe("mailto:sam@example.com");
  });
});

describe("StudentView home", () => {
  it("greets the student by first name and starts at the first step", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    renderPage();
    expect((await h1()).textContent).toBe("Welcome, Maja!");
    expect(screen.getByRole("link", { name: "Start onboarding" }).getAttribute("href")).toBe("/s/tok123/s1");
  });

  it("links 'Continue where you left off' to the first incomplete step", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view({ progress: { questions: {}, completedStepIds: ["s1"] } }));
    renderPage();
    await h1();
    expect(screen.getByRole("link", { name: "Continue where you left off" }).getAttribute("href")).toBe("/s/tok123/s2");
  });

  it("shows one card per category with how many steps are done; locked categories are not links", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view({ progress: { questions: {}, completedStepIds: ["s1"] } }));
    renderPage();
    await h1();
    const cards = screen.getByRole("list", { name: "Categories" });
    const first = within(cards).getByRole("link", { name: /welcome & company/i });
    expect(first.textContent).toContain("1 of 2 done");
    expect(within(cards).queryByRole("link", { name: /everyday & culture/i })).toBeNull();
    expect(within(cards).getByText("Everyday & culture").closest("li")!.textContent).toContain("Locked");
  });

  it("shows overall progress in words", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view({ progress: { questions: {}, completedStepIds: ["s1"] } }));
    renderPage();
    await h1();
    const bar = screen.getByRole("progressbar", { name: /your progress/i });
    expect(bar.getAttribute("aria-valuetext")).toBe("1 of 4 steps");
  });
});

describe("StudentView routing", () => {
  it("opens a step by its id in the URL", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view({ progress: { questions: {}, completedStepIds: ["s1"] } }));
    renderPage("/s/tok123/s2");
    expect((await h1()).textContent).toBe("Team & roles");
  });

  it("redirects a locked stepId to the current step and says earlier steps must be finished first", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view({ progress: { questions: {}, completedStepIds: ["s1"] } }));
    renderPage("/s/tok123/s4");
    expect((await h1()).textContent).toBe("Team & roles");
    expect((await screen.findByText(/finish the earlier steps first/i)).closest('[role="status"]')).not.toBeNull();
  });

  it("redirects an unknown stepId the same way", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    renderPage("/s/tok123/nope");
    expect((await h1()).textContent).toBe("Who are we?");
    expect((await screen.findByText(/finish the earlier steps first/i)).closest('[role="status"]')).not.toBeNull();
  });

  it("opens Your internship, My notes and Reference", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    const { unmount } = renderPage("/s/tok123/_internship");
    expect((await h1()).textContent).toBe("Your internship");
    unmount();
    const r2 = renderPage("/s/tok123/_notes");
    expect((await h1()).textContent).toBe("My notes");
    r2.unmount();
    renderPage("/s/tok123/_reference");
    expect((await h1()).textContent).toBe("Reference");
  });

  it("Continue completes the step and opens the next one", async () => {
    const user = userEvent.setup();
    vi.mocked(getStudentView).mockResolvedValue(view({ progress: { questions: {}, completedStepIds: ["s1"] } }));
    vi.mocked(completeStep).mockResolvedValue(undefined);
    renderPage("/s/tok123/s2");
    await h1();
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(completeStep).toHaveBeenCalledWith("tok123", "s2");
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Communication"));
    const nav = screen.getByRole("navigation", { name: "Onboarding steps" });
    expect(within(nav).getByRole("link", { name: /team & roles/i }).textContent).toContain("Completed");
  });

  it("after the last step shows You're all set", async () => {
    const user = userEvent.setup();
    vi.mocked(getStudentView).mockResolvedValue(
      view({
        onboarding: { categories: [{ id: "c", title: "Only", steps: [{ id: "x", title: "Last", body: "", questions: [] }] }] },
      }),
    );
    vi.mocked(completeStep).mockResolvedValue(undefined);
    renderPage("/s/tok123/x");
    await h1();
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("You're all set"));
  });
});

describe("StudentView errors", () => {
  it("shows one neutral message for any invalid link (404) and nothing else", async () => {
    vi.mocked(getStudentView).mockRejectedValue(new ApiError(404, "Something went wrong. Please try again."));
    const { container } = renderPage();
    expect(await screen.findByText(/this link does not work\. please contact your placement coordinator\./i)).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Onboarding steps" })).toBeNull();
    expect(container.textContent).not.toMatch(/expired|revoked|disabled|not found|unknown/i);
  });

  it("shows a retryable alert for other errors", async () => {
    const user = userEvent.setup();
    vi.mocked(getStudentView).mockRejectedValueOnce(new ApiError(500, "Something went wrong. Please try again."));
    vi.mocked(getStudentView).mockResolvedValueOnce(view());
    renderPage();
    expect((await screen.findByRole("alert")).textContent).toMatch(/went wrong/i);
    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await h1()).toBeTruthy();
  });

  it("a 409 during an answer refetches silently and says the step was updated", async () => {
    const user = userEvent.setup();
    vi.mocked(getStudentView).mockResolvedValueOnce(view());
    vi.mocked(getStudentView).mockResolvedValueOnce(
      view({
        progress: {
          completedStepIds: [],
          questions: { q1: { attempts: 3, correct: false, answer: { optionId: "o1" }, solution: { optionId: "o2" }, explanation: "We make apps." } },
        },
      }),
    );
    vi.mocked(postAnswer).mockRejectedValue(new ApiError(409, "Something went wrong. Please try again.", "tries_exhausted"));
    renderPage("/s/tok123/s1");
    await h1();
    await user.click(screen.getByRole("radio", { name: "Boats" }));
    await user.click(screen.getByRole("button", { name: "Check" }));
    expect((await screen.findByText("This step was updated.")).closest('[role="status"]')).not.toBeNull();
    expect(await screen.findByText("Correct answer: Learning tools")).toBeTruthy();
    expect(screen.getByText("We make apps.")).toBeTruthy();
    expect(getStudentView).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/loading/i)).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Who are we?");
  });

  it.each(["unknown_question", "invalid_answer"])("a 400 %s (question changed or removed) refetches silently and says the step was updated", async (code) => {
    const user = userEvent.setup();
    vi.mocked(getStudentView).mockResolvedValue(view());
    vi.mocked(postAnswer).mockRejectedValue(new ApiError(400, "Something went wrong. Please try again.", code));
    renderPage("/s/tok123/s1");
    await h1();
    await user.click(screen.getByRole("radio", { name: "Boats" }));
    await user.click(screen.getByRole("button", { name: "Check" }));
    expect((await screen.findByText("This step was updated.")).closest('[role="status"]')).not.toBeNull();
    expect(getStudentView).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Who are we?");
  });

  it("a 404 link_invalid mid-session shows the neutral link-not-working page", async () => {
    const user = userEvent.setup();
    vi.mocked(getStudentView).mockResolvedValue(view());
    vi.mocked(postAnswer).mockRejectedValue(new ApiError(404, "Something went wrong. Please try again.", "link_invalid"));
    renderPage("/s/tok123/s1");
    await h1();
    await user.click(screen.getByRole("radio", { name: "Boats" }));
    await user.click(screen.getByRole("button", { name: "Check" }));
    expect(await screen.findByText(/this link does not work/i)).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Onboarding steps" })).toBeNull();
  });
});

describe("StudentView progress", () => {
  it("updates the progress bar after the step's questions are answered and the step is completed", async () => {
    const user = userEvent.setup();
    vi.mocked(getStudentView).mockResolvedValue(view());
    vi.mocked(postAnswer).mockResolvedValueOnce(result());
    vi.mocked(postAnswer).mockResolvedValueOnce(result({ attemptsLeft: 199 }));
    vi.mocked(completeStep).mockResolvedValue(undefined);
    renderPage("/s/tok123/s1");
    await h1();
    const bar = () => screen.getByRole("progressbar", { name: /your progress/i });
    expect(bar().getAttribute("aria-valuetext")).toBe("0 of 4 steps");
    await user.click(screen.getByRole("radio", { name: "Learning tools" }));
    await user.click(screen.getByRole("button", { name: "Check" }));
    await user.type(await screen.findByRole("textbox", { name: "What do you look forward to?" }), "The team");
    await user.click(screen.getByRole("button", { name: "Save answer" }));
    await waitFor(() => expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(false));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Team & roles"));
    expect(bar().getAttribute("aria-valuetext")).toBe("1 of 4 steps");
  });
});
