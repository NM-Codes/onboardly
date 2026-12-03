import type {
  AdminOnboardingDto, ChecklistItem, EmailResult, LocationType, OnboardingContent, PlacementDto,
} from "@shared/types";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Button } from "@/components/motion/button/base";
import { type ButtonState, StatefulButton } from "@/components/motion/button/stateful";
import { Checkbox } from "@/components/motion/checkbox";
import { Input } from "@/components/motion/input";
import {
  addChecklistItem, deleteChecklistItem, deletePlacement, getOnboardingProgress, getTemplate, regenerateLink, revokeLink,
  updateChecklistItem, updatePlacement,
} from "../../api";
import { CopyLink } from "../../components/CopyLink";
import { EmailStatus } from "../../components/EmailStatus";
import { Section, SelectField, TextArea } from "../../components/form";
import { StatusBadge } from "../../components/StatusBadge";
import { StudentFields } from "../../components/StudentFields";
import { formatDateTime, validateStudent } from "../../lib/format";
import { useLeaveGuard } from "../../lib/useLeaveGuard";
import { useStudent } from "../AdminStudentDetail";
import { OpenStudentView } from "../../components/OpenStudentView";
import { OnboardingProgress } from "./OnboardingProgress";
import { errorMessage, useStudents } from "./studentsContext";

const LOCATIONS = [
  { value: "onsite", label: "On-site" },
  { value: "hybrid", label: "Hybrid" },
  { value: "remote", label: "Remote" },
];

function ErrorAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
      {message}
    </p>
  );
}

const quickLink =
  "inline-flex min-h-11 items-center rounded-full border border-border bg-background px-4 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Overview: where the student is in the onboarding, and links to the other tabs. */
export function StudentOverview() {
  const { id, placement, setPlacement, demo } = useStudent();
  const [data, setData] = useState<{ onboarding: OnboardingContent; progress: AdminOnboardingDto } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(placement);
  latest.current = placement;

  useEffect(() => {
    let current = true;
    Promise.all([getTemplate(), getOnboardingProgress(id)]).then(
      ([t, progress]) => current && setData({ onboarding: t.onboarding, progress }),
      (e) => current && setError(errorMessage(e)),
    );
    return () => {
      current = false;
    };
  }, [id]);

  const base = `/admin/students/${id}`;
  let summary: React.ReactNode;
  if (error) summary = <ErrorAlert message={error} />;
  else if (!data) summary = <p role="status" className="text-muted-foreground">Loading progress…</p>;
  else {
    const steps = data.onboarding.categories.flatMap((c) => c.steps);
    const completed = new Set(data.progress.completedStepIds);
    const done = steps.filter((s) => completed.has(s.id)).length;
    const current = steps.find((s) => !completed.has(s.id));
    const usedUp = data.progress.answers.filter((a) => a.triesUsedUp).length;
    const started = data.progress.answers.length > 0 || done > 0 || data.progress.notes.trim() !== "";
    summary =
      steps.length === 0 ? (
        <p className="text-muted-foreground">There are no onboarding steps yet.</p>
      ) : (
        <>
          <div>
            <p className="font-medium">
              {done} of {steps.length} steps done
            </p>
            <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-border">
              <div className="h-full rounded-full bg-brand" style={{ width: `${(done / steps.length) * 100}%` }} />
            </div>
          </div>
          <dl className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-background p-3">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Current step</dt>
              <dd className="mt-1 break-words font-medium">{current ? current.title : "All steps done"}</dd>
            </div>
            <div className="rounded-xl border border-border bg-background p-3">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status</dt>
              <dd className="mt-1 font-medium">{started ? "Started" : "Not started yet"}</dd>
            </div>
            <div className="rounded-xl border border-border bg-background p-3">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Needs a look</dt>
              <dd className="mt-1 font-medium">
                {usedUp === 0 ? "Nothing" : `${usedUp} ${usedUp === 1 ? "question" : "questions"} with all tries used`}
              </dd>
            </div>
          </dl>
        </>
      );
  }

  const doneItems = placement.checklist.filter((c) => c.doneAt !== null).length;
  return (
    <>
      <Section title="Progress">{summary}</Section>
      {demo ? (
        <Section title="Student view" hint="See what the student sees. Opens a fresh link in a new tab.">
          <OpenStudentView id={id} onOpened={() => latest.current.linkRevokedAt && setPlacement({ ...latest.current, linkRevokedAt: null })} />
        </Section>
      ) : null}
      <Section title="Quick links">
        <div className="flex flex-wrap gap-2">
          <Link to={`${base}/answers`} className={quickLink}>
            See answers
          </Link>
          <Link to={`${base}/notes`} className={quickLink}>
            Checklist ({doneItems} of {placement.checklist.length} done)
          </Link>
          <Link to={`${base}/agreement`} className={quickLink}>
            Edit agreement
          </Link>
          <Link to={`${base}/link`} className={quickLink}>
            {placement.linkRevokedAt ? "Link disabled: make a new one" : "Student link"}
          </Link>
        </div>
      </Section>
    </>
  );
}

/** The fields the Agreement tab edits. */
const AGREEMENT_FIELDS = [
  "studentName", "studentEmail", "startDate", "endDate", "project", "learningGoals", "studentInfo", "school", "programme",
  "schedule", "firstDayInfo", "locationType", "address",
] as const;

/** Agreement: the student's details, place, schedule, first day and what else was agreed. */
export function StudentAgreement() {
  const { id, placement, setPlacement } = useStudent();
  const [draft, setDraft] = useState<PlacementDto>(placement);
  const [saveState, setSaveState] = useState<ButtonState>("idle");
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const resetTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(resetTimer.current), []);
  const dirty = AGREEMENT_FIELDS.some((k) => draft[k] !== placement[k]);
  useLeaveGuard(dirty, (pathname) => pathname === `/admin/students/${id}/agreement`);

  const edit = (patch: Partial<PlacementDto>) => {
    setDraft({ ...draft, ...patch });
    setSaved(false);
    setFormError(null);
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (saveState === "loading") return;
    const problem = validateStudent(draft);
    if (problem) return setFormError(problem);
    clearTimeout(resetTimer.current);
    setSaveState("loading");
    setFormError(null);
    try {
      const updated = await updatePlacement(id, {
        studentName: draft.studentName, studentEmail: draft.studentEmail, startDate: draft.startDate, endDate: draft.endDate,
        project: draft.project, learningGoals: draft.learningGoals, studentInfo: draft.studentInfo,
        school: draft.school, programme: draft.programme,
        schedule: draft.schedule, firstDayInfo: draft.firstDayInfo, locationType: draft.locationType, address: draft.address,
      });
      setPlacement(updated);
      setDraft(updated);
      setSaveState("success");
      setSaved(true);
    } catch (err) {
      setSaveState("error");
      setFormError(errorMessage(err));
    }
    resetTimer.current = setTimeout(() => setSaveState("idle"), 1800);
  }

  return (
    <form onSubmit={save} noValidate>
      <Section title="Agreement" hint="What the student sees under “Your internship”.">
        <StudentFields value={draft} onChange={edit} />
        <div className="grid gap-4 md:grid-cols-2">
          <SelectField label="Location type" value={draft.locationType} options={LOCATIONS} onChange={(v) => edit({ locationType: v as LocationType })} />
          <Input label="Address" value={draft.address} onChange={(v) => edit({ address: v })} />
        </div>
        <TextArea label="Schedule" rows={3} value={draft.schedule} onChange={(v) => edit({ schedule: v })} />
        <TextArea label="First day" rows={3} value={draft.firstDayInfo} onChange={(v) => edit({ firstDayInfo: v })} />
        <ErrorAlert message={formError} />
        <div className="flex flex-wrap items-center gap-4">
          <StatefulButton type="submit" state={saveState} loadingText="Saving" successText="Saved" errorText="Failed">
            Save changes
          </StatefulButton>
          {saved ? (
            <p role="status" className="text-sm text-brand">
              Changes saved.
            </p>
          ) : null}
        </div>
      </Section>
    </form>
  );
}

/** Answers: every step with the result of each question, and "Let them continue". */
export function StudentAnswers() {
  const { id, refresh } = useStudent();
  return (
    <Section title="Answers">
      <OnboardingProgress placementId={id} onChanged={refresh} />
    </Section>
  );
}

/** Notes & checklist: the student's own notes (read only) and the checklist you tick off. */
export function StudentNotes() {
  const { id, placement, setPlacement } = useStudent();
  const [notes, setNotes] = useState<string | null>(null);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyItems, setBusyItems] = useState<number[]>([]);
  const [newItem, setNewItem] = useState("");
  // The latest student, also inside an await (several checklist changes can be in flight).
  const latest = useRef(placement);
  latest.current = placement;

  useEffect(() => {
    let current = true;
    getOnboardingProgress(id).then(
      (p) => current && setNotes(p.notes),
      (e) => current && setNotesError(errorMessage(e)),
    );
    return () => {
      current = false;
    };
  }, [id]);

  const act = async (fn: () => Promise<void>) => {
    setActionError(null);
    try {
      await fn();
    } catch (e) {
      setActionError(errorMessage(e));
    }
  };
  const setChecklist = (checklist: ChecklistItem[]) => setPlacement({ ...latest.current, checklist });

  const toggle = (item: ChecklistItem, done: boolean) =>
    act(async () => {
      setBusyItems((b) => [...b, item.id]);
      try {
        const updated = await updateChecklistItem(id, item.id, { done });
        setChecklist(latest.current.checklist.map((c) => (c.id === updated.id ? updated : c)));
      } finally {
        setBusyItems((b) => b.filter((x) => x !== item.id));
      }
    });
  const addItem = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newItem.trim();
    if (!label) return;
    return act(async () => {
      const item = await addChecklistItem(id, { label, description: "" });
      setChecklist([...latest.current.checklist, item]);
      setNewItem("");
    });
  };
  const removeItem = (item: ChecklistItem) =>
    act(async () => {
      await deleteChecklistItem(id, item.id);
      setChecklist(latest.current.checklist.filter((c) => c.id !== item.id));
    });

  const doneCount = placement.checklist.filter((c) => c.doneAt !== null).length;
  return (
    <>
      <Section title="Student's notes" hint="Written by the student. Read only.">
        {notesError ? (
          <ErrorAlert message={notesError} />
        ) : notes === null ? (
          <p role="status" className="text-muted-foreground">
            Loading notes…
          </p>
        ) : notes.trim() ? (
          <p className="whitespace-pre-wrap break-words leading-7">{notes}</p>
        ) : (
          <p className="text-sm text-muted-foreground">No notes yet.</p>
        )}
      </Section>

      <Section title="Checklist" hint={`${doneCount} of ${placement.checklist.length} done`}>
        <ErrorAlert message={actionError} />
        {placement.checklist.length === 0 ? <p className="text-sm text-muted-foreground">No checklist items.</p> : null}
        <ul className="flex flex-col gap-3">
          {placement.checklist.map((c) => (
            <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-muted/60 p-4">
              <div className="flex min-w-0 flex-col gap-2">
                <Checkbox
                  checked={c.doneAt !== null}
                  disabled={busyItems.includes(c.id)}
                  onCheckedChange={(done) => toggle(c, done)}
                  label={c.label}
                  description={c.description || undefined}
                />
                <div className="flex flex-wrap items-center gap-2 pl-8 text-xs text-muted-foreground">
                  <StatusBadge status={c.doneAt ? "done" : "pending"} />
                  {c.doneAt ? (
                    <span>
                      {formatDateTime(c.doneAt)}
                      {c.doneBy ? ` by ${c.doneBy}` : ""}
                    </span>
                  ) : null}
                </div>
              </div>
              <Button type="button" variant="ghost" size="sm" aria-label={`Remove checklist item ${c.label}`} onClick={() => removeItem(c)}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
        <form onSubmit={addItem} className="flex flex-wrap items-end gap-3">
          <Input className="min-w-0 flex-1" label="New checklist item" value={newItem} onChange={setNewItem} />
          <Button type="submit" variant="outline" className="mb-0.5">
            Add item
          </Button>
        </form>
      </Section>
    </>
  );
}

/** Link: the student's link (new, disable) and deleting the student. */
export function StudentLink() {
  const { id, placement, setPlacement, demo } = useStudent();
  const { remove } = useStudents();
  const navigate = useNavigate();
  const [actionError, setActionError] = useState<string | null>(null);
  const [newLink, setNewLink] = useState<string | null>(null);
  const [emailResult, setEmailResult] = useState<EmailResult | undefined>(undefined);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const latest = useRef(placement);
  latest.current = placement;

  // Move focus to the safe choice when the confirmation opens.
  useEffect(() => {
    if (confirmingDelete) cancelRef.current?.focus();
  }, [confirmingDelete]);

  const act = async (fn: () => Promise<void>) => {
    setActionError(null);
    try {
      await fn();
    } catch (e) {
      setActionError(errorMessage(e));
    }
  };

  return (
    <>
      <ErrorAlert message={actionError} />
      <Section title="Student link" hint="The student opens this link to see their onboarding. There is no login.">
        <div className="flex flex-wrap items-center gap-3">
          {placement.linkRevokedAt ? <StatusBadge status="disabled" /> : <span className="text-sm">The link is active.</span>}
        </div>
        {newLink ? (
          <div className="flex flex-col gap-3 rounded-xl border border-brand bg-muted p-4">
            <p className="text-sm text-muted-foreground">New link. The old link no longer works. It will not be shown again, so copy it now.</p>
            <CopyLink link={newLink} email={placement.studentEmail} studentName={placement.studentName} />
          </div>
        ) : null}
        <EmailStatus result={emailResult} address={placement.studentEmail} />
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              act(async () => {
                setEmailResult(undefined);
                const { link, email } = await regenerateLink(id);
                setNewLink(link);
                setEmailResult(email);
                setPlacement({ ...latest.current, linkRevokedAt: null });
              })
            }
          >
            New link
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={placement.linkRevokedAt !== null}
            onClick={() =>
              act(async () => {
                await revokeLink(id);
                setNewLink(null);
                setEmailResult(undefined);
                setPlacement({ ...latest.current, linkRevokedAt: new Date().toISOString() });
              })
            }
          >
            Disable link
          </Button>
        </div>
      </Section>

      {demo ? (
        <Section title="Student view" hint="See what the student sees. Opens a fresh link in a new tab; the old link stops working.">
          <OpenStudentView
            id={id}
            onOpened={() => {
              setNewLink(null);
              setEmailResult(undefined);
              setPlacement({ ...latest.current, linkRevokedAt: null });
            }}
          />
        </Section>
      ) : null}

      <Section title="Delete student">
        {!confirmingDelete ? (
          <div>
            <Button type="button" variant="outline" onClick={() => setConfirmingDelete(true)}>
              Delete student
            </Button>
          </div>
        ) : (
          <div role="alertdialog" aria-labelledby="del-title" aria-describedby="del-desc" className="flex flex-col gap-3 rounded-xl border-2 border-foreground p-4">
            <h3 id="del-title" className="font-semibold">
              Delete {placement.studentName}?
            </h3>
            <p id="del-desc" className="text-sm">
              This also removes their checklist and their link. It cannot be undone.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button ref={cancelRef} type="button" variant="outline" onClick={() => setConfirmingDelete(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  setActionError(null);
                  try {
                    await deletePlacement(id);
                    remove(id);
                    navigate("/admin/students");
                  } catch (e) {
                    setActionError(errorMessage(e));
                    setConfirmingDelete(false);
                    setDeleting(false);
                  }
                }}
              >
                Delete permanently
              </Button>
            </div>
          </div>
        )}
      </Section>
    </>
  );
}
