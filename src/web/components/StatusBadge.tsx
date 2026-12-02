import { cn } from "@/lib/utils";

const styles = {
  done: { dot: "bg-success", box: "bg-success/15", text: "Done" },
  pending: { dot: "bg-warning", box: "bg-warning/20", text: "Pending" },
  // Red is reserved for a disabled link (see design spec).
  disabled: { dot: "bg-destructive", box: "bg-destructive/10", text: "Link disabled" },
} as const;

/** Status is always shown as text; the colored dot is only a hint. */
export function StatusBadge({ status, className }: { status: keyof typeof styles; className?: string }) {
  const s = styles[status];
  return (
    <span
      data-status={status}
      className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-foreground", s.box, className)}
    >
      <span aria-hidden className={cn("size-2 rounded-full", s.dot)} />
      {s.text}
    </span>
  );
}
