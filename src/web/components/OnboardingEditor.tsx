import type { Category, OnboardingContent, Question, QuestionType, Step } from "@shared/types";
import { useEffect, useMemo, useRef } from "react";
import { Button } from "@/components/motion/button/base";
import { newId } from "../lib/ids";
import { LIMITS, checkOnboarding, fieldId, questionName, stepName } from "../lib/onboardingCheck";
import {
  CardHeader, type Errors, LongTextField, MoveButtons, RemoveButton, TextField, focusAfterMove, move,
} from "./editorParts";
import { QUESTION_TYPES, QuestionEditor, newQuestion } from "./QuestionEditor";

const ADD_CATEGORY_ID = fieldId("categories", "add");
const NO_ERRORS: Errors = new Map();

/**
 * Editor for the guided onboarding: categories → steps → questions. Reordering uses Move up / Move down buttons
 * (no drag and drop). Focus follows the item after add, move and remove. With `showErrors`, every field the
 * client check finds a problem in shows its message (the server's validation stays the authority).
 */
export function OnboardingEditor({
  value,
  onChange,
  showErrors = false,
}: {
  value: OnboardingContent;
  onChange: (next: OnboardingContent) => void;
  showErrors?: boolean;
}) {
  const pendingFocus = useRef<string | null>(null);
  const focusLater = (domId: string) => {
    pendingFocus.current = domId;
  };
  // Runs after every render: the element to focus exists only once the change has rendered.
  useEffect(() => {
    if (!pendingFocus.current) return;
    document.getElementById(pendingFocus.current)?.focus();
    pendingFocus.current = null;
  });

  const errors = useMemo<Errors>(() => {
    if (!showErrors) return NO_ERRORS;
    const map = new Map<string, string>();
    for (const p of checkOnboarding(value)) if (!map.has(p.fieldId)) map.set(p.fieldId, p.message);
    return map;
  }, [showErrors, value]);

  const cats = value.categories;
  const setCats = (categories: Category[]) => onChange({ categories });
  const setCat = (ci: number, patch: Partial<Category>) => setCats(cats.map((c, i) => (i === ci ? { ...c, ...patch } : c)));
  const setSteps = (ci: number, steps: Step[]) => setCat(ci, { steps });
  const setStep = (ci: number, si: number, patch: Partial<Step>) =>
    setSteps(ci, cats[ci]!.steps.map((s, i) => (i === si ? { ...s, ...patch } : s)));
  const setQuestions = (ci: number, si: number, questions: Question[]) => setStep(ci, si, { questions });

  const addCategory = () => {
    const cat: Category = { id: newId(), title: "", steps: [] };
    setCats([...cats, cat]);
    focusLater(fieldId(cat.id, "title"));
  };
  const addStep = (ci: number) => {
    const step: Step = { id: newId(), title: "", body: "", questions: [] };
    setSteps(ci, [...cats[ci]!.steps, step]);
    focusLater(fieldId(step.id, "title"));
  };
  const addQuestion = (ci: number, si: number, type: QuestionType) => {
    const q = newQuestion(type);
    setQuestions(ci, si, [...cats[ci]!.steps[si]!.questions, q]);
    focusLater(fieldId(q.id, "prompt"));
  };

  return (
    <div className="flex flex-col gap-5">
      {cats.length === 0 ? <p className="text-sm text-muted-foreground">No categories yet. Start with one, then add steps to it.</p> : null}

      {cats.map((cat, ci) => {
        const catName = `category ${ci + 1}`;
        return (
          <section key={cat.id} aria-labelledby={fieldId(cat.id, "heading")} className="rounded-2xl border border-border bg-background p-4 sm:p-5">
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
                  <RemoveButton
                    name={catName}
                    onClick={() => {
                      setCats(cats.filter((c) => c.id !== cat.id));
                      focusLater(ADD_CATEGORY_ID);
                    }}
                  />
                </>
              }
            >
              <h3 id={fieldId(cat.id, "heading")} className="text-sm font-semibold uppercase tracking-wide text-brand">
                Category {ci + 1}
                {cat.title.trim() ? <span className="sr-only">: {cat.title}</span> : null}
              </h3>
            </CardHeader>
            <TextField
              id={fieldId(cat.id, "title")}
              label="Category title"
              name={`Category ${ci + 1} title`}
              value={cat.title}
              onChange={(title) => setCat(ci, { title })}
              errors={errors}
              className="mt-2"
            />

            <ol className="mt-4 flex flex-col gap-4">
              {cat.steps.map((step, si) => {
                const sName = stepName(ci, si);
                const SName = `Step ${ci + 1}.${si + 1}`;
                return (
                  <li key={step.id} className="rounded-xl border border-border bg-card p-4 shadow-sm">
                    <section aria-labelledby={fieldId(step.id, "heading")} className="flex flex-col gap-4">
                      <CardHeader
                        actions={
                          <>
                            <MoveButtons
                              itemId={step.id}
                              index={si}
                              count={cat.steps.length}
                              name={sName}
                              onMove={(to) => {
                                setSteps(ci, move(cat.steps, si, to));
                                focusAfterMove(focusLater, step.id, si, to, cat.steps.length);
                              }}
                            />
                            <RemoveButton
                              name={sName}
                              onClick={() => {
                                setSteps(ci, cat.steps.filter((s) => s.id !== step.id));
                                focusLater(fieldId(cat.id, "add"));
                              }}
                            />
                          </>
                        }
                      >
                        <h4 id={fieldId(step.id, "heading")} className="font-semibold">
                          {SName}
                          {step.title.trim() ? <span className="font-normal text-muted-foreground"> · {step.title}</span> : null}
                        </h4>
                      </CardHeader>
                      <TextField
                        id={fieldId(step.id, "title")}
                        label="Title"
                        name={`${SName} title`}
                        value={step.title}
                        onChange={(title) => setStep(ci, si, { title })}
                        errors={errors}
                      />
                      <LongTextField
                        id={fieldId(step.id, "body")}
                        label="Text"
                        name={`${SName} text`}
                        value={step.body}
                        onChange={(body) => setStep(ci, si, { body })}
                        errors={errors}
                      />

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
                              onChange={(next) => setQuestions(ci, si, step.questions.map((x) => (x.id === q.id ? next : x)))}
                              onRemove={() => {
                                setQuestions(ci, si, step.questions.filter((x) => x.id !== q.id));
                                focusLater(fieldId(step.id, "add"));
                              }}
                              onMove={(to) => {
                                setQuestions(ci, si, move(step.questions, qi, to));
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
                            onClick={() => addQuestion(ci, si, t.type)}
                          >
                            {t.label}
                          </Button>
                        ))}
                      </div>
                    </section>
                  </li>
                );
              })}
            </ol>
            {cat.steps.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No steps in this category yet.</p> : null}
            <Button
              id={fieldId(cat.id, "add")}
              type="button"
              variant="outline"
              size="sm"
              className="mt-4"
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
    </div>
  );
}
