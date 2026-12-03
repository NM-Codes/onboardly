import type { PublicCategory, StudentViewDto } from "@shared/types";
import { ArrowRight, CheckCircle2, Circle, CircleDot, Lock } from "lucide-react";
import { Link } from "react-router";
import { formatDate } from "../../lib/format";
import { hasPlace, LOCATION_LABEL } from "./InternshipView";
import { pagePath } from "./pages";

const card = "rounded-2xl border border-border bg-card p-5 shadow-sm";

/** Right column: overall progress, the steps of the current category, and (on Home) the key facts. */
export function ProgressAside({
  data,
  basePath,
  stepIds,
  completed,
  unlocked,
  currentStepId,
  category,
  activeId,
  showGlance,
}: {
  data: StudentViewDto;
  basePath: string;
  stepIds: string[];
  completed: ReadonlySet<string>;
  unlocked: ReadonlySet<string>;
  currentStepId: string | null;
  /** The category of the step being shown, if any. */
  category: PublicCategory | null;
  activeId: string | null;
  showGlance: boolean;
}) {
  const total = stepIds.length;
  const done = stepIds.filter((id) => completed.has(id)).length;
  const steps = data.onboarding.categories.flatMap((c) => c.steps);
  const next = steps.find((s) => s.id === currentStepId);
  const i = data.internship;

  return (
    // Not an <aside>: it sits inside <main>. Each card is its own labelled section.
    <div className="flex flex-col gap-4">
      {total > 0 ? (
        <section className={card} aria-labelledby="progress-title">
          <h2 id="progress-title" className="font-semibold">Your progress</h2>
          <div
            role="progressbar"
            aria-label="Your progress"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
            aria-valuetext={`${done} of ${total} steps`}
            className="mt-3 h-2.5 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-brand transition-[width] duration-500 motion-reduce:transition-none"
              style={{ width: `${(done / total) * 100}%` }}
            />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">{`${done} of ${total} steps`}</p>
          {next && next.id !== activeId ? (
            <Link
              to={pagePath(basePath, next.id)}
              className="mt-3 flex min-h-11 items-center justify-between gap-2 rounded-xl bg-muted px-3 py-2 text-sm font-medium hover:bg-brand/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span className="min-w-0 break-words">
                <span className="text-muted-foreground">Next: </span>
                {next.title}
              </span>
              <ArrowRight aria-hidden className="size-4 shrink-0" />
            </Link>
          ) : null}
        </section>
      ) : null}

      {category ? (
        <section className={card} aria-labelledby="section-steps-title">
          <h2 id="section-steps-title" className="font-semibold break-words">{category.title}</h2>
          <ol className="mt-3 flex flex-col gap-1">
            {category.steps.map((s) => {
              const state = completed.has(s.id) ? "Completed" : !unlocked.has(s.id) ? "Locked" : s.id === currentStepId ? "Current" : "Not started";
              const Icon = state === "Completed" ? CheckCircle2 : state === "Locked" ? Lock : state === "Current" ? CircleDot : Circle;
              const active = s.id === activeId;
              return (
                <li
                  key={s.id}
                  className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm ${active ? "bg-primary font-semibold text-primary-foreground" : ""}`}
                >
                  <Icon aria-hidden className={`size-4 shrink-0 ${active ? "" : state === "Completed" ? "text-brand" : "text-muted-foreground"}`} />
                  <span className="min-w-0 flex-1 break-words">{s.title}</span>
                  <span className="sr-only">{`, ${state}${active ? ", shown now" : ""}`}</span>
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}

      {showGlance ? (
        <section className={card} aria-labelledby="glance-title">
          <h2 id="glance-title" className="font-semibold">At a glance</h2>
          <dl className="mt-3 flex flex-col gap-3 text-sm">
            <div>
              <dt className="text-muted-foreground">Internship period</dt>
              <dd className="font-medium">{formatDate(data.startDate)} – {formatDate(data.endDate)}</dd>
            </div>
            {hasPlace(i) ? (
              <div>
                <dt className="text-muted-foreground">Place</dt>
                <dd className="font-medium break-words">
                  {LOCATION_LABEL[i.locationType]}
                  {i.address ? `, ${i.address.split("\n")[0]}` : ""}
                </dd>
              </div>
            ) : null}
            {i.contactName ? (
              <div>
                <dt className="text-muted-foreground">Main supervisor</dt>
                <dd className="font-medium break-words">{i.contactName}</dd>
              </div>
            ) : null}
          </dl>
        </section>
      ) : null}
    </div>
  );
}
