import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { pathname, placement, renderAdmin } from "./admin/test-fixtures";

vi.mock("../api", async (orig) => ({
  ...(await orig<typeof import("../api")>()),
  login: vi.fn(),
  startDemo: vi.fn(),
  listPlacements: vi.fn(),
  getMe: vi.fn(),
}));
import * as api from "../api";

const EXPIRES = new Date(Date.now() + 24 * 3600_000).toISOString();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listPlacements).mockResolvedValue([placement()]);
  vi.mocked(api.getMe).mockResolvedValue({ workspace: { kind: "owner", name: "Owner", expiresAt: EXPIRES } });
});

async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Username"), "anna");
  await user.type(screen.getByLabelText("Password"), "secret-pass");
  await user.click(screen.getByRole("button", { name: "Log in" }));
}

describe("Login page", () => {
  it("has logos, a heading, labelled fields with autocomplete, the demo button and its texts, and a title", () => {
    renderAdmin("/login");
    expect(screen.getByRole("heading", { level: 1, name: "Log in" })).toBeTruthy();
    expect(screen.getByLabelText("Username").getAttribute("autocomplete")).toBe("username");
    const password = screen.getByLabelText("Password");
    expect(password.getAttribute("autocomplete")).toBe("current-password");
    expect(password.getAttribute("type")).toBe("password");
    expect(screen.getByRole("button", { name: "Try the demo" })).toBeTruthy();
    expect(screen.getByText("Your own demo workspace, deleted after 24 hours.")).toBeTruthy();
    expect(screen.getByText("Tip: in the demo, press See the student view to see what interns see.")).toBeTruthy();
    expect(screen.getByAltText("Chas Academy")).toBeTruthy();
    expect(document.title).toBe("Log in – Onboardly");
    expect(screen.queryByText("Your session has ended.")).toBeNull();
  });

  it("logs in and goes to the students", async () => {
    const user = userEvent.setup();
    vi.mocked(api.login).mockResolvedValue({ workspace: { kind: "owner", expiresAt: EXPIRES } });
    renderAdmin("/login");
    await fillAndSubmit(user);
    expect(api.login).toHaveBeenCalledWith("anna", "secret-pass");
    await screen.findByRole("heading", { level: 1, name: "Students" });
    expect(pathname()).toBe("/admin/students");
  });

  it("while logging in both buttons are aria-disabled (focus stays on Log in) and a second press sends nothing", async () => {
    const user = userEvent.setup();
    vi.mocked(api.login).mockReturnValue(new Promise(() => {}));
    renderAdmin("/login");
    await fillAndSubmit(user);
    const button = screen.getByRole("button", { name: /logging in/i }) as HTMLButtonElement;
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.disabled).toBe(false);
    expect(document.activeElement).toBe(button);
    const demo = screen.getByRole("button", { name: "Try the demo" });
    expect(demo.getAttribute("aria-disabled")).toBe("true");
    await user.click(button);
    await user.click(demo);
    expect(api.login).toHaveBeenCalledTimes(1);
    expect(api.startDemo).not.toHaveBeenCalled();
  });

  it("wrong username or password: role=alert below Log in, both fields invalid and pointing to it", async () => {
    const user = userEvent.setup();
    vi.mocked(api.login).mockRejectedValue(new ApiError(401, "You are not signed in.", "invalid_login"));
    renderAdmin("/login");
    await fillAndSubmit(user);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Wrong username or password.");
    expect(pathname()).toBe("/login");
    const button = screen.getByRole("button", { name: "Log in" });
    expect(button.getAttribute("aria-disabled")).toBeNull();
    // nothing above the button moved: the message comes after it
    expect(button.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const label of ["Username", "Password"]) {
      const field = screen.getByLabelText(label);
      expect(field.getAttribute("aria-invalid")).toBe("true");
      expect(field.getAttribute("aria-describedby")).toBe(alert.id);
    }
    // editing a field clears its error state
    await user.type(screen.getByLabelText("Password"), "x");
    expect(screen.getByLabelText("Password").getAttribute("aria-invalid")).toBeNull();
    expect(screen.getByLabelText("Username").getAttribute("aria-invalid")).toBe("true");
  });

  it("too many attempts: role=alert", async () => {
    const user = userEvent.setup();
    vi.mocked(api.login).mockRejectedValue(new ApiError(429, "x", "too_many_attempts"));
    renderAdmin("/login");
    await fillAndSubmit(user);
    expect((await screen.findByRole("alert")).textContent).toBe("Too many attempts. Try again in 15 minutes.");
  });

  it("empty fields are not sent; only the empty field is invalid and points to the message", async () => {
    const user = userEvent.setup();
    renderAdmin("/login");
    await user.type(screen.getByLabelText("Password"), "secret-pass");
    await user.click(screen.getByRole("button", { name: "Log in" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Enter your username and password.");
    expect(api.login).not.toHaveBeenCalled();
    const username = screen.getByLabelText("Username");
    expect(username.getAttribute("aria-invalid")).toBe("true");
    expect(username.getAttribute("aria-describedby")).toBe(alert.id);
    expect(screen.getByLabelText("Password").getAttribute("aria-invalid")).toBeNull();
    expect(screen.getByLabelText("Password").getAttribute("aria-describedby")).toBeNull();
  });

  it("Try the demo starts a demo workspace and goes to the students", async () => {
    const user = userEvent.setup();
    vi.mocked(api.startDemo).mockResolvedValue({ workspace: { kind: "demo", expiresAt: EXPIRES } });
    renderAdmin("/login");
    await user.click(screen.getByRole("button", { name: "Try the demo" }));
    await screen.findByRole("heading", { level: 1, name: "Students" });
    expect(api.startDemo).toHaveBeenCalledTimes(1);
    expect(pathname()).toBe("/admin/students");
  });

  it("demo busy: role=alert", async () => {
    const user = userEvent.setup();
    vi.mocked(api.startDemo).mockRejectedValue(new ApiError(503, "x", "demo_busy"));
    renderAdmin("/login");
    const demo = screen.getByRole("button", { name: "Try the demo" });
    await user.click(demo);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("The demo is busy, try again later.");
    // shown under the demo button, so nothing above it moves; the login fields are not marked
    expect(demo.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByLabelText("Username").getAttribute("aria-invalid")).toBeNull();
  });

  it("demo rate limited: role=alert", async () => {
    const user = userEvent.setup();
    vi.mocked(api.startDemo).mockRejectedValue(new ApiError(429, "x", "demo_rate_limited"));
    renderAdmin("/login");
    await user.click(screen.getByRole("button", { name: "Try the demo" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Too many demos started from your network. Try again in an hour.");
  });

  it("?ended=1 says the session has ended", () => {
    renderAdmin("/login?ended=1");
    expect(screen.getByText("Your session has ended.")).toBeTruthy();
  });
});

describe("Session ending (real api module, stubbed fetch)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("a 401 from any admin call sends the handler to /login with 'Your session has ended.'", async () => {
    // listPlacements and getMe are mocked above; the template call goes through the real request().
    const { getTemplate } = await vi.importActual<typeof import("../api")>("../api");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    renderAdmin("/admin/students");
    await screen.findByRole("heading", { level: 1, name: "Students" });
    await getTemplate().catch(() => {});
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/template", expect.objectContaining({ credentials: "same-origin" }));
    expect(await screen.findByText("Your session has ended.")).toBeTruthy();
    expect(pathname()).toBe("/login");
  });

  it("a 401 from the login call itself does not count as a session ending", async () => {
    const { login } = await vi.importActual<typeof import("../api")>("../api");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "invalid_login" }), { status: 401 })));
    renderAdmin("/admin/students");
    await screen.findByRole("heading", { level: 1, name: "Students" });
    await expect(login("a", "b")).rejects.toMatchObject({ status: 401, code: "invalid_login" });
    await waitFor(() => expect(pathname()).toBe("/admin/students"));
  });
});
