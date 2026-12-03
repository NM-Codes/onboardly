import type { ChoiceQuestion, MatchQuestion, OrderQuestion, Question, QuestionType } from "@shared/types";
import { Button } from "@/components/motion/button/base";
import { cn } from "@/lib/utils";
import { newId } from "../lib/ids";
import { LIMITS, fieldId } from "../lib/onboardingCheck";
import {
  CardHeader, type Errors, type FocusLater, MoveButtons, RemoveButton, RemoveRowButton, TextField, focusAfterMove, move,
} from "./editorParts";

export const QUESTION_TYPES: { type: QuestionType; label: string }[] = [
  { type: "choice", label: "Multiple choice" },
  { type: "text", label: "Free text" },
  { type: "match", label: "Matching" },
  { type: "order", label: "Ordering" },
];
const typeLabel = (t: QuestionType) => QUESTION_TYPES.find((x) => x.type === t)?.label ?? t;

/** A new, empty question of the given type with fresh random ids (min rows the server needs). */
export function newQuestion(type: QuestionType): Question {
  const id = newId();
  switch (type) {
    case "text":
      return { id, type, prompt: "" };
    case "choice":
      return { id, type, prompt: "", options: [{ id: newId(), text: "" }, { id: newId(), text: "" }], correctOptionId: "", explanation: "" };
    case "match":
      // rightId is its own random id: never derived from the pair id or the position.
      return { id, type, prompt: "", explanation: "", pairs: [0, 1].map(() => ({ id: newId(), left: "", right: "", rightId: newId() })) };
    case "order":
      return { id, type, prompt: "", explanation: "", items: [0, 1, 2].map(() => ({ id: newId(), text: "" })) };
  }
}

const ROW = "flex items-start gap-2";
const GROUP = "flex flex-col gap-2 rounded-xl border-0 p-0";
const LEGEND = "mb-2 px-1 text-sm font-medium text-foreground";

export function QuestionEditor({
  question,
  onChange,
  onRemove,
  name,
  index,
  count,
  onMove,
  errors,
  focusLater,
}: {
  question: Question;
  onChange: (next: Question) => void;
  onRemove: () => void;
  /** e.g. "question 2 in step 1.1"; used in every accessible name. */
  name: string;
  index: number;
  count: number;
  onMove: (to: number) => void;
  errors: Errors;
  focusLater: FocusLater;
}) {
  const q = question;
  const Name = name.charAt(0).toUpperCase() + name.slice(1);
  const groupError = (field: string) => errors.get(fieldId(q.id, field));

  return (
    <fieldset className="min-w-0 rounded-xl border border-border bg-background p-4">
      <legend className="sr-only">{Name}</legend>
      <CardHeader
        actions={
          <>
            <MoveButtons itemId={q.id} index={index} count={count} name={name} onMove={onMove} />
            <RemoveButton name={name} onClick={onRemove} />
          </>
        }
      >
        <p className="text-sm font-semibold">
          Question {index + 1} <span className="font-normal text-muted-foreground">· {typeLabel(q.type)}</span>
        </p>
      </CardHeader>

      <div className="mt-3 flex flex-col gap-4">
        <TextField id={fieldId(q.id, "prompt")} label="Question" name={Name} value={q.prompt} onChange={(prompt) => onChange({ ...q, prompt })} errors={errors} />

        {q.type === "choice" ? <ChoiceFields q={q} name={name} onChange={onChange} errors={errors} focusLater={focusLater} groupError={groupError} /> : null}
        {q.type === "match" ? <MatchFields q={q} name={name} onChange={onChange} errors={errors} focusLater={focusLater} groupError={groupError} /> : null}
        {q.type === "order" ? <OrderFields q={q} name={name} onChange={onChange} errors={errors} focusLater={focusLater} groupError={groupError} /> : null}

        {q.type !== "text" ? (
          <TextField
            id={fieldId(q.id, "explanation")}
            label="Explanation (optional)"
            name={`Explanation for ${name}`}
            placeholder="Shown after the student answers"
            value={q.explanation}
            onChange={(explanation) => onChange({ ...q, explanation })}
            errors={errors}
          />
        ) : null}
      </div>
    </fieldset>
  );
}

interface FieldsProps<Q> {
  q: Q;
  name: string;
  onChange: (next: Question) => void;
  errors: Errors;
  focusLater: FocusLater;
  groupError: (field: string) => string | undefined;
}

function GroupError({ id, message }: { id: string; message: string | undefined }) {
  return message ? (
    <p id={id} className="px-1 text-xs font-medium text-destructive">
      {message}
    </p>
  ) : null;
}

/** Visible text "Add option" etc.; the accessible name adds which question ("Add option to question 1 in step 1.1"). */
function AddRowButton({ id, text, name, disabled, onClick }: { id: string; text: string; name: string; disabled: boolean; onClick: () => void }) {
  return (
    <Button id={id} type="button" variant="outline" size="sm" className="self-start" aria-label={`${text} to ${name}`} disabled={disabled} onClick={onClick}>
      {text}
    </Button>
  );
}

function ChoiceFields({ q, name, onChange, errors, focusLater, groupError }: FieldsProps<ChoiceQuestion>) {
  const correctId = fieldId(q.id, "correct");
  const correctError = groupError("correct");
  const countError = groupError("options");
  const set = (patch: Partial<ChoiceQuestion>) => onChange({ ...q, ...patch });
  const add = () => {
    const option = { id: newId(), text: "" };
    set({ options: [...q.options, option] });
    focusLater(fieldId(option.id, "text"));
  };
  return (
    <fieldset
      id={correctId}
      tabIndex={-1}
      aria-describedby={[correctError ? `${correctId}-error` : "", countError ? `${fieldId(q.id, "options")}-error` : ""].join(" ").trim() || undefined}
      className={cn(GROUP, "outline-none")}
    >
      <legend className={LEGEND}>
        <span className="sr-only">Options for {name}</span>
        <span aria-hidden>Options · mark the correct one</span>
      </legend>
      {q.options.map((o, i) => {
        const optName = `option ${i + 1} of ${name}`;
        const correct = o.id === q.correctOptionId;
        return (
          <div key={o.id} className={ROW}>
            <label className="flex h-11 shrink-0 cursor-pointer items-center gap-2 px-1">
              <input
                type="radio"
                name={`correct-${q.id}`}
                aria-label={`Option ${i + 1} of ${name} is correct`}
                checked={correct}
                onChange={() => set({ correctOptionId: o.id })}
                className="size-5 cursor-pointer accent-brand"
              />
            </label>
            <TextField
              id={fieldId(o.id, "text")}
              name={`Option ${i + 1} of ${name}`}
              placeholder={`Option ${i + 1}`}
              value={o.text}
              onChange={(text) => set({ options: q.options.map((x) => (x.id === o.id ? { ...x, text } : x)) })}
              errors={errors}
              className="flex-1"
            />
            {correct ? (
              <span className="mt-3 shrink-0 rounded-full bg-brand px-2 py-0.5 text-xs font-medium text-primary-foreground">Correct</span>
            ) : null}
            <div className="mt-1.5 shrink-0">
              <RemoveRowButton
                name={optName}
                disabled={q.options.length <= 2}
                onClick={() => {
                  set({ options: q.options.filter((x) => x.id !== o.id), correctOptionId: correct ? "" : q.correctOptionId });
                  focusLater(fieldId(q.id, "options"));
                }}
              />
            </div>
          </div>
        );
      })}
      <GroupError id={`${correctId}-error`} message={correctError} />
      <GroupError id={`${fieldId(q.id, "options")}-error`} message={countError} />
      <AddRowButton id={fieldId(q.id, "options")} text="Add option" name={name} disabled={q.options.length >= LIMITS.options} onClick={add} />
    </fieldset>
  );
}

function MatchFields({ q, name, onChange, errors, focusLater, groupError }: FieldsProps<MatchQuestion>) {
  const countId = fieldId(q.id, "pairs");
  const countError = groupError("pairs");
  const setPair = (id: string, patch: Partial<MatchQuestion["pairs"][number]>) =>
    onChange({ ...q, pairs: q.pairs.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const add = () => {
    const pair = { id: newId(), left: "", right: "", rightId: newId() };
    onChange({ ...q, pairs: [...q.pairs, pair] });
    focusLater(fieldId(pair.id, "left"));
  };
  return (
    <fieldset className={GROUP} aria-describedby={countError ? `${countId}-error` : undefined}>
      <legend className={LEGEND}>
        <span className="sr-only">Pairs for {name}</span>
        <span aria-hidden>Pairs · the student matches each left text with its right text</span>
      </legend>
      {q.pairs.map((p, i) => (
        <div key={p.id} className={cn(ROW, "flex-wrap sm:flex-nowrap")}>
          <TextField
            id={fieldId(p.id, "left")}
            name={`Pair ${i + 1} left of ${name}`}
            placeholder="Left"
            value={p.left}
            onChange={(left) => setPair(p.id, { left })}
            errors={errors}
            className="flex-1"
          />
          <span aria-hidden className="mt-2.5 hidden text-muted-foreground sm:inline">
            ↔
          </span>
          <TextField
            id={fieldId(p.id, "right")}
            name={`Pair ${i + 1} right of ${name}`}
            placeholder="Right"
            value={p.right}
            onChange={(right) => setPair(p.id, { right })}
            errors={errors}
            className="flex-1"
          />
          <div className="mt-1.5 shrink-0">
            <RemoveRowButton
              name={`pair ${i + 1} of ${name}`}
              disabled={q.pairs.length <= 2}
              onClick={() => {
                onChange({ ...q, pairs: q.pairs.filter((x) => x.id !== p.id) });
                focusLater(countId);
              }}
            />
          </div>
        </div>
      ))}
      <GroupError id={`${countId}-error`} message={countError} />
      <AddRowButton id={countId} text="Add pair" name={name} disabled={q.pairs.length >= LIMITS.rows} onClick={add} />
    </fieldset>
  );
}

function OrderFields({ q, name, onChange, errors, focusLater, groupError }: FieldsProps<OrderQuestion>) {
  const countId = fieldId(q.id, "items");
  const countError = groupError("items");
  const add = () => {
    const item = { id: newId(), text: "" };
    onChange({ ...q, items: [...q.items, item] });
    focusLater(fieldId(item.id, "text"));
  };
  return (
    <fieldset className={GROUP} aria-describedby={countError ? `${countId}-error` : undefined}>
      <legend className={LEGEND}>
        <span className="sr-only">Items for {name}, in the correct order</span>
        <span aria-hidden>Items · in the correct order (the student sees them shuffled)</span>
      </legend>
      <ol className="flex flex-col gap-2">
        {q.items.map((it, i) => (
          <li key={it.id} className={ROW}>
            <span aria-hidden className="mt-2.5 w-5 shrink-0 text-right text-sm font-medium text-muted-foreground">
              {i + 1}.
            </span>
            <TextField
              id={fieldId(it.id, "text")}
              name={`Item ${i + 1} of ${name}`}
              placeholder={`Item ${i + 1}`}
              value={it.text}
              onChange={(text) => onChange({ ...q, items: q.items.map((x) => (x.id === it.id ? { ...x, text } : x)) })}
              errors={errors}
              className="flex-1"
            />
            <div className="mt-1.5 flex shrink-0 items-center">
              <MoveButtons
                itemId={it.id}
                index={i}
                count={q.items.length}
                name={`item ${i + 1} of ${name}`}
                onMove={(to) => {
                  onChange({ ...q, items: move(q.items, i, to) });
                  focusAfterMove(focusLater, it.id, i, to, q.items.length);
                }}
              />
              <RemoveRowButton
                name={`item ${i + 1} of ${name}`}
                disabled={q.items.length <= 3}
                onClick={() => {
                  onChange({ ...q, items: q.items.filter((x) => x.id !== it.id) });
                  focusLater(countId);
                }}
              />
            </div>
          </li>
        ))}
      </ol>
      <GroupError id={`${countId}-error`} message={countError} />
      <AddRowButton id={countId} text="Add item" name={name} disabled={q.items.length >= LIMITS.rows} onClick={add} />
    </fieldset>
  );
}
