import type { ChecklistItem, LocationType, PlacementDto } from "@shared/types";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Button } from "@/components/motion/button/base";
import { Checkbox } from "@/components/motion/checkbox";
import { Input } from "@/components/motion/input";
import { type ButtonState, StatefulButton } from "@/components/motion/button/stateful";
import {
  ApiError, addChecklistItem, deleteChecklistItem, deletePlacement, getPlacement,
  regenerateLink, revokeLink, updateChecklistItem, updatePlacement,
} from "../api";
import { CopyLink } from "../components/CopyLink";
import { Section, SelectField, TextArea } from "../components/form";
import { StatusBadge } from "../components/StatusBadge";
import { StudentFields } from "../components/StudentFields";
import { formatDate, formatDateTime, validateStudent } from "../lib/format";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { OnboardingProgress } from "./admin/OnboardingProgress";

const LOCATIONS = [
  { value: "onsite", label: "On-site" },
  { value: "hybrid", label: "Hybrid" },
  { value: "remote", label: "Remote" },
];
const errorMessage = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Please try again.");

export function AdminStudentDetail() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const [placement, setPlacement] = useState<PlacementDto | null>(null);
  useDocumentTitle(placement ? `${placement.studentName} – Onboardly` : "Student – Onboardly");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<PlacementDto | null>(null);

  const [saveState, setSaveState] = useState<ButtonState>("idle");
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyItems, setBusyItems] = useState<number[]>([]);
  const [newItem, setNewItem] = useState("");
  const [newLink, setNewLink] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const resetTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (!Number.isInteger(id) || id < 1) return setLoadError("Student not found.");
    getPlacement(id).then(
      (p) => {
        setPlacement(p);
        setDraft(p);
      },
      (e) => setLoadError(e instanceof ApiError && e.status === 404 ? "Student not found." : errorMessage(e)),
    );
    return () => clearTimeout(resetTimer.current);
  }, [id]);

  // Move focus to the safe choice when the confirmation opens.
  useEffect(() => {
    if (confirmingDelete) cancelRef.current?.focus();
  }, [confirmingDelete]);

  if (loadError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
          {loadError}
        </p>
        <Link to="/admin/students" className="underline underline-offset-4">
          Back to students
        </Link>
      </div>
    );
  }
  if (!placement || !draft) {
    return (
      <p role="status" className="text-muted-foreground">
        Loading student…
      </p>
    );
  }

  const edit = (patch: Partial<PlacementDto>) => {
    setDraft({ ...draft, ...patch });
    setSaved(false);
    setFormError(null);
  };
  /** Runs a server action; any failure is shown in the page-level alert. */
  const act = async (fn: () => Promise<void>) => {
    setActionError(null);
    try {
      await fn();
    } catch (e) {
      setActionError(errorMessage(e));
    }
  };
  const replaceItem = (item: ChecklistItem) =>
    setPlacement((p) => p && { ...p, checklist: p.checklist.map((c) => (c.id === item.id ? item : c)) });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || saveState === "loading") return;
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

  const toggle = (item: ChecklistItem, done: boolean) =>
    act(async () => {
      setBusyItems((b) => [...b, item.id]);
      try {
        replaceItem(await updateChecklistItem(id, item.id, { done }));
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
      setPlacement((p) => p && { ...p, checklist: [...p.checklist, item] });
      setNewItem("");
    });
  };

  const removeItem = (item: ChecklistItem) =>
    act(async () => {
      await deleteChecklistItem(id, item.id);
      setPlacement((p) => p && { ...p, checklist: p.checklist.filter((c) => c.id !== item.id) });
    });

  const doneCount = placement.checklist.filter((c) => c.doneAt !== null).length;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <div>
        <Link to="/admin/students" className="inline-block py-1.5 text-sm text-muted-foreground underline-offset-4 hover:underline">
          ← All students
        </Link>
        <h1 className="mt-1 text-2xl font-semibold">{placement.studentName}</h1>
        {placement.programme || placement.school ? (
          <p className="font-medium">{[placement.programme, placement.school].filter(Boolean).join(" · ")}</p>
        ) : null}
        <p className="text-muted-foreground">
          {formatDate(placement.startDate)} – {formatDate(placement.endDate)}
        </p>
      </div>

      {actionError ? (
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
          {actionError}
        </p>
      ) : null}

      <Section title="Onboarding progress">
        <OnboardingProgress placementId={id} />
      </Section>

      <form onSubmit={save} noValidate>
        <Section title="Student details">
          <StudentFields value={draft} onChange={edit} />
          <div className="grid gap-4 md:grid-cols-2">
            <SelectField
              label="Location type"
              value={draft.locationType}
              options={LOCATIONS}
              onChange={(v) => edit({ locationType: v as LocationType })}
            />
            <Input label="Address" value={draft.address} onChange={(v) => edit({ address: v })} />
          </div>
          <TextArea label="Schedule" rows={3} value={draft.schedule} onChange={(v) => edit({ schedule: v })} />
          <TextArea label="First day" rows={3} value={draft.firstDayInfo} onChange={(v) => edit({ firstDayInfo: v })} />
          {formError ? (
            <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
              {formError}
            </p>
          ) : null}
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

      <Section title="Checklist" hint={`${doneCount} of ${placement.checklist.length} done`}>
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

      <Section title="Student link" hint="The student opens this link to see their onboarding. There is no login.">
        <div className="flex flex-wrap items-center gap-3">
          {placement.linkRevokedAt ? <StatusBadge status="disabled" /> : <span className="text-sm">The link is active.</span>}
        </div>
        {newLink ? (
          <div className="flex flex-col gap-3 rounded-xl border border-brand bg-muted p-4">
            <p className="text-sm text-muted-foreground">
              This is the new link. The old link no longer works. It will not be shown again, so copy it now.
            </p>
            <CopyLink link={newLink} email={placement.studentEmail} studentName={placement.studentName} />
          </div>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              act(async () => {
                const { link } = await regenerateLink(id);
                setNewLink(link);
                setPlacement((p) => p && { ...p, linkRevokedAt: null });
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
                setPlacement((p) => p && { ...p, linkRevokedAt: new Date().toISOString() });
              })
            }
          >
            Disable link
          </Button>
        </div>
      </Section>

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
    </div>
  );
}
