import type { PlacementDto } from "@shared/types";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { LINK, placement, renderAdmin } from "./admin/test-fixtures";

vi.mock("../api", async (orig) => ({
  ...(await orig<typeof import("../api")>()),
  listPlacements: vi.fn(),
  createPlacement: vi.fn(),
}));
import { createPlacement, listPlacements } from "../api";

const p = (over: Partial<PlacementDto> = {}) => placement({ id: 1, stepsDone: 0, stepsTotal: 0, ...over });
const renderPage = () => renderAdmin("/admin/students");
const card = (name: RegExp | string) => screen.getByRole("link", { name }).closest("li")!;

beforeEach(() => vi.resetAllMocks());

describe("AdminStudents list", () => {
  it("shows a loading state, then a card per student with progress and a link to the student", async () => {
    let resolve!: (p: PlacementDto[]) => void;
    vi.mocked(listPlacements).mockReturnValue(new Promise((r) => (resolve = r)));
    renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "Students" })).toBeTruthy();
    expect(screen.getByText(/loading students/i)).toBeTruthy();

    resolve([p({ stepsDone: 3, stepsTotal: 8 })]);
    const link = await screen.findByRole("link", { name: /Maja Lindqvist/ });
    expect(link.getAttribute("href")).toBe("/admin/students/1/overview");
    const row = card(/Maja Lindqvist/);
    expect(within(row).getByText("3 of 8 steps")).toBeTruthy();
    expect(within(row).queryByText(/of 2 done/i)).toBeNull();
    expect(within(row).getByText(/12 Jan 2026/)).toBeTruthy();
    expect(within(row).getByText(/Fullstack JavaScript · Chas Academy/)).toBeTruthy();
    expect(within(row).getByText("maja@example.com")).toBeTruthy();
    expect(within(row).getByText(/link active/i)).toBeTruthy();
  });

  it("lists students with the most open steps first", async () => {
    vi.mocked(listPlacements).mockResolvedValue([
      p({ id: 4, studentName: "Bo Berg", stepsDone: 8, stepsTotal: 8 }),
      p({ id: 1, studentName: "Alla Klara", stepsDone: 8, stepsTotal: 8 }),
      p({ id: 2, studentName: "Mitt Emellan", stepsDone: 5, stepsTotal: 8 }),
      p({ id: 3, studentName: "Nils Nyss", stepsDone: 0, stepsTotal: 8 }),
    ]);
    renderPage();
    await screen.findByRole("link", { name: /Nils Nyss/ });
    const list = screen.getByRole("list", { name: "Your students" });
    const names = within(list).getAllByRole("link").map((l) => l.textContent);
    // same number of open steps: by name
    expect(names).toEqual(["Nils Nyss", "Mitt Emellan", "Alla Klara", "Bo Berg"]);
    expect(within(card(/Alla Klara/)).getByText("8 of 8 steps")).toBeTruthy();
  });

  it("sets a descriptive page title and shows an empty state with Add student", async () => {
    const user = userEvent.setup();
    vi.mocked(listPlacements).mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText(/no students yet/i)).toBeTruthy();
    expect(document.title).toBe("Students – Onboardly");
    await user.click(within(screen.getByRole("main")).getByRole("button", { name: "Add student" }));
    expect(screen.getByRole("dialog", { name: "Add student" })).toBeTruthy();
  });

  it("has one Add student button (the navbar's) when there are students", async () => {
    vi.mocked(listPlacements).mockResolvedValue([p()]);
    renderPage();
    await screen.findByRole("link", { name: /Maja Lindqvist/ });
    expect(screen.getAllByRole("button", { name: "Add student" })).toHaveLength(1);
  });

  it("marks a disabled link with text", async () => {
    vi.mocked(listPlacements).mockResolvedValue([p({ linkRevokedAt: "2026-01-06T00:00:00.000Z" })]);
    renderPage();
    expect(await within(screen.getByRole("main")).findByText(/link disabled/i)).toBeTruthy();
  });

  it("shows a load error in a role=alert with Try again", async () => {
    const user = userEvent.setup();
    vi.mocked(listPlacements).mockRejectedValueOnce(new ApiError(500, "Something went wrong. Please try again."));
    renderPage();
    const main = screen.getByRole("main");
    expect((await within(main).findByRole("alert")).textContent).toContain("Something went wrong");
    vi.mocked(listPlacements).mockResolvedValue([p()]);
    await user.click(within(main).getByRole("button", { name: /try again/i }));
    expect(await within(main).findByRole("link", { name: /Maja Lindqvist/ })).toBeTruthy();
  });
});

describe("AdminStudents create (dialog)", () => {
  async function open(user: ReturnType<typeof userEvent.setup>) {
    await screen.findByText(/no students yet/i);
    await user.click(within(screen.getByRole("main")).getByRole("button", { name: "Add student" }));
    return screen.getByRole("dialog", { name: "Add student" });
  }
  async function fill(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, over: { start?: string; end?: string } = {}) {
    await user.type(within(dialog).getByLabelText("Student name"), "Maja Lindqvist");
    await user.type(within(dialog).getByLabelText("Start date"), over.start ?? "2026-01-12");
    await user.type(within(dialog).getByLabelText("End date"), over.end ?? "2026-03-20");
  }

  it("creates a student, shows the link once, copies exactly that link and updates the list", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    vi.mocked(listPlacements).mockResolvedValue([]);
    vi.mocked(createPlacement).mockResolvedValue({ placement: p(), link: LINK });
    renderPage();
    const dialog = await open(user);
    // prefilled defaults the handler can change
    expect(within(dialog).getByLabelText("School")).toHaveProperty("value", "Chas Academy");

    await fill(user, dialog);
    await user.type(within(dialog).getByLabelText("Internship project"), "Build a thing");
    await user.click(within(dialog).getByRole("button", { name: /create student/i }));

    await waitFor(() => expect(createPlacement).toHaveBeenCalledTimes(1));
    expect(vi.mocked(createPlacement).mock.calls[0]![0]).toMatchObject({
      studentName: "Maja Lindqvist", startDate: "2026-01-12", endDate: "2026-03-20", project: "Build a thing",
    });
    expect(await within(dialog).findByText(LINK)).toBeTruthy();
    expect(document.activeElement).toBe(within(dialog).getByRole("region", { name: /link for maja/i }));
    await user.click(within(dialog).getByRole("button", { name: /copy link/i }));
    expect(writeText).toHaveBeenCalledWith(LINK);
    const mail = within(dialog).getByRole("link", { name: /email link to maja lindqvist/i }).getAttribute("href") ?? "";
    expect(decodeURIComponent(mail)).toContain(LINK);

    await user.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("link", { name: "Maja Lindqvist" })).toBeTruthy();
    expect(listPlacements).toHaveBeenCalledTimes(1);
  });

  it("rejects an end date before the start date without calling the API", async () => {
    const user = userEvent.setup();
    vi.mocked(listPlacements).mockResolvedValue([]);
    renderPage();
    const dialog = await open(user);
    await fill(user, dialog, { start: "2026-03-20", end: "2026-01-12" });
    await user.click(within(dialog).getByRole("button", { name: /create student/i }));
    expect((await within(dialog).findByRole("alert")).textContent).toMatch(/end date cannot be before/i);
    expect(createPlacement).not.toHaveBeenCalled();
  });

  it("shows API errors in a role=alert and keeps the form", async () => {
    const user = userEvent.setup();
    vi.mocked(listPlacements).mockResolvedValue([]);
    vi.mocked(createPlacement).mockRejectedValue(new ApiError(400, "studentName is required"));
    renderPage();
    const dialog = await open(user);
    await fill(user, dialog);
    await user.click(within(dialog).getByRole("button", { name: /create student/i }));
    expect((await within(dialog).findByRole("alert")).textContent).toContain("studentName is required");
    expect((within(dialog).getByLabelText("Student name") as HTMLInputElement).value).toBe("Maja Lindqvist");
  });
});
