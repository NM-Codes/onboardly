import type { PlacementDto } from "@shared/types";
import { Plus } from "lucide-react";
import { useEffect } from "react";
import { Link } from "react-router";
import { Button } from "@/components/motion/button/base";
import { StatusBadge } from "../components/StatusBadge";
import { formatDate } from "../lib/format";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { StepsProgress, useStudents } from "./admin/studentsContext";

/** Onboarding steps not done yet; the students who need the most attention are listed first. */
const openCount = (p: PlacementDto) => p.stepsTotal - p.stepsDone;

/** All students as cards. "Add student" opens the dialog from the admin layout; the list updates without a reload. */
export function AdminStudents() {
  useDocumentTitle("Students – Onboardly");
  const { students, loadError, reload, refresh, openAddStudent } = useStudents();
  // Progress changes while the handler is elsewhere: fetch again on every visit, showing the old list meanwhile.
  useEffect(refresh, [refresh]);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Students</h1>

      {loadError ? (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
            {loadError}
          </p>
          <Button type="button" variant="outline" onClick={reload}>
            Try again
          </Button>
        </div>
      ) : students === null ? (
        <p role="status" className="text-muted-foreground">
          Loading students…
        </p>
      ) : students.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-8 text-center">
          <p className="font-medium">No students yet.</p>
          <p className="mt-1 text-sm text-muted-foreground">Add one to get their personal link.</p>
          <Button type="button" className="mt-4" onClick={openAddStudent}>
            <Plus aria-hidden className="size-4" />
            Add student
          </Button>
        </div>
      ) : (
        <ul aria-label="Your students" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[...students].sort((x, y) => openCount(y) - openCount(x) || x.studentName.localeCompare(y.studentName, "sv")).map((p) => (
            <li key={p.id} className="relative flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 transition-shadow focus-within:ring-2 focus-within:ring-ring hover:shadow-md">
              <div className="min-w-0">
                {/* The link covers the whole card, so the card is one big target. */}
                <Link
                  to={`/admin/students/${p.id}/overview`}
                  className="text-lg font-semibold underline-offset-4 outline-none after:absolute after:inset-0 after:rounded-2xl hover:underline"
                >
                  {p.studentName}
                </Link>
                {p.programme || p.school ? <p className="text-sm">{[p.programme, p.school].filter(Boolean).join(" · ")}</p> : null}
                {p.studentEmail ? <p className="truncate text-sm text-muted-foreground">{p.studentEmail}</p> : null}
              </div>
              <p className="text-sm text-muted-foreground">
                {formatDate(p.startDate)} – {formatDate(p.endDate)}
              </p>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-sm">
                <StepsProgress done={p.stepsDone} total={p.stepsTotal} />
                {p.linkRevokedAt ? <StatusBadge status="disabled" /> : <span className="text-muted-foreground">Link active</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
