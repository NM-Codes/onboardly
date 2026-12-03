import type { EmailResult, PlacementInput } from "@shared/types";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/motion/button/base";
import { createPlacement } from "../../api";
import { defaultEducation } from "../../brand";
import { CopyLink } from "../../components/CopyLink";
import { EmailStatus } from "../../components/EmailStatus";
import { Modal } from "../../components/Modal";
import { StudentFields } from "../../components/StudentFields";
import { validateStudent } from "../../lib/format";
import { errorMessage, useStudents } from "./studentsContext";

const EMPTY: PlacementInput = {
  studentName: "", studentEmail: "", startDate: "", endDate: "", project: "", learningGoals: "", studentInfo: "",
  ...defaultEducation,
};

/**
 * "Add student" as a modal dialog. On success it shows the one-time link; the list behind it updates at once.
 * The content is mounted only while the dialog is open, so every opening starts with an empty form.
 */
export function AddStudentDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  // While a student is being created the dialog stays open: closing would lose the one-time link.
  const busy = useRef(false);
  const close = () => {
    if (!busy.current) onClose();
  };
  return (
    <Modal open={open} onClose={close} title="Add student">
      <AddStudentContent onClose={close} onBusy={(b) => (busy.current = b)} />
    </Modal>
  );
}

function AddStudentContent({ onClose, onBusy }: { onClose: () => void; onBusy: (busy: boolean) => void }) {
  const { upsert } = useStudents();
  const [form, setForm] = useState<PlacementInput>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ id: number; name: string; email: string; link: string; emailResult?: EmailResult } | null>(
    null,
  );
  const createdRef = useRef<HTMLElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [focusForm, setFocusForm] = useState(false);

  // The form is replaced by the link: move focus to it so it cannot be missed.
  useEffect(() => {
    if (created) createdRef.current?.focus();
  }, [created]);
  useEffect(() => {
    if (!focusForm) return;
    formRef.current?.querySelector("input")?.focus();
    setFocusForm(false);
  }, [focusForm]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    const problem = validateStudent(form);
    if (problem) return setError(problem);
    setCreating(true);
    onBusy(true);
    setError(null);
    try {
      const { placement, link, email } = await createPlacement(form);
      upsert(placement);
      setForm(EMPTY);
      setCreated({ id: placement.id, name: placement.studentName, email: placement.studentEmail, link, emailResult: email });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCreating(false);
      onBusy(false);
    }
  }

  return created ? (
    <section
      ref={createdRef}
      tabIndex={-1}
      aria-labelledby="created-title"
      className="mt-4 flex flex-col gap-3 rounded-2xl border border-brand bg-muted p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <h3 id="created-title" className="font-semibold">
        Link for {created.name}
      </h3>
      <p className="text-sm text-muted-foreground">Send it now. It will not be shown again.</p>
      <EmailStatus result={created.emailResult} address={created.email} />
      <CopyLink link={created.link} email={created.email} studentName={created.name} />
      <div className="flex flex-wrap gap-3 border-t border-border pt-3">
        <Link
          to={`/admin/students/${created.id}/overview`}
          onClick={onClose}
          className="inline-flex min-h-10 items-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Open student
        </Link>
        <Button type="button" variant="outline" onClick={() => { setCreated(null); setFocusForm(true); }}>
          Add another
        </Button>
        <Button type="button" variant="ghost" onClick={onClose}>
          Done
        </Button>
      </div>
    </section>
  ) : (
    <form ref={formRef} onSubmit={create} noValidate className="mt-4 flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">No account needed. The student gets a personal link.</p>
      <StudentFields value={form} onChange={(patch) => { setForm({ ...form, ...patch }); setError(null); }} />
      {error ? (
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
          {error}
        </p>
      ) : null}
      <div>
        <Button type="submit" disabled={creating}>
          {creating ? "Creating…" : "Create student"}
        </Button>
      </div>
    </form>
  );
}
