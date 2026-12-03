import type { PlacementDto } from "@shared/types";
import { useCallback, useEffect, useState } from "react";
import { Link, Outlet, useOutletContext, useParams } from "react-router";
import { ApiError, getPlacement } from "../api";
import { SectionTabs } from "../components/SectionTabs";
import { StatusBadge } from "../components/StatusBadge";
import { formatDate } from "../lib/format";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import type { AdminOutletContext } from "./admin/AdminLayout";
import { StepsProgress, errorMessage, useStudents } from "./admin/studentsContext";

export interface StudentContext {
  id: number;
  placement: PlacementDto;
  /** Replaces the student here, in the header and in the navbar's list. */
  setPlacement: (p: PlacementDto) => void;
  /** Loads the student again (e.g. after "Let them continue" changed the step count). */
  refresh: () => void;
  /** True in a demo workspace. */
  demo: boolean;
}

/** The current student, for the tabs below /admin/students/:id. */
export const useStudent = () => useOutletContext<StudentContext>();

/** One student: header (name, programme, dates, progress) and tabs, each with its own address. */
export function AdminStudentDetail() {
  const id = Number(useParams().id);
  const { upsert } = useStudents();
  const demo = useOutletContext<AdminOutletContext | null>()?.demo ?? false;
  const [placement, setPlacementState] = useState<PlacementDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  useDocumentTitle(placement ? `${placement.studentName} – Onboardly` : "Student – Onboardly");

  const setPlacement = useCallback(
    (p: PlacementDto) => {
      setPlacementState(p);
      upsert(p);
    },
    [upsert],
  );
  const refresh = useCallback(() => {
    getPlacement(id).then(setPlacement, () => {
      // The page keeps what it shows; the next load will catch up.
    });
  }, [id, setPlacement]);

  useEffect(() => {
    setPlacementState(null);
    setLoadError(null);
    if (!Number.isInteger(id) || id < 1) return setLoadError("Student not found.");
    let current = true;
    getPlacement(id).then(
      (p) => {
        if (!current) return;
        setPlacementState(p);
        // Fresher than the shared list: the navbar and the list show the same counts.
        upsert(p);
      },
      (e) => current && setLoadError(e instanceof ApiError && e.status === 404 ? "Student not found." : errorMessage(e)),
    );
    return () => {
      current = false;
    };
  }, [id, upsert]);

  if (loadError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <h1 className="text-2xl font-semibold">Student</h1>
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
          {loadError}
        </p>
        <Link to="/admin/students" className="inline-block py-1.5 underline underline-offset-4">
          Back to students
        </Link>
      </div>
    );
  }
  if (!placement || placement.id !== id) {
    return (
      <div className="flex flex-col gap-3">
        <h1 className="text-2xl font-semibold">Student</h1>
        <p role="status" className="text-muted-foreground">
          Loading student…
        </p>
      </div>
    );
  }

  const base = `/admin/students/${id}`;
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-semibold">{placement.studentName}</h1>
          {placement.programme || placement.school ? (
            <p className="font-medium">{[placement.programme, placement.school].filter(Boolean).join(" · ")}</p>
          ) : null}
          <p className="text-sm text-muted-foreground">
            {formatDate(placement.startDate)} – {formatDate(placement.endDate)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <StepsProgress done={placement.stepsDone} total={placement.stepsTotal} />
          {placement.linkRevokedAt ? <StatusBadge status="disabled" /> : null}
        </div>
      </div>
      <SectionTabs
        label="Student sections"
        tabs={[
          { to: `${base}/overview`, label: "Overview" },
          { to: `${base}/agreement`, label: "Agreement" },
          { to: `${base}/answers`, label: "Answers" },
          { to: `${base}/notes`, label: "Notes & checklist" },
          { to: `${base}/link`, label: "Link" },
        ]}
      />
      <div key={id} className="flex flex-col gap-5">
        <Outlet context={{ id, placement, setPlacement, refresh, demo } satisfies StudentContext} />
      </div>
    </div>
  );
}
