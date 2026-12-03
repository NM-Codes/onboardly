import type { StudentViewDto } from "@shared/types";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ReferenceView } from "./ReferenceView";
import { view } from "./test-fixtures";

const company = (over: Partial<StudentViewDto["company"]> = {}) => ({ ...view().company, ...over });
const EMPTY = { name: "", info: "", website: "", resources: [], glossary: "", faq: [] };

describe("ReferenceView", () => {
  it("shows company info, links, FAQ and glossary", () => {
    render(<ReferenceView company={company()} />);
    expect(screen.getByRole("heading", { level: 1, name: "Reference" })).toBeTruthy();
    for (const name of [/^about chas academy$/i, /^links and documents$/i, /^faq$/i, /^glossary$/i]) {
      expect(screen.getByRole("heading", { name }), String(name)).toBeTruthy();
    }
    expect(screen.getByText("Read first")).toBeTruthy();
    expect(screen.getByText("Internship - workplace learning")).toBeTruthy();
    expect(screen.getByText(/A company\./).className).toMatch(/whitespace-pre-wrap/);
  });

  it("opens external links in a new tab with noopener noreferrer and says so", () => {
    render(<ReferenceView company={company()} />);
    for (const link of [
      screen.getByRole("link", { name: /visit chasacademy\.se.*new tab/i }),
      screen.getByRole("link", { name: /handbook.*new tab/i }),
      screen.getByRole("link", { name: /nda.*new tab/i }),
    ]) {
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toContain("noopener");
      expect(link.getAttribute("rel")).toContain("noreferrer");
      expect(link.getAttribute("href")).toMatch(/^https:\/\//);
    }
  });

  it("never renders a javascript: URL as a link", () => {
    const { container } = render(
      <ReferenceView
        company={company({ website: "javascript:alert(1)", resources: [{ kind: "link", title: "Bad", description: "", url: "javascript:alert(1)" }] })}
      />,
    );
    expect(container.querySelector('a[href^="javascript"]')).toBeNull();
    expect(screen.getByText("Bad")).toBeTruthy();
  });

  it("FAQ expands with the keyboard", async () => {
    const user = userEvent.setup();
    render(<ReferenceView company={company()} />);
    const q = screen.getByRole("button", { name: /dress code/i });
    expect(q.getAttribute("aria-expanded")).toBe("false");
    q.focus();
    await user.keyboard("{Enter}");
    expect(q.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Casual")).toBeTruthy();
  });

  it("hides empty sections and says when there is nothing yet", () => {
    render(<ReferenceView company={EMPTY} />);
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
    expect(screen.getByText(/nothing here yet/i)).toBeTruthy();
  });

  it("renders text as text, never markup", () => {
    const evil = '<script>window.__pwned = true</script><img src=x onerror="window.__pwned=true">';
    const { container } = render(
      <ReferenceView company={company({ info: evil, glossary: evil, faq: [{ question: evil, answer: evil }] })} />,
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getAllByText(evil, { exact: false }).length).toBeGreaterThan(0);
  });
});
