import type { StudentViewDto } from "@shared/types";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { StudentView } from "./StudentView";

vi.mock("../api", async (orig) => ({ ...(await orig<typeof import("../api")>()), getStudentView: vi.fn() }));
import { getStudentView } from "../api";

const view = (over: Partial<StudentViewDto> = {}): StudentViewDto => ({
  companyName: "Chas Academy", companyInfo: "A company.\nSecond line", companyWebsite: "https://chasacademy.se",
  resources: [
    { kind: "link", title: "Handbook", description: "Read first", url: "https://chasacademy.se/handbook" },
    { kind: "document", title: "NDA", description: "", url: "https://chasacademy.se/nda.pdf" },
  ],
  contactName: "Sam Supervisor", contactEmail: "sam@example.com", contactPhone: "+46 70 000 00 00",
  locationType: "hybrid", address: "Main St 1", schedule: "Mon-Fri 9-17",
  supervisorInfo: "Sam is your supervisor", preboardingInfo: "Pre text", firstDayInfo: "Day one text",
  firstWeekInfo: "Week one text", ongoingInfo: "Ongoing text", glossary: "Internship - workplace learning",
  faq: [
    { question: "Dress code?", answer: "Casual" },
    { question: "Lunch?", answer: "At noon" },
  ],
  studentName: "Maja Lindqvist", startDate: "2026-01-12", endDate: "2026-03-20",
  project: "Build a thing", learningGoals: "Learn React", studentInfo: "Likes cats",
  school: "Chas Academy", programme: "Fullstack JavaScript",
  checklist: [
    { id: 1, label: "Sign NDA", description: "", position: 0, doneAt: "2026-01-05T10:00:00.000Z" },
    { id: 2, label: "Get laptop", description: "From IT", position: 1, doneAt: null },
  ],
  ...over,
});

const EMPTY: Partial<StudentViewDto> = {
  companyName: "", companyInfo: "", companyWebsite: "", resources: [], contactName: "", contactEmail: "",
  contactPhone: "", locationType: "onsite", address: "", schedule: "", supervisorInfo: "", preboardingInfo: "",
  firstDayInfo: "", firstWeekInfo: "", ongoingInfo: "", glossary: "", faq: [], project: "", learningGoals: "",
  studentInfo: "", school: "", programme: "", checklist: [],
};

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/s/tok123"]}>
      <Routes>
        <Route path="/s/:token" element={<StudentView />} />
      </Routes>
    </MemoryRouter>,
  );
const heading = (name: string | RegExp) => screen.getByRole("heading", { name });

beforeEach(() => vi.resetAllMocks());

describe("StudentView content", () => {
  it("loads by the token in the URL and shows loading first", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    renderPage();
    expect(screen.getByRole("status").textContent).toMatch(/loading/i);
    await screen.findByRole("heading", { level: 1 });
    expect(getStudentView).toHaveBeenCalledWith("tok123");
  });

  it("shows the company logo in a page header", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    expect(within(screen.getByRole("banner")).getByRole("img", { name: "Chas Academy" })).toBeTruthy();
  });

  it("sets a descriptive page title, also for an invalid link", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    const { unmount } = renderPage();
    await screen.findByRole("heading", { level: 1 });
    expect(document.title).toBe("Your onboarding – Chas Academy");
    unmount();
    vi.mocked(getStudentView).mockRejectedValue(new ApiError(404, "x"));
    renderPage();
    await screen.findByText(/this link does not work/i);
    await waitFor(() => expect(document.title).toBe("Link not working – Onboardly"));
  });

  it("has a skip link to the main content", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    const { container } = renderPage();
    await screen.findByRole("heading", { level: 1 });
    const skip = screen.getByRole("link", { name: /skip to main content/i });
    expect(skip.getAttribute("href")).toBe("#main");
    expect(container.querySelector("main#main")).not.toBeNull();
  });

  it("tells screen reader users that external links open a new tab", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    expect(screen.getByRole("link", { name: /handbook.*new tab/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: /visit chasacademy\.se.*new tab/i })).toBeTruthy();
  });

  it("describes the progress bar in words", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    expect(screen.getByRole("progressbar", { name: /preparation/i }).getAttribute("aria-valuetext")).toBe("1 of 2 done");
  });

  it("shows every section with semantic headings", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    renderPage();
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toContain("Maja Lindqvist");
    for (const name of [
      /^about chas academy$/i, /contact/i, /^schedule$/i, /your placement/i, /your preparation/i,
      /phase 1/i, /phase 2/i, /phase 3/i, /phase 4/i, /your checklist/i, /^faq$/i, /glossary/i,
    ]) {
      expect(heading(name), String(name)).toBeTruthy();
    }
    for (const text of [
      "Chas Academy", "Sam Supervisor", "sam@example.com", "+46 70 000 00 00", "Main St 1", "Mon-Fri 9-17",
      "Build a thing", "Learn React", "Likes cats", "Sam is your supervisor", "Pre text", "Day one text",
      "Week one text", "Ongoing text", "Internship - workplace learning", "Handbook", "Read first", "NDA",
    ]) {
      expect(screen.getAllByText(new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).length, text).toBeGreaterThan(0);
    }
    expect(screen.getByText(/hybrid/i)).toBeTruthy();
    expect(screen.getAllByText(/12 Jan 2026/).length).toBeGreaterThan(0);
  });

  it("shows which school and programme the student attends", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    const tiles = screen.getByRole("list", { name: /at a glance/i });
    expect(within(tiles).getByText("Education")).toBeTruthy();
    expect(within(tiles).getByText("Fullstack JavaScript")).toBeTruthy();
    expect(within(tiles).getByText("Chas Academy")).toBeTruthy();
  });

  it("hides the education tile when neither school nor programme is set", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view({ school: "", programme: "" }));
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByText("Education")).toBeNull();
  });

  it("does not repeat the same facts in several places", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    // dates once (period tile), not also in the page header
    expect(screen.getAllByText(/12 Jan 2026/)).toHaveLength(1);
    // supervisor name once (tile); the Contact section only adds how to reach them
    expect(screen.getAllByText("Sam Supervisor")).toHaveLength(1);
    expect(within(heading(/^contact$/i).closest("section")!).getByText("sam@example.com")).toBeTruthy();
  });

  it("shows the welcome tiles (start, supervisor, place) and a progress summary", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    const tiles = screen.getByRole("list", { name: /at a glance/i });
    expect(within(tiles).getByText("Internship period")).toBeTruthy();
    expect(within(tiles).getByText("Main supervisor")).toBeTruthy();
    expect(within(tiles).getByText("Sam Supervisor")).toBeTruthy();
    expect(within(tiles).getByText(/hybrid/i)).toBeTruthy();
    const bar = screen.getByRole("progressbar", { name: /preparation/i });
    expect(bar.getAttribute("aria-valuenow")).toBe("1");
    expect(bar.getAttribute("aria-valuemax")).toBe("2");
    expect(screen.getByText("1 done")).toBeTruthy();
    expect(screen.getByText("1 pending")).toBeTruthy();
  });

  it("shows checklist status as text (Done / Pending), not just color", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    const section = heading(/your checklist/i).closest("section")!;
    // progress is shown once, in the preparation card, not repeated here
    expect(within(section).queryByText(/of 2 done/i)).toBeNull();
    const items = within(section).getAllByRole("listitem");
    expect(within(items[0]!).getByText("Sign NDA")).toBeTruthy();
    expect(within(items[0]!).getByText("Done")).toBeTruthy();
    expect(within(items[1]!).getByText("Get laptop")).toBeTruthy();
    expect(within(items[1]!).getByText("Pending")).toBeTruthy();
    expect(within(items[1]!).getByText("From IT")).toBeTruthy();
  });

  it("hides empty sections", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view(EMPTY));
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    for (const name of [
      /^about /i, /contact/i, /^schedule$/i, /your placement/i, /your preparation/i, /phase \d/i,
      /your checklist/i, /^faq$/i, /glossary/i,
    ]) {
      expect(screen.queryByRole("heading", { name }), String(name)).toBeNull();
    }
  });

  it("has no Contact section when there is only a name (it is in the supervisor tile)", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view({ ...EMPTY, contactName: "Sam Supervisor" }));
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    expect(screen.getByText("Sam Supervisor")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /^contact$/i })).toBeNull();
  });

  it("shows a phase only when it has content", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view({ ...EMPTY, firstWeekInfo: "Only this" }));
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    expect(heading(/phase 3/i)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /phase 1/i })).toBeNull();
    expect(screen.queryByRole("heading", { name: /phase 2/i })).toBeNull();
    expect(screen.queryByRole("heading", { name: /phase 4/i })).toBeNull();
  });
});

describe("StudentView section navigation", () => {
  it("offers a section nav whose links all point at real sections", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    const { container } = renderPage();
    await screen.findByRole("heading", { level: 1 });
    const nav = screen.getByRole("navigation", { name: /sections/i });
    const links = within(nav).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(
      expect.arrayContaining(["Preparation", "About", "Contact", "Preboarding", "Checklist", "FAQ", "Glossary"]),
    );
    for (const l of links) {
      const id = l.getAttribute("href")!.slice(1);
      expect(container.querySelector(`#${id}`), id).not.toBeNull();
    }
  });

  it("only links to sections that exist", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view({ ...EMPTY, firstWeekInfo: "x", faq: [{ question: "q", answer: "a" }], glossary: "g" }));
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    const labels = within(screen.getByRole("navigation", { name: /sections/i })).getAllByRole("link").map((l) => l.textContent);
    expect(labels).toEqual(["First week", "FAQ", "Glossary"]);
  });

  it("has no nav when there is almost nothing to navigate", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view(EMPTY));
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("navigation")).toBeNull();
  });
});

describe("StudentView safety", () => {
  it("renders free text as text, never as markup, and keeps line breaks", async () => {
    const evil = '<script>window.__pwned = true</script><img src=x onerror="window.__pwned=true">';
    vi.mocked(getStudentView).mockResolvedValue(
      view({ companyInfo: evil, project: evil, glossary: evil, firstDayInfo: "line1\nline2", faq: [{ question: evil, answer: evil }] }),
    );
    const { container } = renderPage();
    await screen.findByRole("heading", { level: 1 });
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector('img[src="x"]')).toBeNull(); // the injected image; the company logo is fine
    expect(container.querySelector("[onerror]")).toBeNull();
    expect(screen.getAllByText(evil, { exact: false }).length).toBeGreaterThan(0);
    expect((window as unknown as { __pwned?: boolean }).__pwned).toBeUndefined();
    const day = screen.getByText(/line1/);
    expect(day.className).toMatch(/whitespace-pre-wrap/);
  });

  it("opens external links in a new tab with noopener noreferrer", async () => {
    vi.mocked(getStudentView).mockResolvedValue(view());
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    for (const link of [
      screen.getByRole("link", { name: /visit chasacademy\.se/i }),
      screen.getByRole("link", { name: /handbook/i }),
      screen.getByRole("link", { name: /nda/i }),
    ]) {
      expect(link.getAttribute("target")).toBe("_blank");
      const rel = link.getAttribute("rel") ?? "";
      expect(rel).toContain("noopener");
      expect(rel).toContain("noreferrer");
      expect(link.getAttribute("href")).toMatch(/^https:\/\//);
    }
  });

  it("never renders a javascript: URL as a link (defense in depth)", async () => {
    vi.mocked(getStudentView).mockResolvedValue(
      view({
        companyWebsite: "javascript:alert(1)",
        resources: [{ kind: "link", title: "Bad", description: "", url: "javascript:alert(1)" }],
        contactEmail: "x@y.z\"><script>",
      }),
    );
    const { container } = renderPage();
    await screen.findByRole("heading", { level: 1 });
    expect(container.querySelector('a[href^="javascript"]')).toBeNull();
    expect(container.querySelector('a[href^="mailto"]')).toBeNull();
    expect(screen.getByText("Bad")).toBeTruthy();
  });
});

describe("StudentView FAQ", () => {
  it("expands and collapses with the keyboard and exposes aria-expanded", async () => {
    const user = userEvent.setup();
    vi.mocked(getStudentView).mockResolvedValue(view());
    renderPage();
    await screen.findByRole("heading", { level: 1 });

    const q = screen.getByRole("button", { name: /dress code/i });
    expect(q.getAttribute("aria-expanded")).toBe("false");
    q.focus();
    await user.keyboard("{Enter}");
    expect(q.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Casual")).toBeTruthy();
    await user.keyboard(" ");
    expect(q.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("StudentView errors", () => {
  it("shows one neutral message for any invalid link (404) and nothing else", async () => {
    vi.mocked(getStudentView).mockRejectedValue(new ApiError(404, "Something went wrong. Please try again."));
    const { container } = renderPage();
    expect(await screen.findByText(/this link does not work\. please contact your placement coordinator\./i)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /phase/i })).toBeNull();
    expect(container.textContent).not.toMatch(/expired|revoked|disabled|not found|unknown/i);
  });

  it("shows a retryable alert for other errors", async () => {
    const user = userEvent.setup();
    vi.mocked(getStudentView).mockRejectedValueOnce(new ApiError(500, "Something went wrong. Please try again."));
    vi.mocked(getStudentView).mockResolvedValueOnce(view());
    renderPage();
    expect((await screen.findByRole("alert")).textContent).toMatch(/went wrong/i);
    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByRole("heading", { level: 1 })).toBeTruthy();
  });
});
