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

const onboarding = () => ({
  categories: [{
    id: "k3f9", title: "Start", steps: [
      { id: "w81m", title: "Welcome", body: "Hi", questions: [] },
      { id: "a7zq", title: "Tools", body: "", questions: [] },
    ],
  }],
});
const save = () => screen.getByRole("button", { name: /save changes/i });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(listPlacements).mockResolvedValue([]);
});

describe("Onboarding page", () => {
  it("shows the categories and steps with an overview until a step is picked", async () => {
    vi.mocked(getTemplate).mockResolvedValue(template({ onboarding: onboarding() }));
    renderAdmin("/admin/onboarding");
    expect(screen.getByRole("heading", { level: 1, name: "Onboarding" })).toBeTruthy();
    const list = await screen.findByRole("navigation", { name: "Categories and steps" });
    expect(within(list).getByRole("link", { name: /1\.1 Welcome/ }).getAttribute("href")).toBe("/admin/onboarding/w81m");
    expect(screen.getByText(/pick a step/i)).toBeTruthy();
    expect(document.title).toBe("Onboarding – Onboardly");
    // only the onboarding: no company fields here
    expect(screen.queryByLabelText("Company name")).toBeNull();
  });

  it("edits one step at its own address and saves the whole template with only the onboarding changed", async () => {
    const user = userEvent.setup();
    vi.mocked(getTemplate).mockResolvedValue(template({ onboarding: onboarding() }));
    vi.mocked(putTemplate).mockImplementation(async (t) => t);
    renderAdmin("/admin/onboarding/w81m");
    const title = await screen.findByRole("textbox", { name: "Step 1.1 title" });
    await user.clear(title);
    await user.type(title, "Hello and welcome");
    expect(screen.getByText(/unsaved changes/i)).toBeTruthy();
    await user.click(save());

    await waitFor(() => expect(putTemplate).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(putTemplate).mock.calls[0]![0];
    const expected = onboarding();
    expected.categories[0]!.steps[0]!.title = "Hello and welcome";
    expect(sent).toEqual(template({ onboarding: expected }));
    expect(await screen.findByText(/changes saved/i)).toBeTruthy();
    // the step counts of the students change with the steps: the shared list is fetched again
    await waitFor(() => expect(listPlacements).toHaveBeenCalledTimes(2));
  });

  it("keeps what was typed while a save was on its way", async () => {
    const user = userEvent.setup();
    vi.mocked(getTemplate).mockResolvedValue(template({ onboarding: onboarding() }));
    let resolve!: (t: ReturnType<typeof template>) => void;
    vi.mocked(putTemplate).mockImplementation((t) => new Promise((r) => (resolve = () => r(t))));
    renderAdmin("/admin/onboarding/w81m");
    const body = await screen.findByRole("textbox", { name: "Step 1.1 text" });
    await user.type(body, "!");
    await user.click(save());
    await user.type(body, "?");
    resolve(template());
    await screen.findByText(/changes saved/i);
    expect(screen.getByRole("textbox", { name: "Step 1.1 text" })).toHaveProperty("value", "Hi!?");
    expect(screen.getByText(/unsaved changes/i)).toBeTruthy();
  });

  it("checks the steps before saving: lists the problems, links to a field in another step and does not save", async () => {
    const user = userEvent.setup();
    const ob = onboarding();
    ob.categories[0]!.steps[1]!.title = "";
    vi.mocked(getTemplate).mockResolvedValue(template({ onboarding: ob }));
    renderAdmin("/admin/onboarding/w81m");
    await screen.findByRole("textbox", { name: "Step 1.1 title" });
    await user.click(save());

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/step 1\.2: add a title/i);
    expect(putTemplate).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(alert);

    // the problem is in another step: the link opens that step and focuses the field
    await user.click(within(alert).getByRole("link", { name: /step 1\.2/i }));
    expect(pathname()).toBe("/admin/onboarding/a7zq");
    const field = screen.getByRole("textbox", { name: "Step 1.2 title" });
    await waitFor(() => expect(document.activeElement).toBe(field));
    expect(field.getAttribute("aria-invalid")).toBe("true");

    vi.mocked(putTemplate).mockImplementation(async (t) => t);
    await user.type(field, "Tools");
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(save());
    await waitFor(() => expect(putTemplate).toHaveBeenCalledTimes(1));
  });

  it("shows the server's validation message in a role=alert", async () => {
    const user = userEvent.setup();
    vi.mocked(getTemplate).mockResolvedValue(template({ onboarding: onboarding() }));
    vi.mocked(putTemplate).mockRejectedValue(new ApiError(400, 'question id "x1" is not unique'));
    renderAdmin("/admin/onboarding");
    await screen.findByRole("navigation", { name: "Categories and steps" });
    await user.click(save());
    expect((await screen.findByRole("alert")).textContent).toContain('question id "x1" is not unique');
  });

  it("keeps unsaved edits when moving between steps", async () => {
    const user = userEvent.setup();
    vi.mocked(getTemplate).mockResolvedValue(template({ onboarding: onboarding() }));
    renderAdmin("/admin/onboarding/w81m");
    await user.type(await screen.findByRole("textbox", { name: "Step 1.1 text" }), " there");
    const list = screen.getByRole("navigation", { name: "Categories and steps" });
    await user.click(within(list).getByRole("link", { name: /1\.2 Tools/ }));
    await user.click(within(list).getByRole("link", { name: /1\.1 Welcome/ }));
    expect(screen.getByRole("textbox", { name: "Step 1.1 text" })).toHaveProperty("value", "Hi there");
  });

  it("shows a load error with Try again", async () => {
    const user = userEvent.setup();
    vi.mocked(getTemplate).mockRejectedValueOnce(new ApiError(500, "Something went wrong. Please try again."));
    renderAdmin("/admin/onboarding");
    expect((await within(screen.getByRole("main")).findByRole("alert")).textContent).toContain("Something went wrong");
    vi.mocked(getTemplate).mockResolvedValue(template({ onboarding: onboarding() }));
    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByRole("navigation", { name: "Categories and steps" })).toBeTruthy();
  });
});
