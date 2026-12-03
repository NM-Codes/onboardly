import { type ReactNode, useId } from "react";
import { cn } from "@/lib/utils";

/**
 * Plain text (never HTML) as paragraphs: blank lines start a new <p> with a compact gap, so "\n\n" does not
 * leave a tall empty block; single line breaks are kept inside a paragraph.
 */
export function Paragraphs({ text, className }: { text: string; className?: string }) {
  const paras = text.split(/\n[ \t]*\n\s*/).map((p) => p.trim()).filter(Boolean);
  const cls = cn("whitespace-pre-wrap break-words", className);
  if (paras.length <= 1) return <p className={cls}>{paras[0] ?? text}</p>;
  return (
    <div className="flex flex-col gap-3">
      {paras.map((p, i) => (
        <p key={i} className={cls}>
          {p}
        </p>
      ))}
    </div>
  );
}

/** Free text from the handler or the student: always text nodes (never HTML), paragraphs and line breaks kept. */
export function FreeText({ children, className }: { children: string; className?: string }) {
  return <Paragraphs text={children} className={cn("leading-7", className)} />;
}

/** A card with an h2. */
export function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn("rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6", className)}>
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      <div className="mt-3 flex flex-col gap-3">{children}</div>
    </section>
  );
}

/** A small fact tile (label above, value below). Use inside a <ul>. */
export function Tile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="min-w-0 rounded-xl border border-border bg-card px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="mt-0.5 break-words font-semibold">{children}</div>
    </li>
  );
}

/** Page heading with a one-line subtitle. Every student page has exactly one. */
export function PageHeader({ title, subtitle, eyebrow }: { title: string; subtitle?: ReactNode; eyebrow?: string }) {
  return (
    <div>
      {eyebrow ? <p className="text-sm font-semibold text-brand">{eyebrow}</p> : null}
      <h1 className="mt-1 text-3xl font-semibold break-words sm:text-4xl">{title}</h1>
      {subtitle ? <p className="mt-2 text-muted-foreground">{subtitle}</p> : null}
    </div>
  );
}

export const linkClass =
  "inline-block py-0.5 font-medium underline underline-offset-4 hover:text-brand focus-visible:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** A link that opens a new tab. Callers must pass an href that went through safeHttpUrl. */
export function ExternalLink({ href, children, className = linkClass }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
