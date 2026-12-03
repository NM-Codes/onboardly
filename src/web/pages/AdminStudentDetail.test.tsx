import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { pathname, placement, progress, renderAdmin, template } from "./admin/test-fixtures";

vi.mock("../api", async (orig) => ({
  ...(await orig<typeof import("../api")>()),
  listPlacements: vi.fn(),
  getPlacement: vi.fn(), updatePlacement: vi.fn(), deletePlacement: vi.fn(),
  regenerateLink: vi.fn(), revokeLink: vi.fn(),
  addChecklistItem: vi.fn(), updateChecklistItem: vi.fn(), deleteChecklistItem: vi.fn(),
  getTemplate: vi.fn(), getOnboardingProgress: vi.fn(), completeStepForStudent: vi.fn(),
}));
import * as api from "../api";

const LINK = "https://onboardly.example.com/s/NewTokenNewTokenNewTok";
const onboarding = {
  categories: [{
    id: "k3f9", title: "Start", steps: [
      { id: "w81m", title: "Welcome", body: "", questions: [{ id: "q1", type: "choice" as const, prompt: "Day?", explanation: "", options: [{ id: "o1", text: "Mon" }, { id: "o2", text: "Fri" }], correctOptionId: "o1" }] },
      { id: "a7zq", title: "Tools", body: "", questions: [] },
    ],
  }],
};

const renderTab = (tab = "") => renderAdmin(`/admin/students/7${tab ? `/${tab}` : ""}`);
const tabs = () => screen.getByRole("navigation", { name: "Student sections" });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listPlacements).mockResolvedValue([placement()]);
  vi.mocked(api.getTemplate).mockResolvedValue(template({ onboarding }));
  vi.mocked(api.getOnboardingProgress).mockResolvedValue(progress({ notes: "Met my buddy" }));
  vi.mocked(api.getPlacement).mockResolvedValue(placement({ stepsDone: 1, stepsTotal: 2 }));
});

describe("AdminStudentDetail layout", () => {
  it("redirects the bare student route to Overview and shows the header and tabs", async () => {
    renderTab();
    expect(screen.getByText(/loading student/i)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Student" })).toBeTruthy();
    expect(await screen.findByRole("heading", { level: 1, name: "Maja Lindqvist" })).toBeTruthy();
    await waitFor(() => expect(pathname()).toBe("/admin/students/7/overview"));
    expect(document.title).toBe("Maja Lindqvist – Onboardly");
    expect(screen.getByText("Fullstack JavaScript · Chas Academy")).toBeTruthy();
    expect(screen.getByText(/12 Jan 2026/)).toBeTruthy();
    const names = within(tabs()).getAllByRole("link").map((l) => l.textContent);
    expect(names).toEqual(["Overview", "Agreement", "Answers", "Notes & checklist", "Link"]);
    expect(within(tabs()).getByRole("link", { name: "Overview" }).getAttribute("aria-current")).toBe("page");
    expect(api.getPlacement).toHaveBeenCalledWith(7);
  });

  it("shows an alert when the student cannot be loaded", async () => {
    vi.mocked(api.getPlacement).mockRejectedValue(new ApiError(404, "Not found"));
    renderTab("overview");
    expect((await within(screen.getByRole("main")).findByRole("alert")).textContent).toMatch(/student not found/i);
  });

  it("switching tabs shows only that part", async () => {
    const user = userEvent.setup();
    renderTab("overview");
    await screen.findByRole("heading", { level: 1, name: "Maja Lindqvist" });
    expect(screen.queryByLabelText("Student name")).toBeNull();
    await user.click(within(tabs()).getByRole("link", { name: "Agreement" }));
    expect(await screen.findByLabelText("Student name")).toHaveProperty("value", "Maja Lindqvist");
    expect(pathname()).toBe("/admin/students/7/agreement");
    expect(within(tabs()).getByRole("link", { name: "Agreement" }).getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("checkbox", { name: /Sign NDA/ })).toBeNull();
  });
});

describe("Overview tab", () => {
  it("summarises the progress: steps done, the current step and questions with all tries used", async () => {
    vi.mocked(api.getOnboardingProgress).mockResolvedValue(progress({
      completedStepIds: ["w81m"],
      answers: [{ questionId: "q1", stepId: "w81m", stepTitle: "Welcome", type: "choice", prompt: "Day?", attempts: 3, correct: false, triesUsedUp: true, firstTryCorrect: false, answer: { optionId: "o2" } }],
    }));
    renderTab("overview");
    const overview = await screen.findByRole("region", { name: "Progress" });
    expect(await within(overview).findByText("1 of 2 steps done")).toBeTruthy();
    expect(within(overview).getByText("Tools")).toBeTruthy();
    expect(within(overview).getByText(/1 question with all tries used/i)).toBeTruthy();
    expect(within(screen.getByRole("main")).getByRole("link", { name: /see answers/i }).getAttribute("href")).toBe("/admin/students/7/answers");
  });
});

describe("Agreement tab", () => {
  it("edits First day and Also agreed", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getPlacement).mockResolvedValue(placement({ firstDayInfo: "Come at 9", studentInfo: "Remote on Fridays" }));
    vi.mocked(api.updatePlacement).mockResolvedValue(placement());
    renderTab("agreement");
    const first = await screen.findByLabelText("First day");
    expect(first).toHaveProperty("value", "Come at 9");
    expect(screen.getByLabelText("Address")).toHaveProperty("value", "Main St 1");
    const also = screen.getByLabelText("Also agreed");
    expect(also).toHaveProperty("value", "Remote on Fridays");
    await user.clear(first);
    await user.type(first, "Meet at reception");
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() =>
      expect(api.updatePlacement).toHaveBeenCalledWith(7, expect.objectContaining({ firstDayInfo: "Meet at reception", studentInfo: "Remote on Fridays" })),
    );
  });

  it("saves edited fields with PATCH and updates the header", async () => {
    const user = userEvent.setup();
    vi.mocked(api.updatePlacement).mockImplementation(async (_id, patch) => placement(patch));
    renderTab("agreement");
    const name = await screen.findByLabelText("Student name");
    await user.clear(name);
    await user.type(name, "Maja L");
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(api.updatePlacement).toHaveBeenCalledTimes(1));
    const [id, patch] = vi.mocked(api.updatePlacement).mock.calls[0]!;
    expect(id).toBe(7);
    expect(patch).toMatchObject({ studentName: "Maja L", startDate: "2026-01-12", endDate: "2026-03-20", schedule: "9-17" });
    expect(await screen.findByText(/changes saved/i)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Maja L" })).toBeTruthy();
  });

  it("asks before leaving the tab with unsaved changes", async () => {
    const user = userEvent.setup();
    renderTab("agreement");
    await user.type(await screen.findByLabelText("Address"), " B");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await user.click(within(tabs()).getByRole("link", { name: "Answers" }));
    expect(confirm).toHaveBeenCalled();
    expect(pathname()).toBe("/admin/students/7/agreement");
    expect(screen.getByLabelText("Address")).toHaveProperty("value", "Main St 1 B");
    confirm.mockReturnValue(true);
    await user.click(within(tabs()).getByRole("link", { name: "Answers" }));
    expect(pathname()).toBe("/admin/students/7/answers");
    confirm.mockRestore();
  });

  it("does not ask when nothing was changed", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm");
    renderTab("agreement");
    await screen.findByLabelText("Address");
    await user.click(within(tabs()).getByRole("link", { name: "Answers" }));
    expect(confirm).not.toHaveBeenCalled();
    expect(pathname()).toBe("/admin/students/7/answers");
    confirm.mockRestore();
  });

  it("rejects an end date before the start date without calling the API", async () => {
    const user = userEvent.setup();
    renderTab("agreement");
    const end = await screen.findByLabelText("End date");
    await user.clear(end);
    await user.type(end, "2025-01-01");
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/end date cannot be before/i);
    expect(api.updatePlacement).not.toHaveBeenCalled();
  });
});

describe("Answers tab", () => {
  it("shows the answers per step with Let them continue, but not the notes", async () => {
    renderTab("answers");
    const section = await screen.findByRole("region", { name: "Answers" });
    expect(await within(section).findByRole("heading", { name: "Welcome" })).toBeTruthy();
    expect(within(section).getByRole("button", { name: "Let them continue: Welcome" })).toBeTruthy();
    expect(within(section).queryByText("Met my buddy")).toBeNull();
    expect(api.getOnboardingProgress).toHaveBeenCalledWith(7);
  });
});

describe("Notes & checklist tab", () => {
  it("shows the student's notes as text and the checklist with text status", async () => {
    renderTab("notes");
    const notes = await screen.findByRole("region", { name: "Student's notes" });
    expect(await within(notes).findByText("Met my buddy")).toBeTruthy();
    const done = await screen.findByRole("checkbox", { name: /Sign NDA/ });
    expect(done.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("checkbox", { name: /Get laptop/ }).getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText("Done", { selector: "[data-status]" })).toBeTruthy();
    expect(screen.getByText("Pending", { selector: "[data-status]" })).toBeTruthy();
    expect(screen.getByText(/by h@example.com/)).toBeTruthy();
  });

  it("ticking an item sends PATCH {done:true} and updates the status", async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateChecklistItem).mockResolvedValue({
      id: 12, label: "Get laptop", description: "From IT", position: 1, doneAt: "2026-01-06T09:00:00.000Z", doneBy: "dev@example.com",
    });
    renderTab("notes");
    await user.click(await screen.findByRole("checkbox", { name: /Get laptop/ }));
    await waitFor(() => expect(api.updateChecklistItem).toHaveBeenCalledWith(7, 12, { done: true }));
    await waitFor(() => expect(screen.getAllByText("Done", { selector: "[data-status]" })).toHaveLength(2));
  });

  it("unticking sends {done:false}", async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateChecklistItem).mockResolvedValue({ id: 11, label: "Sign NDA", description: "", position: 0, doneAt: null, doneBy: null });
    renderTab("notes");
    await user.click(await screen.findByRole("checkbox", { name: /Sign NDA/ }));
    await waitFor(() => expect(api.updateChecklistItem).toHaveBeenCalledWith(7, 11, { done: false }));
    await waitFor(() => expect(screen.getAllByText("Pending", { selector: "[data-status]" })).toHaveLength(2));
  });

  it("shows a role=alert and keeps the old status when ticking fails", async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateChecklistItem).mockRejectedValue(new ApiError(500, "Something went wrong. Please try again."));
    renderTab("notes");
    await user.click(await screen.findByRole("checkbox", { name: /Get laptop/ }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/went wrong/i);
    expect(screen.getByRole("checkbox", { name: /Get laptop/ }).getAttribute("aria-checked")).toBe("false");
  });

  it("adds and deletes checklist items", async () => {
    const user = userEvent.setup();
    vi.mocked(api.addChecklistItem).mockResolvedValue({ id: 13, label: "Meet team", description: "", position: 2, doneAt: null, doneBy: null });
    vi.mocked(api.deleteChecklistItem).mockResolvedValue(undefined);
    renderTab("notes");
    await user.type(await screen.findByLabelText("New checklist item"), "Meet team");
    await user.click(screen.getByRole("button", { name: /add item/i }));
    await waitFor(() => expect(api.addChecklistItem).toHaveBeenCalledWith(7, { label: "Meet team", description: "" }));
    expect(await screen.findByRole("checkbox", { name: /Meet team/ })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Remove checklist item Get laptop" }));
    await waitFor(() => expect(api.deleteChecklistItem).toHaveBeenCalledWith(7, 12));
    await waitFor(() => expect(screen.queryByRole("checkbox", { name: /Get laptop/ })).toBeNull());
  });
});

describe("Link tab", () => {
  it("'New link' regenerates, shows the new link once and copies it", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    vi.mocked(api.regenerateLink).mockResolvedValue({ link: LINK });
    renderTab("link");
    await user.click(await screen.findByRole("button", { name: /new link/i }));
    expect(await screen.findByText(LINK)).toBeTruthy();
    expect(screen.getByText(/old link no longer works/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: /email link to maja lindqvist/i })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /copy link/i }));
    expect(writeText).toHaveBeenCalledWith(LINK);
  });

  it("'Disable link' revokes and shows a text status", async () => {
    const user = userEvent.setup();
    vi.mocked(api.revokeLink).mockResolvedValue(undefined);
    renderTab("link");
    await user.click(await screen.findByRole("button", { name: /disable link/i }));
    await waitFor(() => expect(api.revokeLink).toHaveBeenCalledWith(7));
    expect(await within(screen.getByRole("main")).findAllByText(/link disabled/i)).not.toHaveLength(0);
  });

  it("delete requires confirmation, then returns to the list without the student", async () => {
    const user = userEvent.setup();
    // Like the server: once deleted, the student is no longer in the list (the Students page refetches it).
    vi.mocked(api.deletePlacement).mockImplementation(async () => {
      vi.mocked(api.listPlacements).mockResolvedValue([]);
    });
    renderTab("link");
    await user.click(await screen.findByRole("button", { name: "Delete student" }));
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText(/also removes/i)).toBeTruthy();
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(api.deletePlacement).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: /delete permanently/i }));
    await waitFor(() => expect(api.deletePlacement).toHaveBeenCalledWith(7));
    expect(await screen.findByText(/no students yet/i)).toBeTruthy();
    expect(pathname()).toBe("/admin/students");
    // the refetch on the Students page has answered and the student stays gone
    await waitFor(() => expect(api.listPlacements).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("link", { name: /Maja Lindqvist/ })).toBeNull();
  });

  it("a list request that was in flight during the delete cannot bring the student back", async () => {
    const user = userEvent.setup();
    let answerStale!: (v: ReturnType<typeof placement>[]) => void;
    vi.mocked(api.listPlacements).mockReturnValueOnce(new Promise((r) => (answerStale = r)));
    vi.mocked(api.deletePlacement).mockImplementation(async () => {
      vi.mocked(api.listPlacements).mockResolvedValue([]);
    });
    renderTab("link");
    await user.click(await screen.findByRole("button", { name: "Delete student" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: /delete permanently/i }));
    expect(await screen.findByText(/no students yet/i)).toBeTruthy();
    answerStale([placement()]);
    await waitFor(() => expect(api.listPlacements).toHaveBeenCalledTimes(2));
    await Promise.resolve();
    expect(screen.queryByRole("link", { name: /Maja Lindqvist/ })).toBeNull();
    expect(screen.getByText(/no students yet/i)).toBeTruthy();
  });

  it("cancel closes the confirmation without deleting", async () => {
    const user = userEvent.setup();
    renderTab("link");
    await user.click(await screen.findByRole("button", { name: "Delete student" }));
    await user.click(screen.getByRole("button", { name: /cancel/i }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(api.deletePlacement).not.toHaveBeenCalled();
  });

  it("shows a role=alert and stays on the page when deleting fails", async () => {
    const user = userEvent.setup();
    vi.mocked(api.deletePlacement).mockRejectedValue(new ApiError(500, "Something went wrong. Please try again."));
    renderTab("link");
    await user.click(await screen.findByRole("button", { name: "Delete student" }));
    await user.click(screen.getByRole("button", { name: /delete permanently/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/went wrong/i);
    expect(pathname()).toBe("/admin/students/7/link");
  });
});
