import type { StudentViewDto } from "@shared/types";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { InternshipView } from "./InternshipView";
import { view } from "./test-fixtures";

const empty = (): StudentViewDto =>
  view({
    school: "",
    programme: "",
    internship: {
      contactName: "", contactEmail: "", contactPhone: "", locationType: "onsite", address: "", schedule: "",
      firstDayInfo: "", project: "", learningGoals: "", studentInfo: "", checklist: [],
    },
  });
const heading = (name: string | RegExp) => screen.queryByRole("heading", { name });

describe("InternshipView", () => {
  it("shows the personal content under clear headings", () => {
    render(<InternshipView data={view()} />);
    expect(screen.getByRole("heading", { level: 1, name: "Your internship" })).toBeTruthy();
    for (const name of [/^main supervisor$/i, /^first day$/i, /^agreed project$/i, /^learning goals$/i, /^also agreed$/i, /^access & equipment$/i, /^schedule$/i]) {
      expect(heading(name), String(name)).not.toBeNull();
    }
    for (const t of ["Sam Supervisor", "Day one text", "Build a thing", "Learn React", "Likes cats", "Mon-Fri 9-17", "Main St 1", "Fullstack JavaScript"]) {
      expect(screen.getAllByText(t).length, t).toBeGreaterThan(0);
    }
    expect(screen.getByText(/hybrid/i)).toBeTruthy();
    expect(screen.getByText(/12 Jan 2026/)).toBeTruthy();
  });

  it("links to the supervisor by e-mail and phone", () => {
    render(<InternshipView data={view()} />);
    expect(screen.getByRole("link", { name: "sam@example.com" }).getAttribute("href")).toBe("mailto:sam@example.com");
    expect(screen.getByRole("link", { name: "+46 70 000 00 00" }).getAttribute("href")).toBe("tel:+46700000000");
  });

  it("shows the checklist status as text (Done / Pending)", () => {
    render(<InternshipView data={view()} />);
    const section = heading(/access & equipment/i)!.closest("section")!;
    const items = within(section).getAllByRole("listitem");
    expect(within(items[0]!).getByText("Sign NDA")).toBeTruthy();
    expect(within(items[0]!).getByText("Done")).toBeTruthy();
    expect(within(items[1]!).getByText("Pending")).toBeTruthy();
    expect(within(items[1]!).getByText("From IT")).toBeTruthy();
  });

  it("hides empty sections", () => {
    render(<InternshipView data={empty()} />);
    for (const name of [/supervisor/i, /first day/i, /agreed project/i, /learning goals/i, /also agreed/i, /access & equipment/i, /schedule/i, /education/i]) {
      expect(heading(name), String(name)).toBeNull();
    }
    expect(screen.getByText(/12 Jan 2026/)).toBeTruthy(); // the period is always there
  });

  it("never turns a malformed e-mail into a link and renders text as text", () => {
    const evil = '<script>window.__pwned = true</script><img src=x onerror="window.__pwned=true">';
    const d = view();
    const { container } = render(
      <InternshipView data={{ ...d, internship: { ...d.internship, contactEmail: 'x@y.z"><script>', project: evil, firstDayInfo: "line1\nline2" } }} />,
    );
    expect(container.querySelector('a[href^="mailto"]')).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText(evil)).toBeTruthy();
    expect(screen.getByText(/line1/).className).toMatch(/whitespace-pre-wrap/);
  });
});
