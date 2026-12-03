import { ArrowDown, ArrowUp, X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/motion/button/base";
import { Input } from "@/components/motion/input";
import { cn } from "@/lib/utils";
import { fieldId } from "../lib/onboardingCheck";

/** Problems by field id (see fieldId()); empty while the editor is not showing errors. */
export type Errors = ReadonlyMap<string, string>;

/** Asks the editor to focus the element with this DOM id after the next render. */
export type FocusLater = (domId: string) => void;

/** Error text under a field; `id` is what the field's aria-describedby points at. */
function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p id={id} className="px-1 text-xs font-medium text-destructive">
      {message}
    </p>
  );
}

/** One-line text field with a short visible label, a full accessible name and an inline error. */
export function TextField({
  id,
  label,
  name,
  value,
  onChange,
  errors,
  placeholder,
  className,
}: {
  id: string;
  /** Short visible label; omit to show only the placeholder (the row's context is visible). */
  label?: string;
  /** Accessible name: says which item the field belongs to, e.g. "Step 1.2 title". */
  name: string;
  value: string;
  onChange: (value: string) => void;
  errors: Errors;
  placeholder?: string;
  className?: string;
}) {
  const error = errors.get(id);
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <Input
        id={id}
        label={label}
        aria-label={name}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        classNames={{ field: cn("bg-card", error && "border-destructive ring-2 ring-destructive/25") }}
      />
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

/** Multi-line text field, styled like TextField. */
export function LongTextField({
  id,
  label,
  name,
  value,
  onChange,
  errors,
  rows = 4,
}: {
  id: string;
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  errors: Errors;
  rows?: number;
}) {
  const error = errors.get(id);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="px-1 text-sm font-medium text-foreground">
        {label}
      </label>
      <textarea
        id={id}
        aria-label={name}
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={cn(
          "w-full resize-y rounded-2xl border border-border bg-card px-3.5 py-2.5 text-base leading-6 text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-foreground/40 focus:ring-2 focus:ring-ring/40",
          error && "border-destructive ring-2 ring-destructive/25",
        )}
      />
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

/** Move up / Move down for item `index` of `count`. Button ids are fieldId(itemId, "up" | "down") so focus can follow. */
export function MoveButtons({
  itemId,
  index,
  count,
  name,
  onMove,
}: {
  itemId: string;
  index: number;
  count: number;
  /** e.g. "step 1.2" → "Move step 1.2 up". */
  name: string;
  onMove: (to: number) => void;
}) {
  return (
    <>
      <Button
        id={fieldId(itemId, "up")}
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Move ${name} up`}
        title="Move up"
        disabled={index === 0}
        onClick={() => onMove(index - 1)}
      >
        <ArrowUp aria-hidden className="size-4" />
      </Button>
      <Button
        id={fieldId(itemId, "down")}
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Move ${name} down`}
        title="Move down"
        disabled={index === count - 1}
        onClick={() => onMove(index + 1)}
      >
        <ArrowDown aria-hidden className="size-4" />
      </Button>
    </>
  );
}

/** Small "x" button that removes one row (option, pair, item). */
export function RemoveRowButton({ name, disabled, onClick }: { name: string; disabled?: boolean; onClick: () => void }) {
  return (
    <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${name}`} title="Remove" disabled={disabled} onClick={onClick}>
      <X aria-hidden className="size-4" />
    </Button>
  );
}

/** Text "Remove" button for a category, step or question; the accessible name says which one. */
export function RemoveButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <Button type="button" variant="ghost" size="sm" aria-label={`Remove ${name}`} onClick={onClick}>
      Remove
    </Button>
  );
}

/** Header row of a card: label on the left, actions on the right. */
export function CardHeader({ children, actions }: { children: ReactNode; actions: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0">{children}</div>
      <div className="flex items-center gap-1">{actions}</div>
    </div>
  );
}

/** Moves the element at `from` to `to` (both in range); returns a new array. */
export function move<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

/** After a move, focus the same arrow again, or the other one when the item reached an end. */
export function focusAfterMove(focusLater: FocusLater, itemId: string, from: number, to: number, count: number) {
  const dir = to < from ? "up" : "down";
  const atEnd = dir === "up" ? to === 0 : to === count - 1;
  focusLater(fieldId(itemId, atEnd ? (dir === "up" ? "down" : "up") : dir));
}
