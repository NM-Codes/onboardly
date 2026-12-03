import type { TemplateDto } from "@shared/types";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { pathname, renderAdmin, template } from "./admin/test-fixtures";

vi.mock("../api", async (orig) => ({
  ...(await orig<typeof import("../api")>()),
  listPlacements: vi.fn(),
  getTemplate: vi.fn(),
  putTemplate: vi.fn(),
}));
import { getTemplate, listPlacements, putTemplate } from "../api";

const onboarding = { categories: [{ id: "k3f9", title: "Start", steps: [{ id: "w81m", title: "Welcome", body: "Hi", questions: [] }] }] };
const empty = (): TemplateDto => ({
  ...template(), companyName: "", companyInfo: "", companyWebsite: "", resources: [], contactName: "",
  contactEmail: "", contactPhone: "", locationType: "onsite", address: "", schedule: "",
  firstDayInfo: "", glossary: "", faq: [], checklist: [],
});
const tabs = () => screen.getByRole("navigation", { name: "Company sections" });
const save = () => screen.getByRole("button", { name: /save changes/i });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(listPlacements).mockResolvedValue([]);
});

describe("Company pages", () => {
  it("/admin/company goes to the first tab; loading, then only the company fields", async () => {
    let resolve!: (t: TemplateDto) => void;
    vi.mocked(getTemplate).mockReturnValue(new Promise((r) => (resolve = r)));
    renderAdmin("/admin/company");
    expect(screen.getByRole("heading", { level: 1, name: "Company" })).toBeTruthy();
    expect(screen.getByText(/loading/i)).toBeTruthy();
    resolve(template());
    expect(await screen.findByLabelText("Company name")).toHaveProperty("value", "Acme AB");
    expect(pathname()).toBe("/admin/company/company");
    expect(screen.getByLabelText("About the company")).toHaveProperty("value", "We build things");
    expect(screen.getByLabelText("Company website")).toHaveProperty("value", "https://acme.example.com");
    // the other parts are on their own tabs
    expect(screen.queryByDisplayValue("Sign NDA")).toBeNull();
    expect(screen.queryByDisplayValue("Dress code?")).toBeNull();
    const names = within(tabs()).getAllByRole("link").map((l) => l.textContent);
    expect(names).toEqual(["Company", "Links", "Contact & place", "First day", "Checklist", "FAQ & glossary"]);
    expect(within(tabs()).getByRole("link", { name: "Company" }).getAttribute("aria-current")).toBe("page");
    expect(document.title).toBe("Company – Onboardly");
  });

  it("each tab shows its fields", async () => {
    vi.mocked(getTemplate).mockResolvedValue(template());
    const user = userEvent.setup();
    renderAdmin("/admin/company/links");
    expect(await screen.findByDisplayValue("Handbook")).toBeTruthy();
    await user.click(within(tabs()).getByRole("link", { name: "Contact & place" }));
    expect(screen.getByLabelText("Contact name")).toHaveProperty("value", "Sam");
    expect(screen.getByLabelText("Schedule").tagName).toBe("TEXTAREA");
    expect(within(screen.getByRole("group", { name: "Location type" })).getByRole("button")).toBeTruthy();
    await user.click(within(tabs()).getByRole("link", { name: "First day" }));
    expect(screen.getByRole("textbox", { name: "First day" })).toHaveProperty("value", "d");
    await user.click(within(tabs()).getByRole("link", { name: "Checklist" }));
    expect(screen.getByDisplayValue("Sign NDA")).toBeTruthy();
    await user.click(within(tabs()).getByRole("link", { name: "FAQ & glossary" }));
    expect(screen.getByDisplayValue("Dress code?")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Glossary" })).toHaveProperty("value", "Internship");
    // no phase fields and no onboarding editor here
    for (const l of [/supervisor information/i, /preboarding/i, /first week/i]) expect(screen.queryByLabelText(l)).toBeNull();
    expect(screen.queryByRole("button", { name: "Add category" })).toBeNull();
  });

  it("an unknown tab goes to the first one", async () => {
    vi.mocked(getTemplate).mockResolvedValue(template());
    renderAdmin("/admin/company/nope");
    await screen.findByLabelText("Company name");
    expect(pathname()).toBe("/admin/company/company");
  });

  it("saves the whole template (with untouched onboarding) and keeps edits across tabs", async () => {
    const user = userEvent.setup();
    vi.mocked(getTemplate).mockResolvedValue(template({ onboarding }));
    vi.mocked(putTemplate).mockImplementation(async (t) => t);
    renderAdmin("/admin/company/company");
    const name = await screen.findByLabelText("Company name");
    await user.clear(name);
    await user.type(name, "Globex");
    expect(screen.getByText(/unsaved changes/i)).toBeTruthy();

    await user.click(within(tabs()).getByRole("link", { name: "Links" }));
    await user.click(screen.getByRole("button", { name: /add resource/i }));
    expect(screen.getAllByLabelText(/^Resource \d+ title$/)).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Remove resource 1" }));
    await user.click(save());

    await waitFor(() => expect(putTemplate).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(putTemplate).mock.calls[0]![0];
    expect(sent).toEqual(template({ onboarding, companyName: "Globex", resources: [{ kind: "link", title: "", description: "", url: "" }] }));
    expect(await screen.findByText(/changes saved/i)).toBeTruthy();
    expect(screen.queryByText(/unsaved changes/i)).toBeNull();
  });

  it("adds and removes checklist items", async () => {
    const user = userEvent.setup();
    vi.mocked(getTemplate).mockResolvedValue(template());
    vi.mocked(putTemplate).mockImplementation(async (t) => t);
    renderAdmin("/admin/company/checklist");
    await screen.findByDisplayValue("Sign NDA");
    await user.click(screen.getByRole("button", { name: /add checklist item/i }));
    const labels = screen.getAllByLabelText(/^Checklist item \d+ label$/);
    expect(labels).toHaveLength(3);
    await user.type(labels[2]!, "Meet the team");
    await user.click(screen.getByRole("button", { name: "Remove checklist item 1" }));
    expect(screen.queryByDisplayValue("Sign NDA")).toBeNull();
    await user.click(save());
    await waitFor(() => expect(putTemplate).toHaveBeenCalled());
    expect(vi.mocked(putTemplate).mock.calls[0]![0].checklist.map((c) => c.label)).toEqual(["Get laptop", "Meet the team"]);
  });

  it("adds and removes FAQ entries", async () => {
    const user = userEvent.setup();
    vi.mocked(getTemplate).mockResolvedValue(template());
    renderAdmin("/admin/company/faq");
    await screen.findByDisplayValue("Dress code?");
    await user.click(screen.getByRole("button", { name: /add faq entry/i }));
    expect(screen.getAllByLabelText(/^FAQ \d+ question$/)).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Remove FAQ 2" }));
    expect(screen.getAllByLabelText(/^FAQ \d+ question$/)).toHaveLength(1);
  });

  it("shows an empty template with hints", async () => {
    vi.mocked(getTemplate).mockResolvedValue(empty());
    renderAdmin("/admin/company/checklist");
    expect(await screen.findByText(/no checklist items yet/i)).toBeTruthy();
  });

  it("shows a load error in a role=alert", async () => {
    vi.mocked(getTemplate).mockRejectedValue(new ApiError(500, "Something went wrong. Please try again."));
    renderAdmin("/admin/company/company");
    expect((await within(screen.getByRole("main")).findByRole("alert")).textContent).toContain("Something went wrong");
  });

  it("shows a save error in a role=alert and keeps the edits", async () => {
    const user = userEvent.setup();
    vi.mocked(getTemplate).mockResolvedValue(template());
    vi.mocked(putTemplate).mockRejectedValue(new ApiError(400, "companyWebsite must be an http(s) URL"));
    renderAdmin("/admin/company/company");
    const site = await screen.findByLabelText("Company website");
    await user.clear(site);
    await user.type(site, "javascript:alert(1)");
    await user.click(save());
    expect((await screen.findByRole("alert")).textContent).toContain("http(s) URL");
    expect(screen.getByLabelText("Company website")).toHaveProperty("value", "javascript:alert(1)");
  });

  it("warns before leaving the page with unsaved changes", async () => {
    const user = userEvent.setup();
    vi.mocked(getTemplate).mockResolvedValue(template());
    renderAdmin("/admin/company/company");
    await user.type(await screen.findByLabelText("Company name"), "!");
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);

    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await user.click(within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Onboarding" }));
    expect(confirm).toHaveBeenCalled();
    expect(pathname()).toBe("/admin/company/company");
    confirm.mockReturnValue(true);
    await user.click(within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Onboarding" }));
    expect(pathname()).toBe("/admin/onboarding");
    confirm.mockRestore();
  });

  it("gives every field an accessible name", async () => {
    vi.mocked(getTemplate).mockResolvedValue(template());
    const user = userEvent.setup();
    renderAdmin("/admin/company/company");
    await screen.findByLabelText("Company name");
    for (const tab of ["Company", "Links", "Contact & place", "First day", "Checklist", "FAQ & glossary"]) {
      await user.click(within(tabs()).getByRole("link", { name: tab }));
      for (const el of within(screen.getByRole("main")).getAllByRole("textbox")) {
        const name = el.getAttribute("aria-label") ?? (el as HTMLInputElement).labels?.[0]?.textContent;
        expect(name, `${el.outerHTML.slice(0, 80)} has no label`).toBeTruthy();
      }
    }
  });
});
