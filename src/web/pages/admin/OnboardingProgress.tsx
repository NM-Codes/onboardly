import type { AdminAnswerRow, AdminOnboardingDto, OnboardingContent, Question } from "@shared/types";
import { MAX_TRIES } from "@shared/steps";
import { Check, Circle, CircleDot } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/motion/button/base";
import { cn } from "@/lib/utils";
import { ApiError, completeStepForStudent, getOnboardingProgress, getTemplate } from "../../api";

const errorMessage = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
const headingId = (stepId: string) => `progress-step-${stepId}`;
const triggerId = (stepId: string) => `progress-continue-${stepId}`;

type Data = { onboarding: OnboardingContent; progress: AdminOnboardingDto };
type StepStatus = "completed" | "byHandler" | "inProgress" | "notStarted";

/**
 * The handler's view of one student's guided onboarding: status per step, the result of every question,
 * free-text answers and notes (always as text, never HTML), and "Let them continue" for a step that is not done.
 * Steps come from the live template, so steps the student has not reached are listed too.
 */
export function OnboardingProgress({ placementId }: { placementId: number }) {
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const focusStep = useRef<string | null>(null);
  const [confirmStep, setConfirmStep] = useState<{ id: string; title: string } | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const returnFocusTo = useRef<string | null>(null);

  const load = () => {
    setLoadError(null);
    setData(null);
    Promise.all([getTemplate(), getOnboardingProgress(placementId)]).then(
      ([t, progress]) => setData({ onboarding: t.onboarding, progress }),
      (e) => setLoadError(errorMessage(e)),
    );
  };
  useEffect(load, [placementId]);

  // The button disappears once the step is done: move focus to the step's heading instead of losing it.
  useEffect(() => {
    if (!focusStep.current || !data) return;
    document.getElementById(headingId(focusStep.current))?.focus();
    focusStep.current = null;
  }, [data]);

  // Focus the safe choice when the confirmation opens; on cancel, give focus back to the button that opened it.
  useEffect(() => {
    if (confirmStep) {
      cancelRef.current?.focus();
    } else if (returnFocusTo.current) {
      document.getElementById(triggerId(returnFocusTo.current))?.focus();
      returnFocusTo.current = null;
    }
  }, [confirmStep]);

  if (loadError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
          {loadError}
        </p>
        <Button type="button" variant="outline" onClick={load}>
          Try again
        </Button>
      </div>
    );
  }
  if (!data) {
    return (
      <p role="status" className="text-muted-foreground">
        Loading progress…
      </p>
    );
  }

  const { onboarding, progress } = data;
  const steps = onboarding.categories.flatMap((c) => c.steps);
  const completed = new Set(progress.completedStepIds);
  const byHandler = new Set(progress.byHandlerStepIds);
  const answers = new Map(progress.answers.map((a) => [a.questionId, a]));
  const doneCount = steps.filter((s) => completed.has(s.id)).length;
  const notStarted = progress.answers.length === 0 && doneCount === 0 && progress.notes.trim() === "";

  const statusOf = (step: { id: string; questions: Question[] }): StepStatus =>
    completed.has(step.id)
      ? byHandler.has(step.id)
        ? "byHandler"
        : "completed"
      : step.questions.some((q) => answers.has(q.id))
        ? "inProgress"
        : "notStarted";

  async function letContinue(stepId: string, title: string) {
    if (busyStep) return;
    setConfirmStep(null);
    setBusyStep(stepId);
    setActionError(null);
    try {
      await completeStepForStudent(placementId, stepId);
      const fresh = await getOnboardingProgress(placementId);
      focusStep.current = stepId;
      setData((d) => d && { ...d, progress: fresh });
      setAnnounce(`“${title}” is marked as done. The student can continue.`);
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusyStep(null);
    }
  }

  if (steps.length === 0) {
    return (
      <p className="text-muted-foreground">
        There are no onboarding steps yet.{" "}
        <Link to="/admin/template" className="underline underline-offset-4">
          Add them in the template
        </Link>
        .
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <p role="status" className="sr-only">
        {announce}
      </p>

      <div>
        <p className="font-medium">
          {doneCount} of {steps.length} steps done
        </p>
        <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-border">
          <div className="h-full rounded-full bg-brand" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
        </div>
        {notStarted ? <p className="mt-2 text-muted-foreground">The student has not started yet.</p> : null}
      </div>

      {actionError ? (
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
          {actionError}
        </p>
      ) : null}

      <div className="rounded-xl border border-border bg-background p-4">
        <h3 className="text-sm font-semibold">Student's notes</h3>
        {progress.notes.trim() ? (
          <p className="mt-1 whitespace-pre-wrap break-words leading-7">{progress.notes}</p>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">No notes yet.</p>
        )}
      </div>

      {onboarding.categories.map((cat) =>
        cat.steps.length === 0 ? null : (
          <div key={cat.id}>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-brand">{cat.title}</h3>
            <ol className="mt-2 flex flex-col gap-3">
              {cat.steps.map((step) => {
                const status = statusOf(step);
                const done = status === "completed" || status === "byHandler";
                return (
                  <li key={step.id} className="rounded-xl border border-border bg-background p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <h4 id={headingId(step.id)} tabIndex={-1} className="font-semibold outline-none focus-visible:underline">
                          {step.title}
                        </h4>
                        <StepBadge status={status} />
                      </div>
                      {!done && confirmStep?.id !== step.id ? (
                        <Button
                          id={triggerId(step.id)}
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`Let them continue: ${step.title}`}
                          title="Mark this step as done so the student can go on"
                          disabled={busyStep !== null}
                          onClick={() => setConfirmStep({ id: step.id, title: step.title })}
                        >
                          {busyStep === step.id ? "Saving…" : "Let them continue"}
                        </Button>
                      ) : null}
                    </div>
                    {confirmStep?.id === step.id ? (
                      <div
                        role="alertdialog"
                        aria-labelledby={`${triggerId(step.id)}-title`}
                        aria-describedby={`${triggerId(step.id)}-desc`}
                        className="mt-3 flex flex-col gap-3 rounded-xl border-2 border-foreground p-4"
                      >
                        <h5 id={`${triggerId(step.id)}-title`} className="font-semibold">
                          Let the student continue past “{step.title}”?
                        </h5>
                        <p id={`${triggerId(step.id)}-desc`} className="text-sm">
                          The step is marked as done without the student finishing it. This cannot be undone.
                        </p>
                        <div className="flex flex-wrap gap-3">
                          <Button
                            ref={cancelRef}
                            type="button"
                            variant="outline"
                            onClick={() => {
                              returnFocusTo.current = step.id;
                              setConfirmStep(null);
                            }}
                          >
                            Cancel
                          </Button>
                          <Button type="button" onClick={() => letContinue(step.id, step.title)}>
                            Yes, let them continue
                          </Button>
                        </div>
                      </div>
                    ) : null}
                    {step.questions.length > 0 ? (
                      <ul className="mt-3 flex flex-col divide-y divide-border">
                        {step.questions.map((q) => (
                          <QuestionRow key={q.id} prompt={q.prompt} answer={answers.get(q.id)} />
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </div>
        ),
      )}
    </div>
  );
}

const BADGES: Record<StepStatus, { text: string; icon: ReactNode; className: string }> = {
  completed: { text: "Completed", icon: <Check aria-hidden className="size-3.5" />, className: "bg-brand text-primary-foreground" },
  byHandler: { text: "Completed by you", icon: <Check aria-hidden className="size-3.5" />, className: "bg-brand text-primary-foreground" },
  inProgress: { text: "In progress", icon: <CircleDot aria-hidden className="size-3.5" />, className: "bg-warning/25 text-foreground" },
  notStarted: { text: "Not started", icon: <Circle aria-hidden className="size-3.5" />, className: "border border-border bg-card text-muted-foreground" },
};

/** Status as text with an icon; colour is only a hint. */
function StepBadge({ status }: { status: StepStatus }) {
  const b = BADGES[status];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium", b.className)}>
      {b.icon}
      {b.text}
    </span>
  );
}

function Chip({ children, tone }: { children: ReactNode; tone: "good" | "warn" | "plain" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        tone === "good" && "bg-brand/15 text-foreground",
        tone === "warn" && "bg-warning/25 text-foreground",
        tone === "plain" && "border border-border text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

const tries = (n: number) => `${n} ${n === 1 ? "try" : "tries"}`;

/** Result of one question, in words. */
function result(a: AdminAnswerRow | undefined): ReactNode {
  if (!a) return <Chip tone="plain">Not answered</Chip>;
  if (a.type === "text") return <Chip tone="good">Answered</Chip>;
  if (a.correct && a.firstTryCorrect) {
    return (
      <Chip tone="good">
        <Check aria-hidden className="size-3.5" />
        Correct on first try
      </Chip>
    );
  }
  if (a.correct) {
    return (
      <>
        <Chip tone="good">
          <Check aria-hidden className="size-3.5" />
          Correct
        </Chip>
        <Chip tone="plain">Needed {tries(a.attempts)}</Chip>
      </>
    );
  }
  if (a.triesUsedUp) return <Chip tone="warn">Used all {MAX_TRIES} tries</Chip>;
  return (
    <>
      <Chip tone="warn">Not correct yet</Chip>
      <Chip tone="plain">{tries(a.attempts)}</Chip>
    </>
  );
}

function QuestionRow({ prompt, answer }: { prompt: string; answer: AdminAnswerRow | undefined }) {
  const text = answer?.answer && "text" in answer.answer ? answer.answer.text : null;
  return (
    <li className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 break-words text-sm">{prompt}</p>
        <div className="flex flex-wrap items-center gap-1.5">{result(answer)}</div>
      </div>
      {text !== null ? (
        <p className="whitespace-pre-wrap break-words rounded-lg border border-border bg-card px-3 py-2 text-sm leading-6">{text}</p>
      ) : null}
    </li>
  );
}
