import type { StudentViewDto } from "@shared/types";
import { type ReactNode, useEffect, useId, useState } from "react";
import { useParams } from "react-router";
import { Button } from "@/components/motion/button/base";
import { BouncyAccordion } from "@/components/motion/bouncy-accordion";
import { ApiError, getStudentView } from "../api";
import { Logos } from "../components/Logos";
import { SkipLink } from "../components/SkipLink";
import { Footer } from "../components/Footer";
import { StatusBadge } from "../components/StatusBadge";
import { formatDate } from "../lib/format";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { safeHttpUrl, safeMailto, safeTel } from "../lib/url";

const LOCATION_LABEL = { onsite: "On-site", hybrid: "Hybrid", remote: "Remote" } as const;

type State =
  | { status: "loading" }
  | { status: "invalid" } // any 404: unknown, disabled or expired. Deliberately not distinguished.
  | { status: "error" }
  | { status: "ready"; data: StudentViewDto };

/** Free text from the handler: always a text node (never HTML), line breaks kept. */
function FreeText({ children }: { children: string }) {
  return <p className="whitespace-pre-wrap break-words leading-7">{children}</p>;
}

function Section({ title, anchor, children }: { title: string; anchor?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section id={anchor} aria-labelledby={id} className="scroll-mt-20 rounded-2xl border border-border bg-card p-5 sm:p-7">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      <div className="mt-3 flex flex-col gap-4">{children}</div>
    </section>
  );
}

/** Pill navigation for small screens: jump straight to a section instead of scrolling a very long page. */
function SectionNav({ items }: { items: { href: string; label: string }[] }) {
  if (items.length < 3) return null;
  return (
    <nav
      aria-label="Sections"
      className="sticky top-2 z-10 -mx-1 overflow-x-auto rounded-full border border-border bg-card/95 p-1.5 shadow-sm backdrop-blur scrollbar-hide lg:hidden"
    >
      <ul className="flex w-max gap-1">
        {items.map((i) => (
          <li key={i.href}>
            <a
              href={`#${i.href}`}
              className="flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
            >
              {i.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Tile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="min-w-0 rounded-xl bg-muted px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 break-words font-semibold">{children}</p>
    </li>
  );
}

function PhaseSection({ n, title, tag, children }: { n: number; title: string; tag?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section id={`phase-${n}`} aria-labelledby={id} className="scroll-mt-20 rounded-2xl border border-border bg-card p-5 sm:p-7">
      <div className="flex flex-wrap items-center gap-3 border-b border-border pb-4">
        <span aria-hidden className="grid size-8 place-items-center rounded-full bg-brand text-sm font-semibold text-primary-foreground">
          {n}
        </span>
        <h2 id={id} className="text-2xl font-semibold">
          <span className="sr-only">Phase {n}: </span>
          {title}
        </h2>
        {tag ? <span className="rounded-full bg-border px-2.5 py-0.5 text-xs font-medium">{tag}</span> : null}
      </div>
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </section>
  );
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</h3>
      <div className="mt-1">{children}</div>
    </div>
  );
}

const linkClass = "inline-block py-0.5 font-medium underline underline-offset-4 hover:text-brand focus-visible:text-brand";

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={linkClass}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export function StudentView() {
  const token = useParams().token ?? "";
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setState({ status: "loading" });
    getStudentView(token).then(
      (data) => current && setState({ status: "ready", data }),
      (e) => current && setState({ status: e instanceof ApiError && e.status === 404 ? "invalid" : "error" }),
    );
    return () => {
      current = false;
    };
  }, [token, attempt]);

  useDocumentTitle(
    state.status === "ready"
      ? `Your onboarding – ${state.data.companyName || "Onboardly"}`
      : state.status === "invalid"
        ? "Link not working – Onboardly"
        : "Onboardly",
  );

  return (
    <div className="min-h-screen">
      <SkipLink />
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Logos />
          {state.status === "ready" ? (
            <p className="min-w-0 truncate text-sm text-muted-foreground">
              {state.data.studentName}
            </p>
          ) : null}
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-6 outline-none sm:py-8">
      {state.status === "loading" ? (
        <p role="status" className="text-muted-foreground">
          Loading your onboarding…
        </p>
      ) : state.status === "invalid" ? (
        <div className="rounded-2xl border border-border bg-card p-6">
          <h1 className="text-xl font-semibold">Link not working</h1>
          <p className="mt-2">This link does not work. Please contact your placement coordinator.</p>
        </div>
      ) : state.status === "error" ? (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
            Something went wrong. Please try again.
          </p>
          <Button type="button" variant="outline" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </Button>
        </div>
      ) : (
        <Content d={state.data} />
      )}
      </main>
      <Footer />
    </div>
  );
}

function Content({ d }: { d: StudentViewDto }) {
  const website = d.companyWebsite ? safeHttpUrl(d.companyWebsite) : null;
  const email = d.contactEmail ? safeMailto(d.contactEmail) : null;
  const tel = d.contactPhone ? safeTel(d.contactPhone) : null;
  const done = d.checklist.filter((c) => c.doneAt !== null).length;

  const hasCompany = Boolean(d.companyInfo || d.companyWebsite || d.resources.length);
  // The name is shown in the supervisor tile; the Contact section is only for how to reach them.
  const hasContact = Boolean(d.contactEmail || d.contactPhone);
  // "On-site" is the template default, so without an address it says nothing and the section is hidden.
  const hasPlace = Boolean(d.address) || d.locationType !== "onsite";
  const hasAside = hasCompany || hasContact || Boolean(d.schedule);
  const navItems = [
    d.checklist.length > 0 && { href: "preparation", label: "Preparation" },
    d.companyInfo || d.companyWebsite || d.resources.length ? { href: "about", label: "About" } : null,
    hasContact && { href: "contact", label: "Contact" },
    d.schedule && { href: "schedule", label: "Schedule" },
    d.project || d.learningGoals || d.studentInfo ? { href: "placement", label: "Placement" } : null,
    d.preboardingInfo || d.supervisorInfo ? { href: "phase-1", label: "Preboarding" } : null,
    d.firstDayInfo && { href: "phase-2", label: "First day" },
    d.firstWeekInfo && { href: "phase-3", label: "First week" },
    d.ongoingInfo && { href: "phase-4", label: "Ongoing" },
    d.checklist.length > 0 && { href: "checklist", label: "Checklist" },
    d.faq.length > 0 && { href: "faq", label: "FAQ" },
    d.glossary && { href: "glossary", label: "Glossary" },
  ].filter((x): x is { href: string; label: string } => Boolean(x));
  const hasPlacement = Boolean(d.project || d.learningGoals || d.studentInfo);

  const phases = [
    { n: 1, title: "Preboarding", tag: "1–2 weeks before start", blocks: [["Your main supervisor", d.supervisorInfo], ["Before you start", d.preboardingInfo]] },
    { n: 2, title: "First day", tag: "", blocks: [["", d.firstDayInfo]] },
    { n: 3, title: "First week", tag: "", blocks: [["", d.firstWeekInfo]] },
    { n: 4, title: "During the internship and wrap-up", tag: "Ongoing", blocks: [["", d.ongoingInfo]] },
  ] as const;

  return (
    <>
      <section aria-labelledby="welcome" className="rounded-2xl border border-border bg-card p-5 sm:p-7">
        <h1 id="welcome" className="text-3xl font-semibold sm:text-4xl">Welcome, {d.studentName}</h1>
        <p className="mt-3 text-muted-foreground">
          Everything you need for your internship is here. Go through it at your own pace before your first day.
        </p>
        <ul aria-label="At a glance" className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Tile label="Internship period">{formatDate(d.startDate)} – {formatDate(d.endDate)}</Tile>
          {d.programme || d.school ? (
            <Tile label="Education">
              {d.programme || d.school}
              {d.programme && d.school ? <span className="mt-0.5 block break-words text-sm font-normal text-muted-foreground">{d.school}</span> : null}
            </Tile>
          ) : null}
          {d.contactName ? <Tile label="Main supervisor">{d.contactName}</Tile> : null}
          {hasPlace ? (
            <Tile label="Place">
              {LOCATION_LABEL[d.locationType]}
              {d.address ? <span className="mt-0.5 block whitespace-pre-wrap break-words text-sm font-normal text-muted-foreground">{d.address}</span> : null}
            </Tile>
          ) : null}
        </ul>
      </section>

      <SectionNav items={navItems} />

      {d.checklist.length > 0 ? (
        <section id="preparation" aria-labelledby="prep" className="scroll-mt-20 rounded-2xl border border-border bg-card p-5 sm:p-7">
          <h2 id="prep" className="text-lg font-semibold">Your preparation</h2>
          <div
            role="progressbar"
            aria-label="Preparation progress"
            aria-valuemin={0}
            aria-valuemax={d.checklist.length}
            aria-valuenow={done}
            aria-valuetext={`${done} of ${d.checklist.length} done`}
            className="mt-3 h-2.5 overflow-hidden rounded-full bg-border"
          >
            <div className="h-full rounded-full bg-success transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${(done / d.checklist.length) * 100}%` }} />
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-xs font-medium">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success/15 px-2.5 py-1">
              <span aria-hidden className="size-2 rounded-full bg-success" />
              {done} done
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-warning/20 px-2.5 py-1">
              <span aria-hidden className="size-2 rounded-full bg-warning" />
              {d.checklist.length - done} pending
            </span>
          </div>
        </section>
      ) : null}

      <div className={`grid items-start gap-5 ${hasAside ? "lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]" : ""}`}>
        {hasAside ? (
          <aside aria-label="About the company and contact" className="flex flex-col gap-5">
      {hasCompany ? (
        <Section anchor="about" title={d.companyName ? `About ${d.companyName}` : "About the company"}>
          {d.companyInfo ? <FreeText>{d.companyInfo}</FreeText> : null}
          {website ? (
            <p>
              <a
                href={website}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Visit {new URL(website).host} <span aria-hidden>↗</span>
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </p>
          ) : d.companyWebsite ? (
            <p>Website: {d.companyWebsite}</p>
          ) : null}
          {d.resources.length > 0 ? (
            <Labeled label="Links and documents">
              <ul className="flex flex-col gap-3">
                {d.resources.map((r, i) => {
                  const href = safeHttpUrl(r.url);
                  return (
                    <li key={i} className="rounded-xl bg-muted px-4 py-3">
                      <span className="mr-2 rounded-md border border-border bg-card px-2 py-0.5 text-xs font-semibold uppercase text-muted-foreground">
                        {r.kind === "document" ? "Document" : "Link"}
                      </span>
                      {href ? <ExternalLink href={href}>{r.title}</ExternalLink> : <span className="font-medium">{r.title}</span>}
                      {r.description ? <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{r.description}</p> : null}
                    </li>
                  );
                })}
              </ul>
            </Labeled>
          ) : null}
        </Section>
      ) : null}

      {hasContact ? (
        <Section anchor="contact" title="Contact">
          {d.contactEmail ? (
            <p>{email ? <a href={email} className={linkClass}>{d.contactEmail}</a> : d.contactEmail}</p>
          ) : null}
          {d.contactPhone ? <p>{tel ? <a href={tel} className={linkClass}>{d.contactPhone}</a> : d.contactPhone}</p> : null}
        </Section>
      ) : null}

      {d.schedule ? (
        <Section anchor="schedule" title="Schedule">
          <FreeText>{d.schedule}</FreeText>
        </Section>
      ) : null}

          </aside>
        ) : null}
        <div className="flex min-w-0 flex-col gap-5">
      {hasPlacement ? (
        <Section anchor="placement" title="Your placement">
          {d.project ? <Labeled label="Agreed project"><FreeText>{d.project}</FreeText></Labeled> : null}
          {d.learningGoals ? <Labeled label="Your learning goals"><FreeText>{d.learningGoals}</FreeText></Labeled> : null}
          {d.studentInfo ? <Labeled label="About you"><FreeText>{d.studentInfo}</FreeText></Labeled> : null}
        </Section>
      ) : null}

      {phases.map((p) =>
        p.blocks.some(([, text]) => text) ? (
          <PhaseSection key={p.n} n={p.n} title={p.title} tag={p.tag}>
            {p.blocks.map(([label, text]) =>
              text ? (
                label ? (
                  <Labeled key={label} label={label}><FreeText>{text}</FreeText></Labeled>
                ) : (
                  <FreeText key={p.n}>{text}</FreeText>
                )
              ) : null,
            )}
          </PhaseSection>
        ) : null,
      )}

      {d.checklist.length > 0 ? (
        <Section anchor="checklist" title="Your checklist">
          <ul className="flex flex-col gap-3">
            {d.checklist.map((c) => (
              <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-muted/60 p-4">
                <div className="min-w-0">
                  <p className="font-medium">{c.label}</p>
                  {c.description ? <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{c.description}</p> : null}
                  {c.doneAt ? <p className="mt-1 text-xs text-muted-foreground">Completed {formatDate(c.doneAt)}</p> : null}
                </div>
                <StatusBadge status={c.doneAt ? "done" : "pending"} />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {d.faq.length > 0 ? (
        <Section anchor="faq" title="FAQ">
          <BouncyAccordion
            items={d.faq.map((f, i) => ({ id: String(i), title: f.question, description: <FreeText>{f.answer}</FreeText> }))}
            classNames={{ title: "whitespace-normal break-words text-left" }}
          />
        </Section>
      ) : null}

      {d.glossary ? (
        <Section anchor="glossary" title="Glossary">
          <FreeText>{d.glossary}</FreeText>
        </Section>
      ) : null}
        </div>
      </div>
    </>
  );
}
