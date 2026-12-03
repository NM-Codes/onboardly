import { stepIsReady } from "@shared/steps";
import type { Answer, AnswerResult, PublicQuestion, PublicStep, QuestionProgress, StudentProgress } from "@shared/types";
import { ArrowRight } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/motion/button/base";
import { completeStep } from "../../api";
import { ChoiceQuestionView } from "./ChoiceQuestionView";
import { MatchQuestionView } from "./MatchQuestionView";
import { OrderQuestionView } from "./OrderQuestionView";
import type { QuestionProps } from "./QuestionShell";
import { Paragraphs } from "./parts";
import { handleSessionError, useStudentSession } from "./session";
import { TextQuestionView } from "./TextQuestionView";

export interface StepViewProps {
  step: PublicStep;
  progress: StudentProgress;
  token: string;
  onAnswered: (questionId: string, answer: Answer, result: AnswerResult) => void;
  /** Called after the server marked the step complete; the parent moves on. */
  onCompleted: () => void;
  /** The step after this one (null for the last step). The parent navigates; kept so callers state it. */
  nextStepId: string | null;
  /** Shown above the title, like a breadcrumb. */
  categoryTitle?: string;
}

function QuestionView(props: QuestionProps) {
  const q = props.question;
  switch (q.type) {
    case "choice":
      return <ChoiceQuestionView {...props} question={q} />;
    case "text":
      return <TextQuestionView {...props} question={q} />;
    case "match":
      return <MatchQuestionView {...props} question={q} />;
    case "order":
      return <OrderQuestionView {...props} question={q} />;
  }
}

const progressFor = (p: StudentProgress, q: PublicQuestion): QuestionProgress | undefined =>
  Object.hasOwn(p.questions, q.id) ? p.questions[q.id] : undefined;

/** One onboarding step: short text, its questions, then Continue (enabled once every question is done). */
export function StepView({ step, progress, token, onAnswered, onCompleted, categoryTitle }: StepViewProps) {
  const ready = stepIsReady(step.questions, progress.questions);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hintId = useId();
  const session = useStudentSession();

  async function next() {
    setBusy(true);
    setError(null);
    try {
      await completeStep(token, step.id);
      onCompleted();
    } catch (e) {
      setBusy(false);
      // 409 (not ready / locked) or a removed step: the shell refetches and says the step was updated.
      if (!handleSessionError(e, session)) setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    }
  }

  return (
    <article className="flex flex-col gap-5">
      <div>
        {categoryTitle ? <p className="text-sm font-semibold text-brand">{categoryTitle}</p> : null}
        <h1 className="mt-1 text-3xl font-semibold break-words sm:text-4xl">{step.title}</h1>
      </div>
      {step.body ? <Paragraphs text={step.body} className="max-w-[65ch] text-lg leading-8" /> : null}

      {step.questions.map((q) => (
        <QuestionView
          key={q.id}
          question={q}
          progress={progressFor(progress, q)}
          token={token}
          disabled={false}
          onResult={(r, a) => onAnswered(q.id, a, r)}
        />
      ))}

      {error ? (
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
          Could not continue. {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-5">
        {!ready ? (
          <p id={hintId} className="text-sm text-muted-foreground">
            Answer every question to continue.
          </p>
        ) : null}
        <Button
          type="button"
          size="lg"
          disabled={!ready || busy}
          aria-describedby={!ready ? hintId : undefined}
          onClick={() => void next()}
          className="bg-brand text-white hover:bg-brand/90"
        >
          Continue
          <ArrowRight aria-hidden className="size-4.5" />
        </Button>
      </div>
    </article>
  );
}
