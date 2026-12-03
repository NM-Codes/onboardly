import type { PlacementDto, TemplateDto } from "@shared/types";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { AdminStudentDetail } from "./AdminStudentDetail";

vi.mock("../api", async (orig) => ({
  ...(await orig<typeof import("../api")>()),
  getPlacement: vi.fn(), updatePlacement: vi.fn(), deletePlacement: vi.fn(),
  regenerateLink: vi.fn(), revokeLink: vi.fn(),
  addChecklistItem: vi.fn(), updateChecklistItem: vi.fn(), deleteChecklistItem: vi.fn(),
  getTemplate: vi.fn(), getOnboardingProgress: vi.fn(), completeStepForStudent: vi.fn(),
}));
import * as api from "../api";

const LINK = "https://onboardly.example.com/s/NewTokenNewTokenNewTok";

const placement = (over: Partial<PlacementDto> = {}): PlacementDto => ({
  id: 7, studentName: "Maja Lindqvist", studentEmail: "maja@example.com",
  startDate: "2026-01-12", endDate: "2026-03-20", project: "Build a thing", learningGoals: "Learn", studentInfo: "",
  school: "Chas Academy", programme: "Fullstack JavaScript", stepsDone: 0, stepsTotal: 0,
  companyName: "Chas Academy", companyInfo: "", companyWebsite: "https://chasacademy.se", resources: [],
  contactName: "", contactEmail: "", contactPhone: "", locationType: "hybrid", address: "Main St 1", schedule: "9-17",
  firstDayInfo: "", glossary: "", faq: [],
  linkRevokedAt: null,
  checklist: [
    { id: 11, label: "Sign NDA", description: "", position: 0, doneAt: "2026-01-05T10:00:00.000Z", doneBy: "h@example.com" },
    { id: 12, label: "Get laptop", description: "From IT", position: 1, doneAt: null, doneBy: null },
  ],
  ...over,
});

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/admin/students/7"]}>
      <Routes>
        <Route path="/admin/students/:id" element={<AdminStudentDetail />} />
        <Route path="/admin/students" element={<p>STUDENT LIST PAGE</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.getTemplate).mockResolvedValue({
    onboarding: { categories: [{ id: "k3f9", title: "Start", steps: [{ id: "w81m", title: "Welcome", body: "", questions: [] }] }] },
  } as unknown as TemplateDto);
  vi.mocked(api.getOnboardingProgress).mockResolvedValue({ notes: "Met my buddy", completedStepIds: [], byHandlerStepIds: [], answers: [] });
});

describe("AdminStudentDetail", () => {
  it("shows the student's onboarding progress, notes and Let them continue on the page", async () => {
    vi.mocked(api.getPlacement).mockResolvedValue(placement());
    renderPage();
    const section = await screen.findByRole("region", { name: "Onboarding progress" });
    expect(await within(section).findByRole("heading", { name: "Welcome" })).toBeTruthy();
    expect(within(section).getByText("Met my buddy")).toBeTruthy();
    expect(within(section).getByRole("button", { name: "Let them continue: Welcome" })).toBeTruthy();
    expect(api.getOnboardingProgress).toHaveBeenCalledWith(7);
  });

  it("loads the student and shows fields and checklist with text status", async () => {
    vi.mocked(api.getPlacement).mockResolvedValue(placement());
    renderPage();
    expect(screen.getByRole("status").textContent).toMatch(/loading/i);
    expect(await screen.findByLabelText("Student name")).toHaveProperty("value", "Maja Lindqvist");
    expect(screen.getByLabelText("Address")).toHaveProperty("value", "Main St 1");
    expect(api.getPlacement).toHaveBeenCalledWith(7);

    const done = screen.getByRole("checkbox", { name: /Sign NDA/ });
    const pending = screen.getByRole("checkbox", { name: /Get laptop/ });
    expect(done.getAttribute("aria-checked")).toBe("true");
    expect(pending.getAttribute("aria-checked")).toBe("false");
    // status is text, not just color
    expect(screen.getByText("Done", { selector: "[data-status]" })).toBeTruthy();
    expect(screen.getByText("Pending", { selector: "[data-status]" })).toBeTruthy();
    expect(screen.getByText(/by h@example.com/)).toBeTruthy();
  });

  it("shows an alert when the student cannot be loaded", async () => {
    vi.mocked(api.getPlacement).mockRejectedValue(new ApiError(404, "Something went wrong. Please try again."));
    renderPage();
    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  it("ticking an item sends PATCH {done:true} and updates the status", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getPlacement).mockResolvedValue(placement());
    vi.mocked(api.updateChecklistItem).mockResolvedValue({
      id: 12, label: "Get laptop", description: "From IT", position: 1, doneAt: "2026-01-06T09:00:00.000Z", doneBy: "dev@example.com",
    });
    renderPage();
    await user.click(await screen.findByRole("checkbox", { name: /Get laptop/ }));

    await waitFor(() => expect(api.updateChecklistItem).toHaveBeenCalledWith(7, 12, { done: true }));
    await waitFor(() => expect(screen.getAllByText("Done", { selector: "[data-status]" })).toHaveLength(2));
    expect(screen.getByRole("checkbox", { name: /Get laptop/ }).getAttribute("aria-checked")).toBe("true");
  });

  it("unticking sends {done:false}", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getPlacement).mockResolvedValue(placement());
    vi.mocked(api.updateChecklistItem).mockResolvedValue({
      id: 11, label: "Sign NDA", description: "", position: 0, doneAt: null, doneBy: null,
    });
    renderPage();
    await user.click(await screen.findByRole("checkbox", { name: /Sign NDA/ }));
    await waitFor(() => expect(api.updateChecklistItem).toHaveBeenCalledWith(7, 11, { done: false }));
    await waitFor(() => expect(screen.getAllByText("Pending", { selector: "[data-status]" })).toHaveLength(2));
  });

  it("shows a role=alert and keeps the old status when ticking fails", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getPlacement).mockResolvedValue(placement());
    vi.mocked(api.updateChecklistItem).mockRejectedValue(new ApiError(500, "Something went wrong. Please try again."));
    renderPage();
    await user.click(await screen.findByRole("checkbox", { name: /Get laptop/ }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/went wrong/i);
    expect(screen.getByRole("checkbox", { name: /Get laptop/ }).getAttribute("aria-checked")).toBe("false");
  });

  it("adds and deletes checklist items", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getPlacement).mockResolvedValue(placement());
    vi.mocked(api.addChecklistItem).mockResolvedValue({ id: 13, label: "Meet team", description: "", position: 2, doneAt: null, doneBy: null });
    vi.mocked(api.deleteChecklistItem).mockResolvedValue(undefined);
    renderPage();

    await user.type(await screen.findByLabelText("New checklist item"), "Meet team");
    await user.click(screen.getByRole("button", { name: /add item/i }));
    await waitFor(() => expect(api.addChecklistItem).toHaveBeenCalledWith(7, { label: "Meet team", description: "" }));
    expect(await screen.findByRole("checkbox", { name: /Meet team/ })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Remove checklist item Get laptop" }));
    await waitFor(() => expect(api.deleteChecklistItem).toHaveBeenCalledWith(7, 12));
    await waitFor(() => expect(screen.queryByRole("checkbox", { name: /Get laptop/ })).toBeNull());
  });

  it("edits First day and Also agreed", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getPlacement).mockResolvedValue(placement({ firstDayInfo: "Come at 9", studentInfo: "Remote on Fridays" }));
    vi.mocked(api.updatePlacement).mockResolvedValue(placement());
    renderPage();
    const first = await screen.findByLabelText("First day");
    expect(first).toHaveProperty("value", "Come at 9");
    expect(screen.queryByLabelText("About the student")).toBeNull();
    const also = screen.getByLabelText("Also agreed");
    expect(also).toHaveProperty("value", "Remote on Fridays");
    await user.clear(first);
    await user.type(first, "Meet at reception");
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() =>
      expect(api.updatePlacement).toHaveBeenCalledWith(7, expect.objectContaining({ firstDayInfo: "Meet at reception", studentInfo: "Remote on Fridays" })),
    );
  });

  it("saves edited fields with PATCH", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getPlacement).mockResolvedValue(placement());
    vi.mocked(api.updatePlacement).mockImplementation(async (_id, patch) => placement(patch));
    renderPage();
    const name = await screen.findByLabelText("Student name");
    await user.clear(name);
    await user.type(name, "Maja L");
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(api.updatePlacement).toHaveBeenCalledTimes(1));
    const [id, patch] = vi.mocked(api.updatePlacement).mock.calls[0]!;
    expect(id).toBe(7);
    expect(patch).toMatchObject({ studentName: "Maja L", startDate: "2026-01-12", endDate: "2026-03-20", schedule: "9-17" });
    expect(await screen.findByText(/changes saved/i)).toBeTruthy();
  });

  it("rejects an end date before the start date without calling the API", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getPlacement).mockResolvedValue(placement());
    renderPage();
    const end = await screen.findByLabelText("End date");
    await user.clear(end);
    await user.type(end, "2025-01-01");
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/end date cannot be before/i);
    expect(api.updatePlacement).not.toHaveBeenCalled();
  });
});

describe("AdminStudentDetail link controls", () => {
  it("'New link' regenerates, shows the new link once and copies it", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    vi.mocked(api.getPlacement).mockResolvedValue(placement());
    vi.mocked(api.regenerateLink).mockResolvedValue({ link: LINK });
    renderPage();
    await user.click(await screen.findByRole("button", { name: /new link/i }));
    expect(await screen.findByText(LINK)).toBeTruthy();
    expect(screen.getByText(/old link no longer works/i)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /copy link/i }));
    expect(writeText).toHaveBeenCalledWith(LINK);
  });

  it("'Disable link' revokes and shows a text status", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getPlacement).mockResolvedValue(placement());
    vi.mocked(api.revokeLink).mockResolvedValue(undefined);
    renderPage();
    await user.click(await screen.findByRole("button", { name: /disable link/i }));
    await waitFor(() => expect(api.revokeLink).toHaveBeenCalledWith(7));
    expect(await screen.findByText(/link disabled/i)).toBeTruthy();
  });
});

describe("AdminStudentDetail delete", () => {
  it("requires confirmation before DELETE is sent, then returns to the list", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getPlacement).mockResolvedValue(placement());
    vi.mocked(api.deletePlacement).mockResolvedValue(undefined);
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Delete student" }));
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText(/also removes/i)).toBeTruthy();
    expect(api.deletePlacement).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: /delete permanently/i }));
    await waitFor(() => expect(api.deletePlacement).toHaveBeenCalledWith(7));
    expect(await screen.findByText("STUDENT LIST PAGE")).toBeTruthy();
  });

  it("cancel closes the confirmation without deleting", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getPlacement).mockResolvedValue(placement());
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Delete student" }));
    await user.click(screen.getByRole("button", { name: /cancel/i }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(api.deletePlacement).not.toHaveBeenCalled();
  });

  it("shows a role=alert and stays on the page when deleting fails", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getPlacement).mockResolvedValue(placement());
    vi.mocked(api.deletePlacement).mockRejectedValue(new ApiError(500, "Something went wrong. Please try again."));
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Delete student" }));
    await user.click(screen.getByRole("button", { name: /delete permanently/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/went wrong/i);
    expect(screen.queryByText("STUDENT LIST PAGE")).toBeNull();
  });
});
