import type { PublicCategory } from "@shared/types";
import {
  ArrowRight, Building2, CheckCircle2, Compass, Lock, MessagesSquare, ShieldCheck, Sparkles, Target, Users, Wrench,
} from "lucide-react";
import { Link } from "react-router";
import { cn } from "@/lib/utils";
import { pagePath } from "./pages";
import { PageHeader } from "./parts";

const ICONS = [Building2, MessagesSquare, Wrench, Target, Users, ShieldCheck, Compass, Sparkles];

/** First sentence of a text, cut to one short line for a card. */
function firstSentence(text: string): string {
  const line = text.trim().split(/\n/)[0] ?? "";
  const sentence = line.match(/^.*?[.!?](\s|$)/)?.[0].trim() ?? line;
  return sentence.length > 110 ? `${sentence.slice(0, 107).trimEnd()}…` : sentence;
}

export interface HomeViewProps {
  firstName: string;
  basePath: string;
  categories: PublicCategory[];
  unlocked: ReadonlySet<string>;
  completed: ReadonlySet<string>;
  currentStepId: string | null;
}

/** Home: greeting, one call to action and a card per category (like a hub). */
export function HomeView({ firstName, basePath, categories, unlocked, completed, currentStepId }: HomeViewProps) {
  const total = categories.reduce((n, c) => n + c.steps.length, 0);
  const started = categories.some((c) => c.steps.some((s) => completed.has(s.id)));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={firstName ? `Welcome, ${firstName}!` : "Welcome!"}
        subtitle={total === 0 ? "Your onboarding has no steps yet." : "Go through your onboarding step by step, at your own pace."}
      />
      {currentStepId ? (
        <p>
          <Link
            to={pagePath(basePath, currentStepId)}
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-brand px-6 font-semibold text-white transition-colors hover:bg-brand/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {started ? "Continue where you left off" : "Start onboarding"}
            <ArrowRight aria-hidden className="size-4.5" />
          </Link>
        </p>
      ) : total > 0 ? (
        <p className="inline-flex items-center gap-2 font-semibold">
          <CheckCircle2 aria-hidden className="size-5 text-brand" />
          You have finished every step.
        </p>
      ) : null}

      {categories.length > 0 ? (
        <ul aria-label="Categories" className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
          {categories.map((c, i) => {
            const Icon = ICONS[i % ICONS.length]!;
            const done = c.steps.filter((s) => completed.has(s.id)).length;
            const target = c.steps.find((s) => unlocked.has(s.id) && !completed.has(s.id)) ?? c.steps.find((s) => unlocked.has(s.id));
            const locked = !target;
            const allDone = c.steps.length > 0 && done === c.steps.length;
            const description = c.steps[0] ? firstSentence(c.steps[0].body) : "";
            const body = (
              <>
                <div className="flex items-start justify-between gap-3">
                  <span aria-hidden className={cn("grid size-11 place-items-center rounded-xl", locked ? "bg-muted text-muted-foreground" : "bg-brand/15 text-brand")}>
                    <Icon className="size-5.5" />
                  </span>
                  {allDone ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand/15 px-2.5 py-1 text-xs font-semibold">
                      <CheckCircle2 aria-hidden className="size-3.5" />
                      Completed
                    </span>
                  ) : locked ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                      <Lock aria-hidden className="size-3.5" />
                      Locked
                    </span>
                  ) : null}
                </div>
                <h2 className="mt-4 text-lg font-semibold break-words">{c.title}</h2>
                {description ? <p className="mt-1 text-sm break-words text-muted-foreground">{description}</p> : null}
                <p className="mt-auto pt-4 text-sm font-medium">{`${done} of ${c.steps.length} done`}</p>
              </>
            );
            const card = "flex h-full flex-col rounded-2xl border border-border bg-card p-5 shadow-sm";
            return (
              <li key={c.id}>
                {locked ? (
                  <div className={cn(card, "opacity-80")}>{body}</div>
                ) : (
                  <Link
                    to={pagePath(basePath, target.id)}
                    className={cn(card, "transition-[border-color,box-shadow] hover:border-brand hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring")}
                  >
                    {body}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
