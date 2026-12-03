import type { PublicQuestion } from "@shared/types";
import { useId, useState } from "react";
import { Mark, type QuestionProps, QuestionShell, useAnswer } from "./QuestionShell";

type Match = Extract<PublicQuestion, { type: "match" }>;
type Pairs = Record<string, string>;

/**
 * Match: one native select per row (no dragging, WCAG 2.5.7). After a wrong try each row says Correct or
 * Incorrect, but never which choice is right; the right choices are shown only once the tries are used up.
 */
export function MatchQuestionView(props: QuestionProps<Match>) {
  const { question, progress } = props;
  const [pairs, setPairs] = useState<Pairs>(() =>
    progress?.answer && "pairs" in progress.answer && (progress.correct || progress.solution) ? { ...progress.answer.pairs } : {},
  );
  // Retry clears only the rows that were wrong, so the student changes those and keeps the rest.
  const s = useAnswer(props, true, (last) => {
    const wrong = last?.wrong ?? [];
    setPairs((p) => Object.fromEntries(Object.entries(p).filter(([row]) => !wrong.includes(row))));
  });
  const baseId = useId();
  const complete = question.rows.every((r) => Object.hasOwn(pairs, r.id) && pairs[r.id] !== "");
  const marked = s.result && !s.result.correct ? s.result.wrong : null;
  const solution = s.phase === "exhausted" && s.solution && "pairs" in s.solution ? s.solution.pairs : null;
  const choiceText = (id: string | undefined) => question.choices.find((c) => c.id === id)?.text;

  return (
    <QuestionShell
      prompt={question.prompt}
      s={s}
      gradable
      canSubmit={complete}
      onSubmit={() => {
        const answer = { pairs: Object.fromEntries(question.rows.map((r) => [r.id, pairs[r.id] ?? ""])) };
        void s.submit(answer);
      }}
      solution={solution ? <p className="font-medium">The correct answers are shown on each row.</p> : null}
    >
      <ul className="flex flex-col gap-3">
        {question.rows.map((r) => {
          const id = `${baseId}-${r.id}`;
          const right = solution && Object.hasOwn(solution, r.id) ? choiceText(solution[r.id]) : undefined;
          return (
            <li key={r.id} className="grid items-center gap-2 rounded-xl border border-border bg-background/60 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,15rem)]">
              <label htmlFor={id} className="font-medium break-words">
                {r.left}
              </label>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <select
                  id={id}
                  value={pairs[r.id] ?? ""}
                  disabled={s.locked}
                  onChange={(e) => setPairs((p) => ({ ...p, [r.id]: e.target.value }))}
                  className="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-card px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-70"
                >
                  <option value="">Choose…</option>
                  {question.choices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.text}
                    </option>
                  ))}
                </select>
                {marked ? <Mark ok={!marked.includes(r.id)} /> : null}
              </div>
              {right ? <p className="text-sm font-medium sm:col-span-2">{`Correct answer: ${right}`}</p> : null}
            </li>
          );
        })}
      </ul>
    </QuestionShell>
  );
}
