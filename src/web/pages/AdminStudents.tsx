import type { PlacementDto, PlacementInput } from "@shared/types";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/motion/button/base";
import { CopyLink } from "../components/CopyLink";
import { Section } from "../components/form";
import { StatusBadge } from "../components/StatusBadge";
import { StudentFields } from "../components/StudentFields";
import { ApiError, createPlacement, listPlacements } from "../api";
import { formatDate, validateStudent } from "../lib/format";

const EMPTY: PlacementInput = {
  studentName: "", studentEmail: "", startDate: "", endDate: "", project: "", learningGoals: "", studentInfo: "",
};
const errorMessage = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Please try again.");

export function AdminStudents() {
  const [placements, setPlacements] = useState<PlacementDto[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<PlacementInput>(EMPTY);
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ name: string; link: string } | null>(null);

  const load = () => {
    setLoadError(null);
    setPlacements(null);
    listPlacements().then(setPlacements, (e) => setLoadError(errorMessage(e)));
  };
  useEffect(load, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    const problem = validateStudent(form);
    if (problem) return setFormError(problem);
    setCreating(true);
    setFormError(null);
    try {
      const { placement, link } = await createPlacement(form);
      setCreated({ name: placement.studentName, link });
      setPlacements((list) => [placement, ...(list ?? [])]);
      setForm(EMPTY);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Students</h1>

      {created ? (
        <section aria-labelledby="created-title" className="rounded-2xl border border-brand bg-muted p-5 sm:p-6">
          <h2 id="created-title" className="text-lg font-semibold">
            Link for {created.name}
          </h2>
          <p className="mb-3 mt-1 text-sm text-muted-foreground">
            Send this link to the student. It will not be shown again, so copy it now. If it is lost, create a new link on the
            student's page.
          </p>
          <CopyLink link={created.link} />
          <div className="mt-3">
            <Button type="button" variant="ghost" size="sm" onClick={() => setCreated(null)}>
              Hide link
            </Button>
          </div>
        </section>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <Section title="Your students">
        {loadError ? (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
              {loadError}
            </p>
            <Button type="button" variant="outline" onClick={load}>
              Try again
            </Button>
          </div>
        ) : placements === null ? (
          <p role="status" className="text-muted-foreground">
            Loading students…
          </p>
        ) : placements.length === 0 ? (
          <p className="text-muted-foreground">No students yet. Add the first one with the form.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {placements.map((p) => {
              const done = p.checklist.filter((c) => c.doneAt !== null).length;
              return (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/60 p-4">
                  <div className="min-w-0">
                    <Link to={`/admin/students/${p.id}`} className="font-medium underline-offset-4 hover:underline focus-visible:underline">
                      {p.studentName}
                    </Link>
                    <p className="text-sm text-muted-foreground">
                      {formatDate(p.startDate)} – {formatDate(p.endDate)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span>
                      {done} of {p.checklist.length} done
                    </span>
                    {p.linkRevokedAt ? <StatusBadge status="disabled" /> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <form onSubmit={create} noValidate>
        <Section title="Add a student" hint="The student gets a copy of the current template. They do not need an account.">
          <StudentFields value={form} onChange={(patch) => { setForm({ ...form, ...patch }); setFormError(null); }} />
          {formError ? (
            <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
              {formError}
            </p>
          ) : null}
          <div>
            <Button type="submit" disabled={creating}>
              {creating ? "Creating…" : "Create student"}
            </Button>
          </div>
        </Section>
      </form>
      </div>
    </div>
  );
}
