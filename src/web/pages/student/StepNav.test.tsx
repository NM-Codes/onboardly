import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StepNav, type StepNavProps } from "./StepNav";
import { onboarding } from "./test-fixtures";

const props = (over: Partial<StepNavProps> = {}): StepNavProps => ({
  basePath: "/s/tok",
  categories: onboarding.categories,
  activeId: "s2",
  currentStepId: "s2",
  unlocked: new Set(["s1", "s2"]),
  completed: new Set(["s1"]),
  onNavigate: vi.fn(),
  variant: "sidebar",
  ...over,
});

const renderNav = (p: StepNavProps) =>
  render(
    <MemoryRouter>
      <StepNav {...p} />
    </MemoryRouter>,
  );

describe("StepNav", () => {
  it("renders every category as a group with its steps and their states as text", () => {
    renderNav(props());
    const nav = screen.getByRole("navigation", { name: "Onboarding steps" });
    for (const t of ["Welcome & company", "Everyday & culture"]) expect(within(nav).getByText(t)).toBeTruthy();
    const s1 = within(nav).getByRole("link", { name: /who are we\?/i });
    expect(s1.textContent).toContain("Completed");
    const s2 = within(nav).getByRole("link", { name: /team & roles/i });
    expect(s2.textContent).toContain("Current");
    const s3 = within(nav).getByText("Communication").closest("li")!;
    expect(s3.textContent).toContain("Locked");
  });

  it("gives each step an accessible name without a stray space before the comma", () => {
    renderNav(props());
    const nav = screen.getByRole("navigation", { name: "Onboarding steps" });
    expect(within(nav).getByRole("link", { name: "1.1 Who are we?, Completed" })).toBeTruthy();
    expect(within(nav).getByRole("link", { name: "1.2 Team & roles, Current" })).toBeTruthy();
  });

  it("puts aria-current=step only on the active step", () => {
    renderNav(props({ activeId: "s1" }));
    const nav = screen.getByRole("navigation", { name: "Onboarding steps" });
    const current = nav.querySelectorAll('[aria-current="step"]');
    expect(current).toHaveLength(1);
    expect(current[0]!.textContent).toContain("Who are we?");
  });

  it("does not make locked steps links", () => {
    renderNav(props());
    const nav = screen.getByRole("navigation", { name: "Onboarding steps" });
    expect(within(nav).queryByRole("link", { name: /communication/i })).toBeNull();
    const item = within(nav).getByText("Communication").closest("li")!;
    expect(item.querySelector("a")).toBeNull();
    expect(item.querySelector("[href]")).toBeNull();
    expect(item.textContent).toContain("Locked");
  });

  it("links to the steps with the base path", () => {
    renderNav(props());
    const link = screen.getByRole("link", { name: /team & roles/i });
    expect(link.getAttribute("href")).toBe("/s/tok/s2");
  });

  it("keeps Home, Your internship, My notes and Reference open even when every step is locked", () => {
    renderNav(props({ unlocked: new Set(), completed: new Set(), activeId: null, currentStepId: null }));
    const nav = screen.getByRole("navigation", { name: "Onboarding steps" });
    expect(within(nav).getByRole("link", { name: "Home" }).getAttribute("href")).toBe("/s/tok");
    expect(within(nav).getByRole("link", { name: "Your internship" }).getAttribute("href")).toBe("/s/tok/_internship");
    expect(within(nav).getByRole("link", { name: "My notes" }).getAttribute("href")).toBe("/s/tok/_notes");
    expect(within(nav).getByRole("link", { name: "Reference" }).getAttribute("href")).toBe("/s/tok/_reference");
  });

  it("marks an open page like My notes as the current page", () => {
    renderNav(props({ activeId: "_notes" }));
    expect(screen.getByRole("link", { name: "My notes" }).getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("link", { current: "step" })).toBeNull();
  });

  it("calls onNavigate when a link is followed", async () => {
    const p = props();
    renderNav(p);
    await userEvent.click(screen.getByRole("link", { name: /team & roles/i }));
    expect(p.onNavigate).toHaveBeenCalled();
  });
});

describe("StepNav compact", () => {
  it("shows the step position and toggles the same list with aria-expanded", async () => {
    const user = userEvent.setup();
    renderNav(props({ variant: "compact" }));
    const toggle = screen.getByRole("button", { name: /step 2 of 4 · team & roles/i });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("navigation", { name: "Onboarding steps" })).toBeNull();
    await user.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const nav = screen.getByRole("navigation", { name: "Onboarding steps" });
    expect(within(nav).getByRole("link", { name: /who are we\?/i })).toBeTruthy();
  });

  it("closes with Escape and returns focus to the toggle", async () => {
    const user = userEvent.setup();
    renderNav(props({ variant: "compact" }));
    const toggle = screen.getByRole("button", { name: /step 2 of 4/i });
    await user.click(toggle);
    expect(screen.getByRole("dialog")).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(toggle);
  });

  it("keeps Tab focus inside the open menu", async () => {
    const user = userEvent.setup();
    renderNav(props({ variant: "compact" }));
    await user.click(screen.getByRole("button", { name: /step 2 of 4/i }));
    const dialog = screen.getByRole("dialog");
    for (let i = 0; i < 12; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("makes the page behind the open menu inert and restores it on close", async () => {
    const user = userEvent.setup();
    const { container } = renderNav(props({ variant: "compact" }));
    await user.click(screen.getByRole("button", { name: /step 2 of 4/i }));
    expect(container.hasAttribute("inert")).toBe(true);
    expect(screen.getByRole("dialog").closest("[inert]")).toBeNull();
    await user.keyboard("{Escape}");
    expect(container.hasAttribute("inert")).toBe(false);
  });

  it("closes when a link is followed and puts focus on the main content", async () => {
    const user = userEvent.setup();
    const p = props({ variant: "compact" });
    render(
      <MemoryRouter>
        <StepNav {...p} />
        <main id="main" tabIndex={-1} />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole("button", { name: /step 2 of 4/i }));
    // The current page: no route change happens, so the menu itself must move focus.
    await user.click(within(screen.getByRole("dialog")).getByRole("link", { name: /team & roles/i }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(p.onNavigate).toHaveBeenCalled();
    expect(document.activeElement).toBe(document.getElementById("main"));
  });

  describe("on a wide screen", () => {
    const original = window.matchMedia;
    afterEach(() => {
      window.matchMedia = original;
    });

    it("closes the menu when the viewport reaches the sidebar breakpoint", async () => {
      const listeners: ((e: { matches: boolean }) => void)[] = [];
      window.matchMedia = ((query: string) => ({
        matches: false, media: query, onchange: null,
        addEventListener: (_: string, l: (e: { matches: boolean }) => void) => listeners.push(l),
        removeEventListener: () => {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
      })) as unknown as typeof window.matchMedia;
      const user = userEvent.setup();
      const { container } = renderNav(props({ variant: "compact" }));
      await user.click(screen.getByRole("button", { name: /step 2 of 4/i }));
      expect(listeners.length).toBeGreaterThan(0);
      act(() => listeners.forEach((l) => l({ matches: true })));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(container.hasAttribute("inert")).toBe(false);
      expect(document.body.style.overflow).toBe("");
    });
  });
});
