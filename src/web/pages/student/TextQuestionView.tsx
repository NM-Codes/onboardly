import type { PublicQuestion } from "@shared/types";
import { CheckCircle2 } from "lucide-react";
import { useId, useState } from "react";
import { type QuestionProps, QuestionShell, useAnswer } from "./QuestionShell";

type Text = Extract<PublicQuestion, { type: "text" }>;

/** Same limit as the server. */
export const MAX_TEXT_ANSWER = 2000;

/** Free text: not graded and no try counter. Done once a non-empty answer is saved; it can be changed later. */
export function TextQuestionView(props: QuestionProps<Text>) {
  const { question, progress } = props;
  const stored = progress?.answer && "text" in progress.answer ? progress.answer.text : "";
  const [saved, setSaved] = useState(stored);
  const [draft, setDraft] = useState(stored);
  const s = useAnswer(props, false);
  const legendId = useId();
  const trimmed = draft.trim();
  const isSaved = saved !== "" && trimmed === saved;

  return (
    <QuestionShell
      prompt={question.prompt}
      s={s}
      gradable={false}
      submitLabel="Save answer"
      legendId={legendId}
      canSubmit={trimmed !== "" && trimmed !== saved}
      onSubmit={() => {
        void s.submit({ text: trimmed }).then((ok) => {
          if (!ok) return;
          setSaved(trimmed);
          setDraft(trimmed);
        });
      }}
      status={
        isSaved ? (
          <p className="flex items-center gap-2 rounded-xl bg-brand/10 px-4 py-3 font-semibold">
            <CheckCircle2 aria-hidden className="size-5 text-brand" />
            Answer saved
          </p>
        ) : null
      }
    >
      <textarea
        aria-labelledby={legendId}
        value={draft}
        maxLength={MAX_TEXT_ANSWER}
        rows={4}
        disabled={s.locked}
        onChange={(e) => setDraft(e.target.value)}
        className="block w-full resize-y rounded-xl border border-border bg-background/60 px-4 py-3 leading-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      />
    </QuestionShell>
  );
}
