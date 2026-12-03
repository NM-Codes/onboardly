import { Save } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/motion/button/base";
import { saveNotes } from "../../api";
import { PageHeader } from "./parts";

/** Same limit as the server. */
export const MAX_NOTES = 10_000;

/** "My notes": the student's own space. Saved with a button; the coordinator can read it too. */
export function NotesView({ token, notes, onSaved }: { token: string; notes: string; onSaved: (text: string) => void }) {
  const [draft, setDraft] = useState(notes);
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  // The text the server last confirmed; "Saved" shows only while the field still holds exactly that.
  const [savedText, setSavedText] = useState<string | null>(null);
  const [error, setError] = useState("");
  const id = useId();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const text = draft;
    setState("saving");
    try {
      await saveNotes(token, text);
      setSavedText(text);
      setState("idle");
      onSaved(text);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setState("error");
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="My notes" subtitle="Your own space. Your coordinator can read it too." />
      <form onSubmit={submit} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <label htmlFor={id} className="font-semibold">
          Your notes
        </label>
        <textarea
          id={id}
          value={draft}
          maxLength={MAX_NOTES}
          rows={14}
          onChange={(e) => setDraft(e.target.value)}
          className="block w-full resize-y rounded-xl border border-border bg-background/60 px-4 py-3 leading-7 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" className="h-11" disabled={state === "saving"}>
            <Save aria-hidden className="size-4" />
            Save notes
          </Button>
          <p role="status" className="text-sm font-medium">
            {state !== "saving" && savedText !== null && draft === savedText ? "Saved" : ""}
          </p>
          <span className="ml-auto text-xs text-muted-foreground">{`${draft.length} / ${MAX_NOTES}`}</span>
        </div>
        {state === "error" ? (
          <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
            Your notes were not saved. {error}
          </p>
        ) : null}
      </form>
    </div>
  );
}
