import type { PlacementDto } from "@shared/types";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { AdminStudents } from "./AdminStudents";

vi.mock("../api", async (orig) => ({
  ...(await orig<typeof import("../api")>()),
  listPlacements: vi.fn(),
  createPlacement: vi.fn(),
}));
import { createPlacement, listPlacements } from "../api";

const LINK = "https://onboardly.example.com/s/AbCdEfGhIjKlMnOpQrStUv";

const placement = (over: Partial<PlacementDto> = {}): PlacementDto => ({
  id: 1, studentName: "Maja Lindqvist", studentEmail: "maja@example.com",
  startDate: "2026-01-12", endDate: "2026-03-20", project: "Build a thing", learningGoals: "", studentInfo: "",
  school: "Chas Academy", programme: "Fullstack JavaScript", stepsDone: 0, stepsTotal: 0,
  companyName: "Chas Academy", companyInfo: "", companyWebsite: "https://chasacademy.se", resources: [],
  contactName: "", contactEmail: "", contactPhone: "", locationType: "onsite", address: "", schedule: "",
  firstDayInfo: "", glossary: "", faq: [],
  linkRevokedAt: null,
  checklist: [
    { id: 1, label: "Sign NDA", description: "", position: 0, doneAt: "2026-01-05T10:00:00.000Z", doneBy: "h@example.com" },
    { id: 2, label: "Get laptop", description: "", position: 1, doneAt: null, doneBy: null },
  ],
  ...over,
});

const renderPage = () => render(<MemoryRouter><AdminStudents /></MemoryRouter>);

beforeEach(() => vi.resetAllMocks());

describe("AdminStudents list", () => {
  it("shows a loading state, then students with progress and a link to each", async () => {
    let resolve!: (p: PlacementDto[]) => void;
    vi.mocked(listPlacements).mockReturnValue(new Promise((r) => (resolve = r)));
    renderPage();
    expect(screen.getByRole("status").textContent).toMatch(/loading/i);

    resolve([placement({ stepsDone: 3, stepsTotal: 8 })]);
    const link = await screen.findByRole("link", { name: /Maja Lindqvist/ });
    expect(link.getAttribute("href")).toBe("/admin/students/1");
    const row = link.closest("li")!;
    expect(within(row).getByText("3 of 8 steps")).toBeTruthy();
    // the onboarding steps replace the checklist counter in the list
    expect(within(row).queryByText(/of 2 done/i)).toBeNull();
    expect(within(row).getByText(/12 Jan 2026/)).toBeTruthy();
  });

  it("shows the programme and school for each student", async () => {
    vi.mocked(listPlacements).mockResolvedValue([placement()]);
    renderPage();
    const row = (await screen.findByRole("link", { name: /Maja Lindqvist/ })).closest("li")!;
    expect(within(row).getByText(/Fullstack JavaScript/)).toBeTruthy();
    expect(within(row).getByText(/Chas Academy/)).toBeTruthy();
  });

  it("shows the student's email and whether the link is active", async () => {
    vi.mocked(listPlacements).mockResolvedValue([placement({ studentEmail: "maja@example.com" })]);
    renderPage();
    const row = (await screen.findByRole("link", { name: /Maja Lindqvist/ })).closest("li")!;
    expect(within(row).getByText("maja@example.com")).toBeTruthy();
    expect(within(row).getByText(/link active/i)).toBeTruthy();
  });

  it("lists students with the most open steps first", async () => {
    vi.mocked(listPlacements).mockResolvedValue([
      placement({ id: 1, studentName: "Alla Klara", stepsDone: 8, stepsTotal: 8, checklist: [] }),
      placement({ id: 2, studentName: "Mitt Emellan", stepsDone: 5, stepsTotal: 8 }),
      placement({ id: 3, studentName: "Nils Nyss", stepsDone: 0, stepsTotal: 8, checklist: [] }),
    ]);
    renderPage();
    await screen.findByRole("link", { name: /Nils Nyss/ });
    const names = screen.getAllByRole("link").map((l) => l.textContent).filter((t) => /Alla|Nils|Mitt/.test(t ?? ""));
    expect(names).toEqual(["Nils Nyss", "Mitt Emellan", "Alla Klara"]);
    expect(within(screen.getByRole("link", { name: /Alla Klara/ }).closest("li")!).getByText("8 of 8 steps")).toBeTruthy();
  });

  it("sets a descriptive page title", async () => {
    vi.mocked(listPlacements).mockResolvedValue([]);
    renderPage();
    await screen.findByText(/no students yet/i);
    expect(document.title).toBe("Students – Onboardly");
  });

  it("shows an empty state when there are no students", async () => {
    vi.mocked(listPlacements).mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText(/no students yet/i)).toBeTruthy();
  });

  it("marks a disabled link with text", async () => {
    vi.mocked(listPlacements).mockResolvedValue([placement({ linkRevokedAt: "2026-01-06T00:00:00.000Z" })]);
    renderPage();
    expect(await screen.findByText(/link disabled/i)).toBeTruthy();
  });

  it("shows a load error in a role=alert", async () => {
    vi.mocked(listPlacements).mockRejectedValue(new ApiError(500, "Something went wrong. Please try again."));
    renderPage();
    expect((await screen.findByRole("alert")).textContent).toContain("Something went wrong");
  });
});

describe("AdminStudents create", () => {
  async function fill(user: ReturnType<typeof userEvent.setup>, over: { start?: string; end?: string; name?: string } = {}) {
    await screen.findByText(/no students yet/i);
    await user.type(screen.getByLabelText("Student name"), over.name ?? "Maja Lindqvist");
    await user.type(screen.getByLabelText("Start date"), over.start ?? "2026-01-12");
    await user.type(screen.getByLabelText("End date"), over.end ?? "2026-03-20");
  }

  it("creates a student, shows the link once and copies exactly that link", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    vi.mocked(listPlacements).mockResolvedValue([]);
    vi.mocked(createPlacement).mockResolvedValue({ placement: placement(), link: LINK });
    renderPage();

    await fill(user);
    await user.type(screen.getByLabelText("Internship project"), "Build a thing");
    await user.click(screen.getByRole("button", { name: /create student/i }));

    await waitFor(() => expect(createPlacement).toHaveBeenCalledTimes(1));
    expect(vi.mocked(createPlacement).mock.calls[0]![0]).toMatchObject({
      studentName: "Maja Lindqvist", startDate: "2026-01-12", endDate: "2026-03-20", project: "Build a thing",
    });

    expect(await screen.findByText(LINK)).toBeTruthy();
    // focus moves to the one-time link panel so it cannot be missed (it appears far from the form)
    expect(document.activeElement).toBe(screen.getByRole("region", { name: /link for maja/i }));
    expect(screen.getByText(/will not be shown again/i)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /copy link/i }));
    expect(writeText).toHaveBeenCalledWith(LINK);
    expect(await screen.findByText(/copied/i)).toBeTruthy();
    // the handler can also open their mail program with the link filled in
    const mail = screen.getByRole("link", { name: /email link to maja lindqvist/i }).getAttribute("href") ?? "";
    expect(mail.startsWith("mailto:maja@example.com?")).toBe(true);
    expect(decodeURIComponent(mail)).toContain(LINK);
    // the new student appears in the list and the form is cleared
    expect(screen.getByRole("link", { name: "Maja Lindqvist" })).toBeTruthy();
    expect((screen.getByLabelText("Student name") as HTMLInputElement).value).toBe("");
  });

  it("rejects an end date before the start date without calling the API", async () => {
    const user = userEvent.setup();
    vi.mocked(listPlacements).mockResolvedValue([]);
    renderPage();
    await fill(user, { start: "2026-03-20", end: "2026-01-12" });
    await user.click(screen.getByRole("button", { name: /create student/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/end date cannot be before/i);
    expect(createPlacement).not.toHaveBeenCalled();
  });

  it("shows API errors in a role=alert and keeps the form", async () => {
    const user = userEvent.setup();
    vi.mocked(listPlacements).mockResolvedValue([]);
    vi.mocked(createPlacement).mockRejectedValue(new ApiError(400, "studentName is required"));
    renderPage();
    await fill(user);
    await user.click(screen.getByRole("button", { name: /create student/i }));
    expect((await screen.findByRole("alert")).textContent).toContain("studentName is required");
    expect((screen.getByLabelText("Student name") as HTMLInputElement).value).toBe("Maja Lindqvist");
  });
});
