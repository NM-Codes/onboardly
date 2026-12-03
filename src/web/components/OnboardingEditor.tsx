import type { Category, OnboardingContent, Question, QuestionType, Step } from "@shared/types";
import { ArrowLeft } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { Button } from "@/components/motion/button/base";
import { cn } from "@/lib/utils";
import { newId } from "../lib/ids";
import { LIMITS, checkOnboarding, fieldId, questionName, stepName, stepOfField } from "../lib/onboardingCheck";
import {
  CardHeader, type Errors, LongTextField, MoveButtons, RemoveButton, RemoveRowButton, TextField, focusAfterMove, move,
} from "./editorParts";
import { QUESTION_TYPES, QuestionEditor, newQuestion } from "./QuestionEditor";

const ADD_CATEGORY_ID = fieldId("categories", "add");
const NO_ERRORS: Errors = new Map();
const stepHeadingId = (id: string) => fieldId(id, "heading");

/**
 * Editor for the guided onboarding in two panes: on the left the categories with their steps (add, rename,
 * move, remove), on the right the one step at `stepId` (title, text and questions). Each step has its own
 * address (`basePath/:stepId`); on narrow screens only one of the panes is shown. Reordering uses Move up /
 * Move down buttons, and focus follows the item after add, move and remove. With `showErrors`, every field the
 * client check finds a problem in shows its message, and steps with problems are marked in the list.
 */
export function OnboardingEditor({
  value,
  onChange,
  showErrors = false,
  stepId,
  basePath,
}: {
  value: OnboardingContent;
  onChange: (next: OnboardingContent) => void;
  showErrors?: boolean;
  /** The step being edited, from the address; null for the overview. */
  stepId: string | null;
  /** e.g. "/admin/onboarding"; a step is at `${basePath}/${step.id}`. */
  basePath: string;
}) {
  const navigate = useNavigate();
  const pendingFocus = useRef<{ id: string; at: number } | null>(null);
  const focusLater = (domId: string) => {
    pendingFocus.current = { id: domId, at: Date.now() };
  };
  // Runs after every render: the element to focus exists only once the change has rendered. A new step
  // appears only after the navigation to it (a later render), so a request waits a moment for its element.
  useEffect(() => {
    const p = pendingFocus.current;
    if (!p) return;
    const el = document.getElementById(p.id);
    if (el) el.focus();
    if (el || Date.now() - p.at > 1000) pendingFocus.current = null;
  });

  const errors = useMemo<Errors>(() => {
    if (!showErrors) return NO_ERRORS;
    const map = new Map<string, string>();
    for (const p of checkOnboarding(value)) if (!map.has(p.fieldId)) map.set(p.fieldId, p.message);
    return map;
  }, [showErrors, value]);
  const stepsWithProblems = useMemo(() => {
    const set = new Set<string>();
    for (const id of errors.keys()) {
      const s = stepOfField(value, id);
      if (s) set.add(s);
    }
    return set;
  }, [errors, value]);

  const cats = value.categories;
  const setCats = (categories: Category[]) => onChange({ categories });
  const setCat = (ci: number, patch: Partial<Category>) => setCats(cats.map((c, i) => (i === ci ? { ...c, ...patch } : c)));
  const setSteps = (ci: number, steps: Step[]) => setCat(ci, { steps });

  let selected: { ci: number; si: number; step: Step } | null = null;
  cats.forEach((c, ci) =>
    c.steps.forEach((s, si) => {
      if (s.id === stepId) selected = { ci, si, step: s };
    }),
  );

  const addCategory = () => {
    const cat: Category = { id: newId(), title: "", steps: [] };
    setCats([...cats, cat]);
    focusLater(fieldId(cat.id, "title"));
  };
  const addStep = (ci: number) => {
    const step: Step = { id: newId(), title: "", body: "", questions: [] };
    setSteps(ci, [...cats[ci]!.steps, step]);
    navigate(`${basePath}/${step.id}`);
    focusLater(fieldId(step.id, "title"));
  };
  const removeStep = (ci: number, step: Step) => {
    setSteps(ci, cats[ci]!.steps.filter((s) => s.id !== step.id));
    if (step.id === stepId) navigate(basePath, { replace: true });
    focusLater(fieldId(cats[ci]!.id, "add"));
  };
  const removeCategory = (cat: Category) => {
    setCats(cats.filter((c) => c.id !== cat.id));
    if (cat.steps.some((s) => s.id === stepId)) navigate(basePath, { replace: true });
    focusLater(ADD_CATEGORY_ID);
  };

  const sel = selected as { ci: number; si: number; step: Step } | null;

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      {/* An unknown or just removed step: back to the overview (the list stays mounted, so focus is kept). */}
      {stepId && !sel ? <Navigate to={basePath} replace /> : null}
      <nav aria-label="Categories and steps" className={cn("flex flex-col gap-4 lg:sticky lg:top-20", sel && "max-lg:hidden")}>
        {cats.length === 0 ? <p className="text-sm text-muted-foreground">No categories yet. Start with one, then add steps to it.</p> : null}
        {cats.map((cat, ci) => {
          const catName = `category ${ci + 1}`;
          return (
            <section key={cat.id} aria-labelledby={fieldId(cat.id, "heading")} className="rounded-2xl border border-border bg-card p-3 sm:p-4">
              <CardHeader
                actions={
                  <>
                    <MoveButtons
                      itemId={cat.id}
                      index={ci}
                      count={cats.length}
                      name={catName}
                      onMove={(to) => {
                        setCats(move(cats, ci, to));
                        focusAfterMove(focusLater, cat.id, ci, to, cats.length);
                      }}
                    />
                    <RemoveButton name={catName} onClick={() => removeCategory(cat)} />
                  </>
                }
              >
                <h2 id={fieldId(cat.id, "heading")} className="text-xs font-semibold uppercase tracking-wide text-brand">
                  Category {ci + 1}
                  {cat.title.trim() ? <span className="sr-only">: {cat.title}</span> : null}
                </h2>
              </CardHeader>
              <TextField
                id={fieldId(cat.id, "title")}
                name={`Category ${ci + 1} title`}
                placeholder="Category title"
                value={cat.title}
                onChange={(title) => setCat(ci, { title })}
                errors={errors}
                className="mt-1"
              />
              {cat.steps.length > 0 ? (
                <ol className="mt-3 flex flex-col gap-1">
                  {cat.steps.map((step, si) => {
                    const active = step.id === stepId;
                    const problem = stepsWithProblems.has(step.id);
                    return (
                      <li key={step.id} className={cn("flex items-center gap-1 rounded-xl pr-1", active ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
                        <Link
                          to={`${basePath}/${step.id}`}
                          aria-current={active ? "page" : undefined}
                          onClick={() =>
                            active ? document.getElementById(stepHeadingId(step.id))?.focus() : focusLater(stepHeadingId(step.id))
                          }
                          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-3 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
                        >
                          <span className={cn("shrink-0 tabular-nums", active ? "text-primary-foreground/80" : "text-muted-foreground")}>{`${ci + 1}.${si + 1}`}</span>{" "}
                          <span className={cn("min-w-0 break-words", active && "font-semibold", !step.title.trim() && "italic")}>
                            {step.title.trim() || "Untitled step"}
                          </span>
                          {problem ? (
                            <span className={cn("ml-auto shrink-0 text-xs font-semibold", active ? "text-primary-foreground" : "text-destructive")}>
                              <span aria-hidden>!</span>
                              <span className="sr-only">, needs fixing</span>
                            </span>
                          ) : null}
                        </Link>
                        <div className={cn("flex shrink-0 items-center", active && "[&_button]:text-primary-foreground [&_button:hover]:bg-white/10")}>
                          <MoveButtons
                            itemId={step.id}
                            index={si}
                            count={cat.steps.length}
                            name={stepName(ci, si)}
                            onMove={(to) => {
                              setSteps(ci, move(cat.steps, si, to));
                              focusAfterMove(focusLater, step.id, si, to, cat.steps.length);
                            }}
                          />
                          <RemoveRowButton name={stepName(ci, si)} onClick={() => removeStep(ci, step)} />
                        </div>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">No steps yet.</p>
              )}
              <Button
                id={fieldId(cat.id, "add")}
                type="button"
                variant="outline"
                size="sm"
                className="mt-3"
                aria-label={`Add step to ${catName}`}
                disabled={cat.steps.length >= LIMITS.stepsPerCategory}
                onClick={() => addStep(ci)}
              >
                Add step
              </Button>
              {errors.get(fieldId(cat.id, "add")) ? (
                <p className="mt-1 px-1 text-xs font-medium text-destructive">{errors.get(fieldId(cat.id, "add"))}</p>
              ) : null}
            </section>
          );
        })}
        <Button id={ADD_CATEGORY_ID} type="button" variant="outline" className="self-start" disabled={cats.length >= LIMITS.categories} onClick={addCategory}>
          Add category
        </Button>
      </nav>

      {sel ? (
        <StepEditor
          key={sel.step.id}
          ci={sel.ci}
          si={sel.si}
          step={sel.step}
          category={cats[sel.ci]!}
          errors={errors}
          focusLater={focusLater}
          basePath={basePath}
          onChange={(patch) => setSteps(sel.ci, cats[sel.ci]!.steps.map((s, i) => (i === sel.si ? { ...s, ...patch } : s)))}
        />
      ) : (
        <div className="hidden rounded-2xl border border-dashed border-border p-8 text-center lg:block">
          <p className="font-medium">Pick a step to edit it.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {cats.length} {cats.length === 1 ? "category" : "categories"}, {cats.reduce((n, c) => n + c.steps.length, 0)} steps. Changes reach every student at once.
          </p>
        </div>
      )}
    </div>
  );
}

/** The right pane: one step's title, text and questions. */
function StepEditor({
  ci,
  si,
  step,
  category,
  errors,
  focusLater,
  basePath,
  onChange,
}: {
  ci: number;
  si: number;
  step: Step;
  category: Category;
  errors: Errors;
  focusLater: (domId: string) => void;
  basePath: string;
  onChange: (patch: Partial<Step>) => void;
}) {
  const sName = stepName(ci, si);
  const SName = `Step ${ci + 1}.${si + 1}`;
  const setQuestions = (questions: Question[]) => onChange({ questions });
  const addQuestion = (type: QuestionType) => {
    const q = newQuestion(type);
    setQuestions([...step.questions, q]);
    focusLater(fieldId(q.id, "prompt"));
  };

  return (
    <section aria-labelledby={stepHeadingId(step.id)} className="flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
      <Link
        to={basePath}
        className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm text-muted-foreground underline-offset-4 hover:underline lg:hidden"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All steps
      </Link>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-brand">{category.title.trim() || `Category ${ci + 1}`}</p>
        <h2 id={stepHeadingId(step.id)} tabIndex={-1} className="mt-0.5 text-lg font-semibold outline-none focus-visible:underline">
          {SName}
          {step.title.trim() ? <span className="font-normal text-muted-foreground"> · {step.title}</span> : null}
        </h2>
      </div>
      <TextField id={fieldId(step.id, "title")} label="Title" name={`${SName} title`} value={step.title} onChange={(title) => onChange({ title })} errors={errors} />
      <LongTextField id={fieldId(step.id, "body")} label="Text" name={`${SName} text`} rows={6} value={step.body} onChange={(body) => onChange({ body })} errors={errors} />

      {step.questions.length > 0 ? (
        <div className="flex flex-col gap-3">
          {step.questions.map((q, qi) => (
            <QuestionEditor
              key={q.id}
              question={q}
              name={questionName(ci, si, qi)}
              index={qi}
              count={step.questions.length}
              errors={errors}
              focusLater={focusLater}
              onChange={(next) => setQuestions(step.questions.map((x) => (x.id === q.id ? next : x)))}
              onRemove={() => {
                setQuestions(step.questions.filter((x) => x.id !== q.id));
                focusLater(fieldId(step.id, "add"));
              }}
              onMove={(to) => {
                setQuestions(move(step.questions, qi, to));
                focusAfterMove(focusLater, q.id, qi, to, step.questions.length);
              }}
            />
          ))}
        </div>
      ) : null}

      <div role="group" aria-label={`Add question to ${sName}`} className="flex flex-wrap items-center gap-2">
        <span aria-hidden className="text-sm text-muted-foreground">
          Add question:
        </span>
        {QUESTION_TYPES.map((t, i) => (
          <Button
            key={t.type}
            id={i === 0 ? fieldId(step.id, "add") : undefined}
            type="button"
            variant="outline"
            size="sm"
            aria-label={`Add ${t.label.toLowerCase()} question to ${sName}`}
            disabled={step.questions.length >= LIMITS.questionsPerStep}
            onClick={() => addQuestion(t.type)}
          >
            {t.label}
          </Button>
        ))}
      </div>
      {errors.get(fieldId(step.id, "add")) ? (
        <p className="px-1 text-xs font-medium text-destructive">{errors.get(fieldId(step.id, "add"))}</p>
      ) : null}
    </section>
  );
}
