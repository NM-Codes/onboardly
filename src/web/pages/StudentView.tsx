import { computeUnlocked, flattenStepIds } from "@shared/steps";
import type { StudentViewDto } from "@shared/types";
import { BookOpen, Briefcase, CheckCircle2, Info } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router";
import { Button } from "@/components/motion/button/base";
import { Footer } from "../components/Footer";
import { Logos } from "../components/Logos";
import { SkipLink } from "../components/SkipLink";
import { safeMailto, safeTel } from "../lib/url";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { HomeView } from "./student/HomeView";
import { InternshipView } from "./student/InternshipView";
import { NotesView } from "./student/NotesView";
import { PAGE, pagePath, pageTitle } from "./student/pages";
import { PageHeader } from "./student/parts";
import { ProgressAside } from "./student/ProgressAside";
import { ReferenceView } from "./student/ReferenceView";
import { StepNav } from "./student/StepNav";
import { type StudentSession, StudentSessionContext } from "./student/session";
import { StepView } from "./student/StepView";
import { useOnboarding } from "./student/useOnboarding";

/** Set in the navigation state when a locked or unknown step was asked for and we sent the student on. */
type NavState = { notice?: "locked" } | null;

const isPage = (id: string) => (Object.values(PAGE) as string[]).includes(id);

/** Page shell for the states before the data is there (loading, invalid link, error). */
function PlainShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <SkipLink />
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl items-center px-4 py-3">
          <Logos />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-8 outline-none">
        {children}
      </main>
      <Footer />
    </div>
  );
}

/** "Need help?": the supervisor and how to reach them, at the bottom of the sidebar and the mobile menu. */
function Help({ data }: { data: StudentViewDto }) {
  const i = data.internship;
  if (!i.contactName && !i.contactEmail && !i.contactPhone) return null;
  const mailto = i.contactEmail ? safeMailto(i.contactEmail) : null;
  const tel = i.contactPhone ? safeTel(i.contactPhone) : null;
  const link = "break-all underline underline-offset-4 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-foreground";
  return (
    <section aria-labelledby="help-title" className="rounded-xl bg-white/8 p-4 text-sm">
      <h2 id="help-title" className="flex items-center gap-2 font-semibold">
        <Info aria-hidden className="size-4" />
        Need help?
      </h2>
      {i.contactName ? <p className="mt-2 text-primary-foreground/85">{i.contactName}</p> : null}
      {i.contactEmail ? (
        <p className="mt-1">{mailto ? <a href={mailto} className={link}>{i.contactEmail}</a> : i.contactEmail}</p>
      ) : null}
      {i.contactPhone ? <p className="mt-1">{tel ? <a href={tel} className={link}>{i.contactPhone}</a> : i.contactPhone}</p> : null}
    </section>
  );
}

function DoneView({ basePath }: { basePath: string }) {
  const btn =
    "inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
  return (
    <div className="flex flex-col items-start gap-5">
      <span aria-hidden className="grid size-14 place-items-center rounded-2xl bg-brand/15 text-brand">
        <CheckCircle2 className="size-7" />
      </span>
      <PageHeader title="You're all set" subtitle="You finished every step. Your coordinator can see your progress." />
      <div className="flex flex-wrap gap-3">
        <Link to={pagePath(basePath, PAGE.internship)} className={btn}>
          <Briefcase aria-hidden className="size-4" />
          Your internship
        </Link>
        <Link to={pagePath(basePath, PAGE.reference)} className={btn}>
          <BookOpen aria-hidden className="size-4" />
          Reference
        </Link>
      </div>
    </div>
  );
}

/** The student's guided onboarding: sidebar with the steps, content in the middle, progress on the right. */
export function StudentView() {
  const { token = "", stepId } = useParams();
  const ob = useOnboarding(token);
  const navigate = useNavigate();
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const firstRoute = useRef(true);
  // Short messages in a live region that stays mounted, so they are filled after mount and get announced.
  const [notice, setNotice] = useState("");
  const keepNotice = useRef(false);

  // A redirect from a locked step carries {notice: "locked"}. Show it, then drop it from history so
  // Back/Reload do not show it again. Any other navigation clears the message.
  useEffect(() => {
    if ((location.state as NavState)?.notice === "locked") {
      setNotice("Please finish the earlier steps first.");
      keepNotice.current = true;
      navigate(location.pathname, { replace: true, state: null });
    } else if (keepNotice.current) {
      keepNotice.current = false;
    } else {
      setNotice("");
    }
    // Only a new location matters here (navigate and location.state belong to that same location).
  }, [location.key]);

  const { reload, invalidate } = ob;
  const session = useMemo<StudentSession>(
    () => ({
      conflict: () => {
        setNotice("This step was updated.");
        void reload();
      },
      linkInvalid: invalidate,
    }),
    [reload, invalidate],
  );

  // After moving to another page, put focus at the start of the new content (like a page load would).
  useEffect(() => {
    if (firstRoute.current) {
      firstRoute.current = false;
      return;
    }
    mainRef.current?.focus();
  }, [stepId]);

  const data = ob.data;
  const company = data?.company.name || "Onboardly";
  const steps = data ? data.onboarding.categories.flatMap((c) => c.steps.map((s) => ({ step: s, category: c }))) : [];
  const activeStep = stepId ? steps.find((s) => s.step.id === stepId) : undefined;
  const title = stepId ? (activeStep?.step.title ?? pageTitle(stepId)) : undefined;
  useDocumentTitle(
    ob.state === "ready"
      ? `${title ? `${title} – ` : ""}Your onboarding – ${company}`
      : ob.state === "invalid"
        ? "Link not working – Onboardly"
        : "Onboardly",
  );

  if (ob.state !== "ready" || !data) {
    return (
      <PlainShell>
        {ob.state === "loading" ? (
          <p role="status" className="text-muted-foreground">
            Loading your onboarding…
          </p>
        ) : ob.state === "invalid" ? (
          <div className="rounded-2xl border border-border bg-card p-6">
            <h1 className="text-xl font-semibold">Link not working</h1>
            <p className="mt-2">This link does not work. Please contact your placement coordinator.</p>
          </div>
        ) : (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
              Something went wrong. Please try again.
            </p>
            <Button type="button" variant="outline" onClick={ob.retry}>
              Try again
            </Button>
          </div>
        )}
      </PlainShell>
    );
  }

  const basePath = `/s/${encodeURIComponent(token)}`;
  const stepIds = flattenStepIds(data.onboarding);
  const completed = new Set(data.progress.completedStepIds);
  const { unlocked, currentStepId } = computeUnlocked(stepIds, completed);

  // A locked or unknown step sends the student to where they are, with a short note (the server enforces the order too).
  if (stepId && !isPage(stepId) && !(activeStep && unlocked.has(stepId))) {
    return <Navigate to={pagePath(basePath, currentStepId)} replace state={{ notice: "locked" } satisfies NavState} />;
  }
  if (stepId === PAGE.done && currentStepId !== null) {
    return <Navigate to={pagePath(basePath, currentStepId)} replace />;
  }

  const activeId = stepId ?? null;
  let content: ReactNode;
  if (activeStep) {
    const idx = stepIds.indexOf(activeStep.step.id);
    const nextStepId = stepIds[idx + 1] ?? null;
    content = (
      <StepView
        // A silent reload (after a 409) remounts the step so its questions start from the server state.
        key={`${activeStep.step.id}:${ob.version}`}
        step={activeStep.step}
        categoryTitle={activeStep.category.title}
        progress={data.progress}
        token={token}
        nextStepId={nextStepId}
        onAnswered={ob.applyAnswer}
        onCompleted={() => {
          ob.markComplete(activeStep.step.id);
          navigate(pagePath(basePath, nextStepId ?? PAGE.done));
        }}
      />
    );
  } else if (stepId === PAGE.internship) {
    content = <InternshipView data={data} />;
  } else if (stepId === PAGE.notes) {
    content = <NotesView token={token} notes={data.notes} onSaved={ob.setNotes} />;
  } else if (stepId === PAGE.reference) {
    content = <ReferenceView company={data.company} />;
  } else if (stepId === PAGE.done) {
    content = <DoneView basePath={basePath} />;
  } else {
    content = (
      <HomeView
        firstName={data.studentName.trim().split(/\s+/)[0] ?? ""}
        basePath={basePath}
        categories={data.onboarding.categories}
        unlocked={unlocked}
        completed={completed}
        currentStepId={currentStepId}
      />
    );
  }

  const navProps = {
    basePath,
    categories: data.onboarding.categories,
    activeId,
    currentStepId,
    unlocked,
    completed,
    onNavigate: () => {},
  };

  return (
    <StudentSessionContext.Provider value={session}>
    <div className="min-h-screen">
      <SkipLink />
      <div className="lg:grid lg:min-h-screen lg:grid-cols-[18rem_minmax(0,1fr)]">
        <div className="border-b border-border bg-card lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:overflow-hidden lg:border-0 lg:bg-primary lg:text-primary-foreground">
          <header className="flex shrink-0 flex-col gap-3 px-4 py-3 lg:pt-5 lg:pb-3">
            <div className="lg:rounded-xl lg:bg-card lg:px-3 lg:py-2.5 lg:text-foreground">
              <Logos />
            </div>
            <div className="lg:hidden">
              <StepNav {...navProps} variant="compact" footer={<Help data={data} />} />
            </div>
          </header>
          {/* The list scrolls inside the sidebar; "Need help?" stays visible at the bottom. */}
          <div className="hidden lg:block lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-4 lg:py-2">
            <StepNav {...navProps} variant="sidebar" />
          </div>
          <div className="hidden lg:block lg:shrink-0 lg:px-4 lg:pt-2 lg:pb-4">
            <Help data={data} />
          </div>
        </div>

        <div className="flex min-w-0 flex-col">
          <main ref={mainRef} id="main" tabIndex={-1} className="flex-1 px-3 py-4 outline-none sm:px-6 sm:py-6 lg:px-8 lg:py-8">
            <div className="mx-auto grid max-w-7xl gap-6 rounded-3xl bg-card/70 p-4 shadow-sm ring-1 ring-border sm:p-6 lg:p-8 xl:grid-cols-[minmax(0,1fr)_19rem]">
              <div className="flex min-w-0 flex-col gap-4">
                <div role="status">
                  {notice ? (
                    <p className="flex items-center gap-2 rounded-xl bg-warning/20 px-4 py-3 text-sm font-medium">
                      <Info aria-hidden className="size-4 shrink-0" />
                      {notice}
                    </p>
                  ) : null}
                </div>
                {content}
              </div>
              <ProgressAside
                data={data}
                basePath={basePath}
                stepIds={stepIds}
                completed={completed}
                unlocked={unlocked}
                currentStepId={currentStepId}
                category={activeStep?.category ?? null}
                activeId={activeId}
                showGlance={activeId === null}
              />
            </div>
          </main>
          <Footer />
        </div>
      </div>
    </div>
    </StudentSessionContext.Provider>
  );
}
