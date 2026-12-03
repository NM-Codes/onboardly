import type { TemplateDto } from "@shared/types";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { AdminTemplate } from "./AdminTemplate";

vi.mock("../api", async (orig) => ({
  ...(await orig<typeof import("../api")>()),
  getTemplate: vi.fn(),
  putTemplate: vi.fn(),
}));
import { getTemplate, putTemplate } from "../api";

const template = (over: Partial<TemplateDto> = {}): TemplateDto => ({
  companyName: "Acme AB", companyInfo: "We build things", companyWebsite: "https://acme.example.com",
  resources: [{ kind: "link", title: "Handbook", description: "Read first", url: "https://acme.example.com/h" }],
  contactName: "Sam", contactEmail: "sam@acme.example.com", contactPhone: "123",
  locationType: "hybrid", address: "Main St 1", schedule: "9-17",
  firstDayInfo: "d", 
  glossary: "Internship", faq: [{ question: "Dress code?", answer: "Casual" }],
  checklist: [{ label: "Sign NDA", description: "" }, { label: "Get laptop", description: "From IT" }],
  onboarding: { categories: [] },
  ...over,
});

const empty = (): TemplateDto => ({
  ...template(), companyName: "", companyInfo: "", companyWebsite: "", resources: [], contactName: "",
  contactEmail: "", contactPhone: "", locationType: "onsite", address: "", schedule: "", 
  firstDayInfo: "", glossary: "", faq: [], checklist: [],
});

beforeEach(() => vi.resetAllMocks());

describe("AdminTemplate", () => {
  it("shows a loading state, then the form with the template's values", async () => {
    let resolve!: (t: TemplateDto) => void;
    vi.mocked(getTemplate).mockReturnValue(new Promise((r) => (resolve = r)));
    render(<AdminTemplate />);
    expect(screen.getByRole("status")).toHaveProperty("textContent", expect.stringMatching(/loading/i));

    resolve(template());
    expect(await screen.findByLabelText("Company name")).toHaveProperty("value", "Acme AB");
    expect(screen.getByLabelText("About the company")).toHaveProperty("value", "We build things");
    expect(screen.getByLabelText("Company website")).toHaveProperty("value", "https://acme.example.com");
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByDisplayValue("Sign NDA")).toBeTruthy();
    expect(screen.getByDisplayValue("Dress code?")).toBeTruthy();
    expect(screen.getByDisplayValue("Handbook")).toBeTruthy();
  });

  it("no longer shows the four phase fields, keeps First day, and the intro is accurate", async () => {
    vi.mocked(getTemplate).mockResolvedValue(template());
    render(<AdminTemplate />);
    await screen.findByLabelText("Company name");
    for (const l of [/supervisor information/i, /preboarding/i, /first week/i, /during the placement/i]) expect(screen.queryByLabelText(l)).toBeNull();
    expect(screen.getByRole("textbox", { name: "First day" })).toHaveProperty("value", "d");
    expect(screen.queryByText(/does not change students who already exist/i)).toBeNull();
    expect(screen.getByText(/steps and company information are shared/i)).toBeTruthy();
  });

  it("shows API errors in a role=alert", async () => {
    vi.mocked(getTemplate).mockRejectedValue(new ApiError(500, "Something went wrong. Please try again."));
    render(<AdminTemplate />);
    expect((await screen.findByRole("alert")).textContent).toContain("Something went wrong");
  });

  it("shows an empty template as an empty form with a hint", async () => {
    vi.mocked(getTemplate).mockResolvedValue(empty());
    render(<AdminTemplate />);
    expect(await screen.findByLabelText("Company name")).toHaveProperty("value", "");
    expect(screen.getByText(/no checklist items yet/i)).toBeTruthy();
  });

  it("saves with putTemplate using the edited values and confirms", async () => {
    const user = userEvent.setup();
    vi.mocked(getTemplate).mockResolvedValue(template());
    vi.mocked(putTemplate).mockImplementation(async (t) => t);
    render(<AdminTemplate />);

    const name = await screen.findByLabelText("Company name");
    await user.clear(name);
    await user.type(name, "Globex");
    const info = screen.getByLabelText("About the company");
    await user.clear(info);
    await user.type(info, "New info");
    await user.click(screen.getByRole("button", { name: /save template/i }));

    await waitFor(() => expect(putTemplate).toHaveBeenCalledTimes(1));
    expect(vi.mocked(putTemplate).mock.calls[0]![0]).toEqual(
      template({ companyName: "Globex", companyInfo: "New info" }),
    );
    expect(await screen.findByText(/template saved/i)).toBeTruthy();
  });

  it("shows a save error in a role=alert and keeps the edits", async () => {
    const user = userEvent.setup();
    vi.mocked(getTemplate).mockResolvedValue(template());
    vi.mocked(putTemplate).mockRejectedValue(new ApiError(400, "companyWebsite must be an http(s) URL"));
    render(<AdminTemplate />);
    const site = await screen.findByLabelText("Company website");
    await user.clear(site);
    await user.type(site, "javascript:alert(1)");
    await user.click(screen.getByRole("button", { name: /save template/i }));
    expect((await screen.findByRole("alert")).textContent).toContain("http(s) URL");
    expect(screen.getByLabelText("Company website")).toHaveProperty("value", "javascript:alert(1)");
  });

  it("adds and removes checklist items", async () => {
    const user = userEvent.setup();
    vi.mocked(getTemplate).mockResolvedValue(template());
    vi.mocked(putTemplate).mockImplementation(async (t) => t);
    render(<AdminTemplate />);
    await screen.findByLabelText("Company name");

    await user.click(screen.getByRole("button", { name: /add checklist item/i }));
    const labels = screen.getAllByLabelText(/^Checklist item \d+ label$/);
    expect(labels).toHaveLength(3);
    await user.type(labels[2]!, "Meet the team");

    await user.click(screen.getByRole("button", { name: "Remove checklist item 1" }));
    expect(screen.queryByDisplayValue("Sign NDA")).toBeNull();

    await user.click(screen.getByRole("button", { name: /save template/i }));
    await waitFor(() => expect(putTemplate).toHaveBeenCalled());
    expect(vi.mocked(putTemplate).mock.calls[0]![0].checklist.map((c) => c.label)).toEqual(["Get laptop", "Meet the team"]);
  });

  it("adds and removes FAQ entries and resources", async () => {
    const user = userEvent.setup();
    vi.mocked(getTemplate).mockResolvedValue(template());
    vi.mocked(putTemplate).mockImplementation(async (t) => t);
    render(<AdminTemplate />);
    await screen.findByLabelText("Company name");

    await user.click(screen.getByRole("button", { name: /add faq entry/i }));
    expect(screen.getAllByLabelText(/^FAQ \d+ question$/)).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Remove FAQ 2" }));
    expect(screen.getAllByLabelText(/^FAQ \d+ question$/)).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: /add resource/i }));
    expect(screen.getAllByLabelText(/^Resource \d+ title$/)).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Remove resource 1" }));
    expect(screen.queryByDisplayValue("Handbook")).toBeNull();
  });

  it("shows the onboarding steps editor and saves its edits with the rest of the template", async () => {
    const user = userEvent.setup();
    const onboarding = {
      categories: [{ id: "k3f9", title: "Start", steps: [{ id: "w81m", title: "Welcome", body: "Hi", questions: [] }] }],
    };
    vi.mocked(getTemplate).mockResolvedValue(template({ onboarding }));
    vi.mocked(putTemplate).mockImplementation(async (t) => t);
    render(<AdminTemplate />);

    const steps = await screen.findByRole("region", { name: "Onboarding steps" });
    const title = within(steps).getByRole("textbox", { name: "Step 1.1 title" });
    await user.clear(title);
    await user.type(title, "Hello and welcome");
    await user.click(screen.getByRole("button", { name: /save template/i }));

    await waitFor(() => expect(putTemplate).toHaveBeenCalledTimes(1));
    expect(vi.mocked(putTemplate).mock.calls[0]![0].onboarding.categories[0]!.steps[0]!.title).toBe("Hello and welcome");
  });

  it("checks the onboarding steps before saving: lists the problems in an alert, marks the field and does not save", async () => {
    const user = userEvent.setup();
    vi.mocked(getTemplate).mockResolvedValue(template());
    render(<AdminTemplate />);
    await screen.findByLabelText("Company name");

    await user.click(screen.getByRole("button", { name: "Add category" }));
    await user.click(screen.getByRole("button", { name: /save template/i }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/category 1/i);
    expect(putTemplate).not.toHaveBeenCalled();
    const field = screen.getByRole("textbox", { name: "Category 1 title" });
    expect(field.getAttribute("aria-invalid")).toBe("true");

    // the alert links to the field and moves focus there
    await user.click(within(alert).getByRole("link", { name: /category 1/i }));
    expect(document.activeElement).toBe(field);

    // fixing the field clears the problem and the template can be saved
    vi.mocked(putTemplate).mockImplementation(async (t) => t);
    await user.type(field, "Start");
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(screen.getByRole("button", { name: /save template/i }));
    await waitFor(() => expect(putTemplate).toHaveBeenCalledTimes(1));
  });

  it("shows the server's validation message for the onboarding steps in a role=alert", async () => {
    const user = userEvent.setup();
    vi.mocked(getTemplate).mockResolvedValue(template());
    vi.mocked(putTemplate).mockRejectedValue(new ApiError(400, 'question id "x1" is not unique'));
    render(<AdminTemplate />);
    await screen.findByLabelText("Company name");
    await user.click(screen.getByRole("button", { name: /save template/i }));
    expect((await screen.findByRole("alert")).textContent).toContain('question id "x1" is not unique');
  });

  it("gives every field an accessible name and uses textareas for free text", async () => {
    vi.mocked(getTemplate).mockResolvedValue(template());
    render(<AdminTemplate />);
    await screen.findByLabelText("Company name");

    for (const el of screen.getAllByRole("textbox")) {
      const name = el.getAttribute("aria-label") ?? (el as HTMLInputElement).labels?.[0]?.textContent;
      expect(name, `${el.outerHTML.slice(0, 80)} has no label`).toBeTruthy();
    }
    expect(screen.getByLabelText("About the company").tagName).toBe("TEXTAREA");
    expect(screen.getByLabelText("Schedule").tagName).toBe("TEXTAREA");
    expect(within(screen.getByRole("group", { name: "Location type" })).getByRole("button")).toBeTruthy();
  });
});
