import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api";
import { NotesView } from "./NotesView";

vi.mock("../../api", async (orig) => ({ ...(await orig<typeof import("../../api")>()), saveNotes: vi.fn() }));
import { saveNotes } from "../../api";

beforeEach(() => vi.resetAllMocks());

describe("NotesView", () => {
  it("shows the saved notes in a labelled text area", () => {
    render(<NotesView token="tok" notes={"Remember\nthe badge"} onSaved={vi.fn()} />);
    expect(screen.getByRole("heading", { level: 1, name: "My notes" })).toBeTruthy();
    const box = screen.getByRole("textbox", { name: "Your notes" }) as HTMLTextAreaElement;
    expect(box.value).toBe("Remember\nthe badge");
    expect(box.maxLength).toBe(10000);
  });

  it("Save notes calls saveNotes and confirms", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    vi.mocked(saveNotes).mockResolvedValue(undefined);
    render(<NotesView token="tok" notes="" onSaved={onSaved} />);
    await user.type(screen.getByRole("textbox", { name: "Your notes" }), "Bring <b>ID</b>");
    await user.click(screen.getByRole("button", { name: "Save notes" }));
    expect(saveNotes).toHaveBeenCalledWith("tok", "Bring <b>ID</b>");
    expect((await screen.findByRole("status")).textContent).toBe("Saved");
    expect(onSaved).toHaveBeenCalledWith("Bring <b>ID</b>");
  });

  it("empty text may be saved", async () => {
    const user = userEvent.setup();
    vi.mocked(saveNotes).mockResolvedValue(undefined);
    render(<NotesView token="tok" notes="old" onSaved={vi.fn()} />);
    await user.clear(screen.getByRole("textbox", { name: "Your notes" }));
    await user.click(screen.getByRole("button", { name: "Save notes" }));
    expect(saveNotes).toHaveBeenCalledWith("tok", "");
    expect((await screen.findByRole("status")).textContent).toBe("Saved");
  });

  it("shows an error in an alert and keeps the text", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    vi.mocked(saveNotes).mockRejectedValue(new ApiError(500, "Something went wrong. Please try again."));
    render(<NotesView token="tok" notes="" onSaved={onSaved} />);
    await user.type(screen.getByRole("textbox", { name: "Your notes" }), "keep me");
    await user.click(screen.getByRole("button", { name: "Save notes" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/not saved/i);
    expect((screen.getByRole("textbox", { name: "Your notes" }) as HTMLTextAreaElement).value).toBe("keep me");
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("says Saved only while the text equals what was saved", async () => {
    const user = userEvent.setup();
    vi.mocked(saveNotes).mockResolvedValue(undefined);
    render(<NotesView token="tok" notes="" onSaved={vi.fn()} />);
    const box = screen.getByRole("textbox", { name: "Your notes" });
    await user.type(box, "abc");
    await user.click(screen.getByRole("button", { name: "Save notes" }));
    expect((await screen.findByRole("status")).textContent).toBe("Saved");
    await user.type(box, "d");
    expect(screen.getByRole("status").textContent).toBe("");
    await user.type(box, "{Backspace}");
    expect(screen.getByRole("status").textContent).toBe("Saved");
  });

  it("does not say Saved for text typed while saving", async () => {
    const user = userEvent.setup();
    let finish: () => void = () => {};
    vi.mocked(saveNotes).mockImplementation(() => new Promise<void>((r) => (finish = r)));
    render(<NotesView token="tok" notes="" onSaved={vi.fn()} />);
    const box = screen.getByRole("textbox", { name: "Your notes" });
    await user.type(box, "abc");
    await user.click(screen.getByRole("button", { name: "Save notes" }));
    await user.type(box, "x");
    await act(async () => finish());
    expect(screen.getByRole("status").textContent).toBe("");
  });
});
