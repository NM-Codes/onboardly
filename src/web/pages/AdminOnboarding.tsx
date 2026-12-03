import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Button } from "@/components/motion/button/base";
import { OnboardingEditor } from "../components/OnboardingEditor";
import { SaveBar } from "../components/SaveBar";
import { checkOnboarding, stepOfField } from "../lib/onboardingCheck";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { useStudents } from "./admin/studentsContext";
import { useTemplateDraft } from "./admin/useTemplateDraft";

const BASE = "/admin/onboarding";

/**
 * The guided onboarding's categories, steps and questions, one step at a time (/admin/onboarding/:stepId).
 * Save sends the whole template with only the onboarding changed; problems found before saving are listed
 * with links that open the right step.
 */
export function AdminOnboarding() {
  useDocumentTitle("Onboarding – Onboardly");
  const stepId = useParams().stepId ?? null;
  const navigate = useNavigate();
  const t = useTemplateDraft(BASE);
  const { refresh: refreshStudents } = useStudents();
  // Set by the first save attempt with problems; from then on they update as you type.
  const [checkSteps, setCheckSteps] = useState(false);
  const [focusProblems, setFocusProblems] = useState(false);
  const problemsRef = useRef<HTMLDivElement>(null);
  const pendingField = useRef<string | null>(null);

  // After a blocked save, move focus to the list of problems.
  useEffect(() => {
    if (!focusProblems) return;
    problemsRef.current?.focus();
    problemsRef.current?.scrollIntoView?.({ block: "center" });
    setFocusProblems(false);
  }, [focusProblems]);

  // A problem link may open another step first: focus its field once that step has rendered.
  useEffect(() => {
    if (!pendingField.current) return;
    const el = document.getElementById(pendingField.current);
    if (!el) return;
    pendingField.current = null;
    el.focus();
    el.scrollIntoView?.({ block: "center" });
  });

  const header = (
    <div>
      <h1 className="text-2xl font-semibold">Onboarding</h1>
      <p className="mt-1 text-sm text-muted-foreground">Categories and steps the student goes through. Changes reach every student at once.</p>
    </div>
  );

  if (t.load.status === "loading" || t.load.status === "error" || !t.draft) {
    return (
      <div className="flex flex-col gap-5">
        {header}
        {t.load.status === "loading" ? (
          <p role="status" className="text-muted-foreground">
            Loading…
          </p>
        ) : (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
              {t.load.status === "error" ? t.load.message : "The onboarding could not be loaded."}
            </p>
            <Button type="button" variant="outline" onClick={t.fetchTemplate}>
              Try again
            </Button>
          </div>
        )}
      </div>
    );
  }

  const draft = t.draft;
  const problems = checkSteps ? checkOnboarding(draft.onboarding) : [];

  function goToProblem(fid: string) {
    const target = stepOfField(draft.onboarding, fid);
    const wide = window.matchMedia?.("(min-width: 1024px)").matches ?? false;
    let to: string | null = null;
    if (target && target !== stepId) to = `${BASE}/${target}`;
    // The list of categories is hidden next to an open step on narrow screens.
    else if (target === null && stepId && !wide) to = BASE;
    if (to) {
      pendingField.current = fid;
      navigate(to);
      return;
    }
    const el = document.getElementById(fid);
    el?.focus();
    el?.scrollIntoView?.({ block: "center" });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (checkOnboarding(draft.onboarding).length > 0) {
      setCheckSteps(true);
      setFocusProblems(true);
      t.clearSaved();
      return;
    }
    if (await t.save()) {
      setCheckSteps(false);
      // Adding or removing steps changes every student's "x of y".
      refreshStudents();
    }
  }

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-5">
      {header}
      {problems.length > 0 ? (
        <div
          ref={problemsRef}
          tabIndex={-1}
          role="alert"
          aria-labelledby="steps-problems-title"
          className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-destructive outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <h2 id="steps-problems-title" className="font-semibold">
            {problems.length === 1 ? "Fix 1 problem to save" : `Fix ${problems.length} problems to save`}
          </h2>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm">
            {problems.slice(0, 8).map((p) => (
              <li key={p.fieldId + p.message}>
                <a
                  href={`#${p.fieldId}`}
                  className="inline-block py-1 underline underline-offset-4"
                  onClick={(ev) => {
                    ev.preventDefault();
                    goToProblem(p.fieldId);
                  }}
                >
                  {p.message}
                </a>
              </li>
            ))}
          </ul>
          {problems.length > 8 ? <p className="mt-1 text-sm">…and {problems.length - 8} more, marked in the list.</p> : null}
        </div>
      ) : null}

      <OnboardingEditor
        value={draft.onboarding}
        onChange={(onboarding) => t.edit({ onboarding })}
        showErrors={checkSteps}
        stepId={stepId}
        basePath={BASE}
      />
      <SaveBar state={t.saveState} dirty={t.dirty} savedOk={t.savedOk} error={t.saveError} />
    </form>
  );
}
