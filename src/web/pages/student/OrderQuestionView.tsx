import type { PublicQuestion } from "@shared/types";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Mark, type QuestionProps, QuestionShell, useAnswer } from "./QuestionShell";

type Order = Extract<PublicQuestion, { type: "order" }>;

const moveBtn =
  "grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-card hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40";

/** Uses the stored order when it holds exactly the question's items (the template may have changed since). */
function startOrder(q: Order, stored: string[] | null): string[] {
  const ids = q.items.map((i) => i.id);
  if (stored && stored.length === ids.length && ids.every((id) => stored.includes(id))) return [...stored];
  return ids;
}

/**
 * Order: Move up / Move down buttons per item (no dragging, WCAG 2.5.7). Each move is announced in a
 * status region and focus stays with the moved item. After a wrong try, misplaced items say Incorrect.
 */
export function OrderQuestionView(props: QuestionProps<Order>) {
  const { question, progress } = props;
  const [order, setOrder] = useState(() =>
    startOrder(question, progress?.answer && "order" in progress.answer ? progress.answer.order : null),
  );
  const [announce, setAnnounce] = useState("");
  const [focusTarget, setFocusTarget] = useState<{ id: string; dir: "up" | "down"; n: number } | null>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const s = useAnswer(props, true);
  const text = (id: string) => question.items.find((i) => i.id === id)?.text ?? "";
  const marked = s.result && !s.result.correct ? s.result.wrong : null;
  const solution = s.phase === "exhausted" && s.solution && "order" in s.solution ? s.solution.order : null;

  useEffect(() => {
    if (focusTarget) buttons.current.get(`${focusTarget.id}:${focusTarget.dir}`)?.focus();
  }, [focusTarget]);

  function move(index: number, delta: -1 | 1) {
    const to = index + delta;
    if (to < 0 || to >= order.length) return;
    const next = [...order];
    const [id] = next.splice(index, 1);
    if (id === undefined) return;
    next.splice(to, 0, id);
    setOrder(next);
    setAnnounce(`${text(id)} moved to position ${to + 1} of ${next.length}`);
    // Keep focus on the same item; at the top or bottom its button is disabled, so use the other one.
    const atEdge = delta === -1 ? to === 0 : to === next.length - 1;
    const dir = (delta === -1) !== atEdge ? "up" : "down";
    setFocusTarget((f) => ({ id, dir, n: (f?.n ?? 0) + 1 }));
  }

  const ref = (key: string) => (el: HTMLButtonElement | null) => {
    if (el) buttons.current.set(key, el);
    else buttons.current.delete(key);
  };

  return (
    <QuestionShell
      prompt={question.prompt}
      s={s}
      gradable
      canSubmit
      onSubmit={() => void s.submit({ order: [...order] })}
      solution={
        solution ? (
          <div>
            <p className="font-medium">Correct order:</p>
            <ol aria-label="Correct order" className="mt-1 list-decimal pl-6">
              {solution.map((id) => (
                <li key={id}>{text(id)}</li>
              ))}
            </ol>
          </div>
        ) : null
      }
      extra={
        <div role="status" className="sr-only">
          {announce}
        </div>
      }
    >
      <ol aria-label={question.prompt} className="flex flex-col gap-2">
        {order.map((id, i) => (
          <li key={id} className="flex items-center gap-3 rounded-xl border border-border bg-background/60 p-2 pl-3">
            <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
              {i + 1}
            </span>
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
              <span data-item-text className="min-w-0 break-words">
                {text(id)}
              </span>
              {marked ? <Mark ok={!marked.includes(id)} /> : null}
            </span>
            <button
              ref={ref(`${id}:up`)}
              type="button"
              aria-label={`Move up: ${text(id)}`}
              disabled={s.locked || i === 0}
              onClick={() => move(i, -1)}
              className={moveBtn}
            >
              <ArrowUp aria-hidden className="size-4.5" />
            </button>
            <button
              ref={ref(`${id}:down`)}
              type="button"
              aria-label={`Move down: ${text(id)}`}
              disabled={s.locked || i === order.length - 1}
              onClick={() => move(i, 1)}
              className={moveBtn}
            >
              <ArrowDown aria-hidden className="size-4.5" />
            </button>
          </li>
        ))}
      </ol>
    </QuestionShell>
  );
}
