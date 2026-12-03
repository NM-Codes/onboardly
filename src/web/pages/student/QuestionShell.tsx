import { MAX_TRIES } from "@shared/steps";
import type { Answer, AnswerResult, PublicQuestion, QuestionProgress } from "@shared/types";
import { CheckCircle2, RotateCcw, XCircle } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/motion/button/base";
import { cn } from "@/lib/utils";
import { postAnswer } from "../../api";
import { handleSessionError, useStudentSession } from "./session";

/** Props every question component takes. */
export interface QuestionProps<Q extends PublicQuestion = PublicQuestion> {
  question: Q;
  progress: QuestionProgress | undefined;
  token: string;
  onResult: (result: AnswerResult, answer: Answer) => void;
  disabled: boolean;
}

/**
 * answering: the student can change and send the answer.
 * wrong: the last try was wrong and tries are left; Retry goes back to answering.
 * correct / exhausted: done. Exhausted = MAX_TRIES wrong tries; the solution is shown and the student may continue.
 */
export type Phase = "answering" | "wrong" | "correct" | "exhausted";

function initialPhase(progress: QuestionProgress | undefined, gradable: boolean): Phase {
  if (!progress || !gradable) return "answering";
  if (progress.correct) return "correct";
  if (progress.attempts >= MAX_TRIES) return "exhausted";
  return "answering";
}

/** State and actions shared by all question types: sending, the result, Retry and focus handling. */
export function useAnswer(
  { question, progress, token, onResult, disabled }: QuestionProps,
  gradable: boolean,
  /** Called on Retry with the result being retried, so a question can clear what was wrong. */
  onRetry?: (last: AnswerResult | null) => void,
) {
  const session = useStudentSession();
  const [phase, setPhase] = useState<Phase>(() => initialPhase(progress, gradable));
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const fieldsRef = useRef<HTMLFieldSetElement>(null);
  const [focus, setFocus] = useState<{ to: "status" | "fields"; n: number } | null>(null);

  // Runs after the DOM shows the new state, so the focused element already holds the new content.
  useEffect(() => {
    if (!focus) return;
    if (focus.to === "status") statusRef.current?.focus();
    else fieldsRef.current?.querySelector<HTMLElement>("input:not([disabled]), select:not([disabled]), textarea, button:not([disabled])")?.focus();
  }, [focus]);

  const attempts = result?.attempts ?? progress?.attempts ?? 0;
  const solution = result?.solution ?? progress?.solution ?? null;
  // After a reload the explanation of an exhausted question comes with its progress.
  const explanation = result ? result.explanation : (progress?.explanation ?? "");

  /** Sends the answer; resolves to true when the server accepted it. */
  async function submit(answer: Answer): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const r = await postAnswer(token, question.id, answer);
      setResult(r);
      if (gradable) setPhase(r.correct ? "correct" : r.solution || r.attemptsLeft <= 0 ? "exhausted" : "wrong");
      onResult(r, answer);
      setFocus((f) => ({ to: "status", n: (f?.n ?? 0) + 1 }));
      return true;
    } catch (e) {
      // 409 / 404: the shell refetches (or shows "link not working") and says so; nothing to show here.
      if (!handleSessionError(e, session)) setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function retry() {
    const last = result;
    setPhase("answering");
    setResult(null);
    onRetry?.(last);
    setFocus((f) => ({ to: "fields", n: (f?.n ?? 0) + 1 }));
  }

  return {
    phase,
    result,
    busy,
    error,
    attempts,
    solution,
    explanation,
    submit,
    retry,
    statusRef,
    fieldsRef,
    /** Controls are read-only once the question is done, while waiting for a Retry, or while sending. */
    locked: disabled || busy || phase !== "answering",
  };
}

export type AnswerState = ReturnType<typeof useAnswer>;

/** The result line for a graded question; `solution` is the question's own rendering of the correct answer. */
function GradedStatus({ s, solution }: { s: AnswerState; solution?: ReactNode }) {
  if (s.phase === "correct") {
    return (
      <div className="flex flex-col gap-1.5 rounded-xl bg-brand/10 px-4 py-3">
        <p className="flex items-center gap-2 font-semibold">
          <CheckCircle2 aria-hidden className="size-5 text-brand" />
          Correct
        </p>
        {s.explanation ? <p className="whitespace-pre-wrap break-words">{s.explanation}</p> : null}
      </div>
    );
  }
  if (s.phase === "wrong" || s.phase === "exhausted") {
    return (
      <div className="flex flex-col gap-1.5 rounded-xl bg-warning/15 px-4 py-3">
        <p className="flex flex-wrap items-center gap-x-2 font-semibold">
          <XCircle aria-hidden className="size-5" />
          Not quite
          {s.phase === "wrong" ? (
            <span className="font-normal text-muted-foreground">{`· Try ${s.attempts + 1} of ${MAX_TRIES}`}</span>
          ) : null}
        </p>
        {s.phase === "exhausted" ? (
          <>
            {solution}
            {s.explanation ? <p className="whitespace-pre-wrap break-words">{s.explanation}</p> : null}
            <p className="text-sm font-medium">You can continue.</p>
          </>
        ) : null}
      </div>
    );
  }
  return null;
}

/**
 * A question card: the prompt as the fieldset legend, the question's controls, the action buttons and the
 * result in a status region (focus moves there after an answer, so it is read out and easy to find).
 */
export function QuestionShell({
  prompt,
  s,
  canSubmit,
  onSubmit,
  gradable,
  submitLabel = "Check",
  status,
  solution,
  children,
  extra,
  legendId,
}: {
  prompt: string;
  /** Id for the legend, so a single control (e.g. a textarea) can use the prompt as its name. */
  legendId?: string;
  s: AnswerState;
  canSubmit: boolean;
  onSubmit: () => void;
  gradable: boolean;
  submitLabel?: string;
  /** Status text for ungraded questions (e.g. "Answer saved"). */
  status?: ReactNode;
  solution?: ReactNode;
  children: ReactNode;
  /** Rendered inside the card after the controls (e.g. a live region for moves). */
  extra?: ReactNode;
}) {
  const handle = (e: FormEvent) => {
    e.preventDefault();
    if (canSubmit && !s.locked) onSubmit();
  };
  const statusContent = gradable ? <GradedStatus s={s} solution={solution} /> : status;
  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
      <form onSubmit={handle} noValidate>
        <fieldset ref={s.fieldsRef} className="min-w-0">
          <legend id={legendId} className="mb-4 text-lg font-semibold break-words">{prompt}</legend>
          {children}
        </fieldset>
        {extra}
        <div ref={s.statusRef} role="status" tabIndex={-1} className={cn("rounded-xl outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring", statusContent && "mt-4")}>
          {statusContent}
        </div>
        {s.error ? (
          <p role="alert" className="mt-4 rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
            Your answer was not sent. {s.error}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-3 empty:hidden">
          {s.phase === "answering" ? (
            <>
              <Button type="submit" className="h-11" disabled={!canSubmit || s.locked}>
                {s.busy ? "Sending…" : submitLabel}
              </Button>
              {gradable ? <span className="text-sm text-muted-foreground">{`Try ${s.attempts + 1} of ${MAX_TRIES}`}</span> : null}
            </>
          ) : null}
          {s.phase === "wrong" ? (
            <Button type="button" variant="outline" className="h-11" onClick={s.retry}>
              <RotateCcw aria-hidden className="size-4" />
              Retry
            </Button>
          ) : null}
        </div>
      </form>
    </section>
  );
}

/** A small text mark next to a match row / order item after a wrong try. Never colour only. */
export function Mark({ ok }: { ok: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold",
        ok ? "bg-brand/15 text-foreground" : "bg-destructive/10 text-destructive",
      )}
    >
      {ok ? <CheckCircle2 aria-hidden className="size-3.5" /> : <XCircle aria-hidden className="size-3.5" />}
      {ok ? "Correct" : "Incorrect"}
    </span>
  );
}
