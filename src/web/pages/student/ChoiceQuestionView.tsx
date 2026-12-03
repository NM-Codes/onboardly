import type { PublicQuestion } from "@shared/types";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { type QuestionProps, QuestionShell, useAnswer } from "./QuestionShell";

type Choice = Extract<PublicQuestion, { type: "choice" }>;

/** Multiple choice, one right answer: a native radio group, so arrow keys and Enter work as expected. */
export function ChoiceQuestionView(props: QuestionProps<Choice>) {
  const { question, progress } = props;
  const [selected, setSelected] = useState<string | null>(null);
  // Retry clears the choice locally; the server keeps counting tries.
  const s = useAnswer(props, true, () => setSelected(null));
  // A finished question shows what the student chose; an unfinished one starts empty.
  const shown = s.phase !== "answering" && selected === null && progress?.answer && "optionId" in progress.answer
    ? progress.answer.optionId
    : selected;
  const solutionId = s.solution && "optionId" in s.solution ? s.solution.optionId : null;
  const solutionText = question.options.find((o) => o.id === solutionId)?.text;

  return (
    <QuestionShell
      prompt={question.prompt}
      s={s}
      gradable
      canSubmit={selected !== null}
      onSubmit={() => selected && void s.submit({ optionId: selected })}
      solution={solutionText ? <p className="font-medium break-words">{`Correct answer: ${solutionText}`}</p> : null}
    >
      <div className="flex flex-col gap-2">
        {question.options.map((o) => (
          <label
            key={o.id}
            className={cn(
              "flex min-h-12 items-center gap-3 rounded-xl border border-border bg-background/60 px-4 py-3 transition-colors",
              "has-[:checked]:border-brand has-[:checked]:bg-brand/10 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
              s.locked ? "cursor-default" : "cursor-pointer hover:border-brand/60",
            )}
          >
            <input
              type="radio"
              name={`q-${question.id}`}
              value={o.id}
              checked={shown === o.id}
              disabled={s.locked}
              onChange={() => setSelected(o.id)}
              className="size-5 shrink-0 accent-brand"
            />
            <span className="min-w-0 break-words">{o.text}</span>
          </label>
        ))}
      </div>
    </QuestionShell>
  );
}
