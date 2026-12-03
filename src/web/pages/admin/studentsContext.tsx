import type { PlacementDto } from "@shared/types";
import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, listPlacements } from "../../api";

export const errorMessage = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Please try again.");

interface StudentsState {
  /** null while loading. */
  students: PlacementDto[] | null;
  loadError: string | null;
  reload: () => void;
  /** Fetches the list again but keeps showing the current one meanwhile (step counts change outside this page). */
  refresh: () => void;
  /** Adds a new student or replaces one that changed, so the navbar and the list stay current without a reload. */
  upsert: (p: PlacementDto) => void;
  remove: (id: number) => void;
  /** Opens the "Add student" dialog (it lives in the admin layout). */
  openAddStudent: () => void;
}

const StudentsContext = createContext<StudentsState | null>(null);

/** The handler's students, loaded once for the whole admin area (navbar dropdown, list, detail pages). */
export function StudentsProvider({ children, openAddStudent }: { children: ReactNode; openAddStudent: () => void }) {
  const [students, setStudents] = useState<PlacementDto[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // One request at a time; a newer request wins over an older one that answers later.
  const listRef = useRef(students);
  listRef.current = students;
  const latest = useRef(0);
  const inFlight = useRef(false);
  const fetchList = useCallback((quiet: boolean) => {
    if (inFlight.current && quiet) return;
    const n = ++latest.current;
    inFlight.current = true;
    if (!quiet) {
      setLoadError(null);
      setStudents(null);
    }
    listPlacements().then(
      (list) => {
        if (n !== latest.current) return;
        inFlight.current = false;
        setLoadError(null);
        setStudents(list);
      },
      (e) => {
        if (n !== latest.current) return;
        inFlight.current = false;
        // A quiet refresh that fails keeps the list it has; only a missing list shows the error.
        if (listRef.current === null) setLoadError(errorMessage(e));
      },
    );
  }, []);
  const reload = useCallback(() => fetchList(false), [fetchList]);
  const refresh = useCallback(() => fetchList(true), [fetchList]);
  useEffect(refresh, [refresh]);

  const upsert = useCallback(
    (p: PlacementDto) =>
      setStudents((list) => (list?.some((s) => s.id === p.id) ? list.map((s) => (s.id === p.id ? p : s)) : [p, ...(list ?? [])])),
    [],
  );
  const remove = useCallback((id: number) => {
    // A list request already in flight was answered before the delete and could bring the student back: ignore it
    // (the next refresh, e.g. on the Students page, fetches the list again).
    latest.current++;
    inFlight.current = false;
    setStudents((list) => list && list.filter((s) => s.id !== id));
  }, []);

  const value = useMemo(
    () => ({ students, loadError, reload, refresh, upsert, remove, openAddStudent }),
    [students, loadError, reload, refresh, upsert, remove, openAddStudent],
  );
  return <StudentsContext.Provider value={value}>{children}</StudentsContext.Provider>;
}

export function useStudents(): StudentsState {
  const ctx = useContext(StudentsContext);
  if (!ctx) throw new Error("useStudents must be used inside StudentsProvider");
  return ctx;
}

/** "x of y steps" with a small bar (the bar is decoration; the text carries the information). */
export function StepsProgress({ done, total, className }: { done: number; total: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className ?? ""}`}>
      <span aria-hidden className="h-1.5 w-16 overflow-hidden rounded-full bg-border">
        <span className="block h-full rounded-full bg-brand" style={{ width: total > 0 ? `${(done / total) * 100}%` : "0%" }} />
      </span>
      <span>
        {done} of {total} steps
      </span>
    </span>
  );
}
