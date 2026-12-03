import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pickPreviewStudent } from "./AdminLayout";
import { pathname, placement, progress, renderAdmin, template } from "./test-fixtures";

vi.mock("../../api", async (orig) => ({
  ...(await orig<typeof import("../../api")>()),
  listPlacements: vi.fn(),
  createPlacement: vi.fn(),
  getPlacement: vi.fn(),
  getTemplate: vi.fn(),
  getOnboardingProgress: vi.fn(),
  getMe: vi.fn(),
  logout: vi.fn(),
  previewLink: vi.fn(),
}));
import * as api from "../../api";

const students = [
  placement({ id: 1, studentName: "Maja Lindqvist", stepsDone: 3, stepsTotal: 8 }),
  placement({ id: 2, studentName: "Ali Hassan", stepsDone: 8, stepsTotal: 8 }),
];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listPlacements).mockResolvedValue(students);
  vi.mocked(api.getPlacement).mockImplementation(async (id) => students.find((s) => s.id === id)!);
  vi.mocked(api.getTemplate).mockResolvedValue(template());
  vi.mocked(api.getOnboardingProgress).mockResolvedValue(progress());
  vi.mocked(api.getMe).mockResolvedValue({ workspace: { kind: "owner", name: "Chas Academy", expiresAt: inHours(24 * 7) } });
});

const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

const mainNav = () => screen.getByRole("navigation", { name: "Main" });

describe("Admin navbar", () => {
  it("has Students, Onboarding, Company and Add student, and marks the active area", async () => {
    renderAdmin("/admin/company/company");
    const nav = mainNav();
    expect(within(nav).getByRole("button", { name: "Students" })).toBeTruthy();
    expect(within(nav).getByRole("link", { name: "Onboarding" }).getAttribute("href")).toBe("/admin/onboarding");
    const company = within(nav).getByRole("link", { name: "Company" });
    expect(company.getAttribute("aria-current")).toBe("page");
    expect(within(nav).getByRole("button", { name: "Add student" })).toBeTruthy();
    await screen.findByRole("heading", { level: 1, name: "Company" });
  });

  it("/admin and the old template route redirect", async () => {
    renderAdmin("/admin");
    await screen.findByRole("heading", { level: 1, name: "Students" });
    expect(pathname()).toBe("/admin/students");
  });

  it("the old /admin/template route goes to Company", async () => {
    renderAdmin("/admin/template");
    await screen.findByRole("heading", { level: 1, name: "Company" });
    expect(pathname()).toBe("/admin/company/company");
  });

  it("Students dropdown: opens, lists and filters students, navigates and closes", async () => {
    const user = userEvent.setup();
    renderAdmin("/admin/company/company");
    const toggle = within(mainNav()).getByRole("button", { name: "Students" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    await user.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");

    const search = screen.getByRole("searchbox", { name: "Find a student" });
    expect(document.activeElement).toBe(search);
    const menu = screen.getByRole("region", { name: "Students" });
    const maja = await within(menu).findByRole("link", { name: /Maja Lindqvist/ });
    expect(maja.textContent).toMatch(/3 of 8/);
    expect(within(menu).getByRole("link", { name: /Ali Hassan/ })).toBeTruthy();
    expect(within(menu).getByRole("link", { name: "All students" }).getAttribute("href")).toBe("/admin/students");

    await user.type(search, "ali");
    expect(within(menu).queryByRole("link", { name: /Maja/ })).toBeNull();
    await user.click(within(menu).getByRole("link", { name: /Ali Hassan/ }));

    expect(await screen.findByRole("heading", { level: 1, name: "Ali Hassan" })).toBeTruthy();
    expect(pathname()).toBe("/admin/students/2/overview");
    expect(screen.queryByRole("region", { name: "Students" })).toBeNull();
  });

  it("Students dropdown: Escape closes it and returns focus to the button", async () => {
    const user = userEvent.setup();
    renderAdmin("/admin/company/company");
    const toggle = within(mainNav()).getByRole("button", { name: "Students" });
    await user.click(toggle);
    expect(screen.getByRole("region", { name: "Students" })).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: "Students" })).toBeNull();
    expect(document.activeElement).toBe(toggle);
  });
});

describe("Keeping the student list current", () => {
  it("the Students page refetches quietly on every visit (the old list stays while loading)", async () => {
    const user = userEvent.setup();
    renderAdmin("/admin/students");
    expect(await screen.findByText("3 of 8 steps")).toBeTruthy();
    let resolve!: (v: typeof students) => void;
    vi.mocked(api.listPlacements).mockReturnValue(new Promise((r) => (resolve = r)));
    await user.click(within(mainNav()).getByRole("link", { name: "Company" }));
    await screen.findByRole("heading", { level: 1, name: "Company" });
    await user.click(screen.getAllByRole("link", { name: /onboardly/i })[0]!);
    await screen.findByRole("heading", { level: 1, name: "Students" });
    expect(screen.getByText("3 of 8 steps")).toBeTruthy();
    expect(screen.queryByText(/loading students/i)).toBeNull();
    resolve([placement({ id: 1, studentName: "Maja Lindqvist", stepsDone: 5, stepsTotal: 8 }), students[1]!]);
    expect(await screen.findByText("5 of 8 steps")).toBeTruthy();
  });

  it("opening the Students menu refetches the list", async () => {
    const user = userEvent.setup();
    renderAdmin("/admin/company/company");
    await waitFor(() => expect(api.listPlacements).toHaveBeenCalledTimes(1));
    vi.mocked(api.listPlacements).mockResolvedValue([placement({ id: 1, studentName: "Maja Lindqvist", stepsDone: 6, stepsTotal: 8 })]);
    await user.click(within(mainNav()).getByRole("button", { name: "Students" }));
    expect((await screen.findByRole("link", { name: /Maja Lindqvist/ })).textContent).toMatch(/6 of 8/);
  });

  it("a student page puts the freshly loaded student into the shared list", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getPlacement).mockResolvedValue(placement({ id: 1, studentName: "Maja Lindqvist", stepsDone: 7, stepsTotal: 8 }));
    // the list never answers here, so the menu shows only what the student page put into it
    vi.mocked(api.listPlacements).mockReturnValue(new Promise(() => {}));
    renderAdmin("/admin/students/1/overview");
    await screen.findByRole("heading", { level: 1, name: "Maja Lindqvist" });
    await user.click(within(mainNav()).getByRole("button", { name: "Students" }));
    expect((await screen.findByRole("link", { name: /Maja Lindqvist/ })).textContent).toMatch(/7 of 8/);
  });

  it("the Students menu closes when focus leaves it", async () => {
    const user = userEvent.setup();
    renderAdmin("/admin/company/company");
    await user.click(within(mainNav()).getByRole("button", { name: "Students" }));
    expect(screen.getByRole("region", { name: "Students" })).toBeTruthy();
    within(mainNav()).getByRole("link", { name: "Onboarding" }).focus();
    await waitFor(() => expect(screen.queryByRole("region", { name: "Students" })).toBeNull());
  });

  it("marks the Students button as current on student pages", async () => {
    renderAdmin("/admin/students");
    await screen.findByRole("heading", { level: 1, name: "Students" });
    expect(within(mainNav()).getByRole("button", { name: /Students/ }).getAttribute("aria-current")).toBe("page");
  });
});

describe("Add student dialog", () => {
  it("opens from the navbar as a modal dialog, creates the student without a reload and shows the one-time link", async () => {
    const user = userEvent.setup();
    const created = placement({ id: 9, studentName: "Nils Nyss", studentEmail: "nils@example.com" });
    vi.mocked(api.createPlacement).mockResolvedValue({ placement: created, link: "https://x.example/s/NewNewNewNewNewNewNewNe" });
    vi.mocked(api.getPlacement).mockResolvedValue(created);
    renderAdmin("/admin/students");
    await screen.findByRole("link", { name: /Maja Lindqvist/ });

    const opener = within(mainNav()).getByRole("button", { name: "Add student" });
    await user.click(opener);
    const dialog = screen.getByRole("dialog", { name: "Add student" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement).toBe(within(dialog).getByLabelText("Student name"));

    await user.type(within(dialog).getByLabelText("Student name"), "Nils Nyss");
    await user.type(within(dialog).getByLabelText("Start date"), "2026-01-12");
    await user.type(within(dialog).getByLabelText("End date"), "2026-03-20");
    await user.click(within(dialog).getByRole("button", { name: "Create student" }));

    await waitFor(() => expect(api.createPlacement).toHaveBeenCalledTimes(1));
    const panel = await within(dialog).findByRole("region", { name: /link for nils nyss/i });
    expect(document.activeElement).toBe(panel);
    expect(within(panel).getByText(/will not be shown again/i)).toBeTruthy();
    expect(within(panel).getByRole("link", { name: /email link to nils nyss/i }).getAttribute("href")).toMatch(/^mailto:nils@example\.com\?/);
    // the list behind the dialog has the new student, without reloading the list
    expect(api.listPlacements).toHaveBeenCalledTimes(1);

    await user.click(within(dialog).getByRole("link", { name: "Open student" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Nils Nyss" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(pathname()).toBe("/admin/students/9/overview");
  });

  it("Escape closes the dialog and returns focus to the button that opened it", async () => {
    const user = userEvent.setup();
    renderAdmin("/admin/students");
    const opener = within(mainNav()).getByRole("button", { name: "Add student" });
    await user.click(opener);
    expect(screen.getByRole("dialog", { name: "Add student" })).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("opens with an empty form again after a create, and Escape closes it even with focus outside the panel", async () => {
    const user = userEvent.setup();
    const created = placement({ id: 9, studentName: "Nils Nyss" });
    vi.mocked(api.createPlacement).mockResolvedValue({ placement: created, link: "https://x.example/s/NewNewNewNewNewNewNewNe" });
    renderAdmin("/admin/students");
    const opener = within(mainNav()).getByRole("button", { name: "Add student" });
    await user.click(opener);
    let dialog = screen.getByRole("dialog", { name: "Add student" });
    await user.type(within(dialog).getByLabelText("Student name"), "Nils Nyss");
    await user.type(within(dialog).getByLabelText("Start date"), "2026-01-12");
    await user.type(within(dialog).getByLabelText("End date"), "2026-03-20");
    await user.click(within(dialog).getByRole("button", { name: "Create student" }));
    await within(dialog).findByRole("region", { name: /link for nils/i });
    await user.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(opener);
    dialog = screen.getByRole("dialog", { name: "Add student" });
    expect(within(dialog).queryByText(/NewNewNew/)).toBeNull();
    const name = within(dialog).getByLabelText("Student name") as HTMLInputElement;
    expect(name.value).toBe("");
    expect(document.activeElement).toBe(name);
    (document.activeElement as HTMLElement).blur();
    expect(document.activeElement).toBe(document.body);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays open while the student is being created, so the one-time link is not lost", async () => {
    const user = userEvent.setup();
    let resolve!: (v: { placement: ReturnType<typeof placement>; link: string }) => void;
    vi.mocked(api.createPlacement).mockReturnValue(new Promise((r) => (resolve = r)));
    renderAdmin("/admin/students");
    await user.click(within(mainNav()).getByRole("button", { name: "Add student" }));
    const dialog = screen.getByRole("dialog", { name: "Add student" });
    await user.type(within(dialog).getByLabelText("Student name"), "Nils Nyss");
    await user.type(within(dialog).getByLabelText("Start date"), "2026-01-12");
    await user.type(within(dialog).getByLabelText("End date"), "2026-03-20");
    await user.click(within(dialog).getByRole("button", { name: "Create student" }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "Add student" })).toBeTruthy();
    resolve({ placement: placement({ id: 9, studentName: "Nils Nyss" }), link: "https://x.example/s/NewNewNewNewNewNewNewNe" });
    expect(await within(dialog).findByRole("region", { name: /link for nils/i })).toBeTruthy();
  });

  it("keeps Tab inside the dialog", async () => {
    const user = userEvent.setup();
    renderAdmin("/admin/students");
    await user.click(within(mainNav()).getByRole("button", { name: "Add student" }));
    const dialog = screen.getByRole("dialog", { name: "Add student" });
    for (let i = 0; i < 25; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });
});

describe("Session: demo banner and Log out", () => {
  it("a demo workspace shows the banner with the hours left (rounded up) and the student view button", async () => {
    vi.mocked(api.getMe).mockResolvedValue({ workspace: { kind: "demo", name: "Demo", expiresAt: inHours(5.2) } });
    renderAdmin("/admin/students");
    const banner = await screen.findByRole("complementary", { name: "Demo workspace" });
    expect(within(banner).getByText("Demo workspace · deleted in 6 h")).toBeTruthy();
    const view = await within(banner).findByRole("button", { name: /See the student view/ });
    expect(view.textContent).toBe("See the student view (Maja Lindqvist, opens in a new tab)");
    expect(within(banner).getByRole("button", { name: "Log out" })).toBeTruthy();
  });

  it("See the student view opens a fresh link for that student in a new tab", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getMe).mockResolvedValue({ workspace: { kind: "demo", name: "Demo", expiresAt: inHours(3) } });
    const link = `${window.location.origin}/s/abc`;
    vi.mocked(api.previewLink).mockResolvedValue({ link });
    const tab = { opener: {}, location: { href: "" }, close: vi.fn() };
    const openSpy = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    renderAdmin("/admin/students");
    const banner = await screen.findByRole("complementary", { name: "Demo workspace" });
    await user.click(await within(banner).findByRole("button", { name: /See the student view/ }));
    await waitFor(() => expect(tab.location.href).toBe(link));
    expect(openSpy).toHaveBeenCalledWith("", "_blank");
    expect(api.previewLink).toHaveBeenCalledWith(1);
    expect(tab.opener).toBeNull();
    openSpy.mockRestore();
  });

  it("a blocked tab shows the link in the banner instead", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getMe).mockResolvedValue({ workspace: { kind: "demo", name: "Demo", expiresAt: inHours(3) } });
    const link = `${window.location.origin}/s/abc`;
    vi.mocked(api.previewLink).mockResolvedValue({ link });
    const openSpy = vi.spyOn(window, "open").mockReturnValue(null);
    renderAdmin("/admin/students");
    const banner = await screen.findByRole("complementary", { name: "Demo workspace" });
    await user.click(await within(banner).findByRole("button", { name: /See the student view/ }));
    const status = await within(banner).findByRole("status");
    expect(status.textContent).toMatch(/blocked the new tab/);
    expect(within(status).getByRole("link", { name: /open the student view/ }).getAttribute("href")).toBe(link);
    openSpy.mockRestore();
  });

  it("with no students left the banner has no student view button", async () => {
    vi.mocked(api.getMe).mockResolvedValue({ workspace: { kind: "demo", name: "Demo", expiresAt: inHours(3) } });
    vi.mocked(api.listPlacements).mockResolvedValue([]);
    renderAdmin("/admin/students");
    const banner = await screen.findByRole("complementary", { name: "Demo workspace" });
    await waitFor(() => expect(api.listPlacements).toHaveBeenCalled());
    await screen.findByRole("heading", { level: 1, name: "Students" });
    expect(within(banner).queryByRole("button", { name: /See the student view/ })).toBeNull();
  });

  it("pickPreviewStudent prefers a student halfway through, then one who started, then anyone", () => {
    const done = placement({ id: 1, stepsDone: 8, stepsTotal: 8 });
    const half = placement({ id: 2, stepsDone: 3, stepsTotal: 8 });
    const fresh = placement({ id: 3, stepsDone: 0, stepsTotal: 8 });
    expect(pickPreviewStudent([done, half, fresh])?.id).toBe(2);
    expect(pickPreviewStudent([fresh, done])?.id).toBe(1);
    expect(pickPreviewStudent([fresh])?.id).toBe(3);
    expect(pickPreviewStudent([])).toBeNull();
  });

  it("the last hour still says 1 h", async () => {
    vi.mocked(api.getMe).mockResolvedValue({ workspace: { kind: "demo", name: "Demo", expiresAt: inHours(0.01) } });
    renderAdmin("/admin/students");
    expect(await screen.findByText("Demo workspace · deleted in 1 h")).toBeTruthy();
  });

  it("an owner workspace has no banner but can log out", async () => {
    renderAdmin("/admin/students");
    await screen.findByRole("heading", { level: 1, name: "Students" });
    await waitFor(() => expect(api.getMe).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("complementary", { name: "Demo workspace" })).toBeNull();
    expect(screen.queryByText(/deleted in/)).toBeNull();
    expect(within(mainNav()).getByRole("button", { name: "Log out" })).toBeTruthy();
  });

  it("Log out ends the session and goes to the login page (without the 'session ended' message)", async () => {
    const user = userEvent.setup();
    vi.mocked(api.logout).mockResolvedValue(undefined);
    renderAdmin("/admin/students");
    await user.click(within(mainNav()).getByRole("button", { name: "Log out" }));
    expect(api.logout).toHaveBeenCalledTimes(1);
    await screen.findByRole("heading", { level: 1, name: "Log in" });
    expect(pathname()).toBe("/login");
    expect(screen.queryByText("Your session has ended.")).toBeNull();
  });

  it("Log out from the demo banner works too", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getMe).mockResolvedValue({ workspace: { kind: "demo", name: "Demo", expiresAt: inHours(3) } });
    vi.mocked(api.logout).mockResolvedValue(undefined);
    renderAdmin("/admin/students");
    const banner = await screen.findByRole("complementary", { name: "Demo workspace" });
    await user.click(within(banner).getByRole("button", { name: "Log out" }));
    await screen.findByRole("heading", { level: 1, name: "Log in" });
    expect(api.logout).toHaveBeenCalledTimes(1);
  });

  it("a failed Log out says so without pushing the page down, stays, keeps focus and can be dismissed", async () => {
    const user = userEvent.setup();
    vi.mocked(api.logout).mockRejectedValue(new Error("offline"));
    renderAdmin("/admin/students");
    await screen.findByRole("heading", { level: 1, name: "Students" });
    const button = within(mainNav()).getByRole("button", { name: "Log out" });
    await user.click(button);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/could not log out/i);
    // floats outside the page content instead of being inserted above it
    expect(screen.getByRole("main").contains(alert)).toBe(false);
    expect(pathname()).toBe("/admin/students");
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute("aria-disabled")).toBeNull();
    await user.click(within(alert).getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("while logging out the button stays focusable (aria-disabled) and a second press does nothing", async () => {
    const user = userEvent.setup();
    vi.mocked(api.logout).mockReturnValue(new Promise(() => {}));
    renderAdmin("/admin/students");
    const button = within(mainNav()).getByRole("button", { name: "Log out" }) as HTMLButtonElement;
    await user.click(button);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.disabled).toBe(false);
    expect(document.activeElement).toBe(button);
    await user.click(button);
    expect(api.logout).toHaveBeenCalledTimes(1);
  });

  it("Log out from the mobile drawer: a failure takes focus, as the drawer has closed", async () => {
    const user = userEvent.setup();
    vi.mocked(api.logout).mockRejectedValue(new Error("offline"));
    renderAdmin("/admin/students");
    await user.click(screen.getByRole("button", { name: "Menu" }));
    const drawer = screen.getByRole("dialog", { name: "Menu" });
    await user.click(within(drawer).getByRole("button", { name: "Log out" }));
    const alert = await screen.findByRole("alert");
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(alert));
  });
});

describe("Add student dialog: email status", () => {
  async function createStudent(email: Awaited<ReturnType<typeof api.createPlacement>>["email"], studentEmail = "nils@example.com") {
    const user = userEvent.setup();
    const created = placement({ id: 9, studentName: "Nils Nyss", studentEmail });
    vi.mocked(api.createPlacement).mockResolvedValue({ placement: created, link: "https://x.example/s/NewNewNewNewNewNewNewNe", ...(email ? { email } : {}) });
    renderAdmin("/admin/students");
    await user.click(within(mainNav()).getByRole("button", { name: "Add student" }));
    const dialog = screen.getByRole("dialog", { name: "Add student" });
    await user.type(within(dialog).getByLabelText("Student name"), "Nils Nyss");
    await user.type(within(dialog).getByLabelText("Start date"), "2026-01-12");
    await user.type(within(dialog).getByLabelText("End date"), "2026-03-20");
    await user.click(within(dialog).getByRole("button", { name: "Create student" }));
    const panel = await within(dialog).findByRole("region", { name: /link for nils nyss/i });
    // the link is always shown, whatever happened to the email
    expect(within(panel).getByText("https://x.example/s/NewNewNewNewNewNewNewNe")).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "Copy link" })).toBeTruthy();
    return panel;
  }

  it("sent", async () => {
    const panel = await createStudent({ status: "sent" });
    expect(within(panel).getByRole("status").textContent).toBe("Email sent to nils@example.com.");
  });

  it("not allowed", async () => {
    const panel = await createStudent({ status: "not_sent", reason: "not_allowed" });
    expect(within(panel).getByRole("status").textContent).toBe("Email sending is limited in this demo – copy the link instead.");
  });

  it("not configured", async () => {
    const panel = await createStudent({ status: "not_sent", reason: "not_configured" });
    expect(within(panel).getByRole("status").textContent).toBe("Email sending is limited in this demo – copy the link instead.");
  });

  it("limit reached", async () => {
    const panel = await createStudent({ status: "not_sent", reason: "limit_reached" });
    expect(within(panel).getByRole("status").textContent).toBe("Email limit reached for this demo – copy the link instead.");
  });

  it("no email address: nothing about email", async () => {
    const panel = await createStudent(undefined, "");
    expect(within(panel).getByRole("status").textContent).toBe("");
    expect(within(panel).queryByText(/email sent|email sending|email limit/i)).toBeNull();
  });
});
