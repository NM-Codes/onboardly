import type { StudentViewDto } from "@shared/types";
import { type ReactNode, useEffect, useId, useState } from "react";
import { useParams } from "react-router";
import { Button } from "@/components/motion/button/base";
import { BouncyAccordion } from "@/components/motion/bouncy-accordion";
import { ApiError, getStudentView } from "../api";
import { Brand } from "../components/Brand";
import { StatusBadge } from "../components/StatusBadge";
import { formatDate } from "../lib/format";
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      <div className="mt-3 flex flex-col gap-4">{children}</div>
    </section>
  );
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="text-sm font-medium text-muted-foreground">{label}</h3>
      <div className="mt-1">{children}</div>
    </div>
  );
}

const linkClass = "font-medium underline underline-offset-4 hover:text-brand focus-visible:text-brand";

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={linkClass}>
      {children}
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

  return (
    <div className="mx-auto max-w-3xl px-4">
      <header className="pt-6 sm:pt-8">
        <Brand className="h-9" />
      </header>
      <main className="flex min-h-screen flex-col gap-5 py-6 sm:py-8">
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
    </div>
  );
}

function Content({ d }: { d: StudentViewDto }) {
  const website = d.companyWebsite ? safeHttpUrl(d.companyWebsite) : null;
  const email = d.contactEmail ? safeMailto(d.contactEmail) : null;
  const tel = d.contactPhone ? safeTel(d.contactPhone) : null;
  const done = d.checklist.filter((c) => c.doneAt !== null).length;

  const hasCompany = Boolean(d.companyInfo || d.companyWebsite || d.resources.length);
  const hasContact = Boolean(d.contactName || d.contactEmail || d.contactPhone);
  // "On-site" is the template default, so without an address it says nothing and the section is hidden.
  const hasPlace = Boolean(d.address) || d.locationType !== "onsite";
  const hasPlacement = Boolean(d.project || d.learningGoals || d.studentInfo);

  const phases = [
    { title: "Phase 1 · Preboarding", blocks: [["Your main supervisor", d.supervisorInfo], ["Before you start", d.preboardingInfo]] },
    { title: "Phase 2 · First day", blocks: [["", d.firstDayInfo]] },
    { title: "Phase 3 · First week", blocks: [["", d.firstWeekInfo]] },
    { title: "Phase 4 · During the placement and wrap-up", blocks: [["", d.ongoingInfo]] },
  ] as const;

  return (
    <>
      <div className="py-2">
        <h1 className="text-3xl font-semibold">Welcome, {d.studentName}</h1>
        <p className="mt-2 text-muted-foreground">
          {d.companyName ? `${d.companyName} · ` : ""}
          {formatDate(d.startDate)} – {formatDate(d.endDate)}
        </p>
      </div>

      {hasPlacement ? (
        <Section title="Your placement">
          {d.project ? <Labeled label="Agreed project"><FreeText>{d.project}</FreeText></Labeled> : null}
          {d.learningGoals ? <Labeled label="Your learning goals"><FreeText>{d.learningGoals}</FreeText></Labeled> : null}
          {d.studentInfo ? <Labeled label="About you"><FreeText>{d.studentInfo}</FreeText></Labeled> : null}
        </Section>
      ) : null}

      {hasCompany ? (
        <Section title="About the company">
          {d.companyInfo ? <FreeText>{d.companyInfo}</FreeText> : null}
          {website ? (
            <p>
              Website: <ExternalLink href={website}>{new URL(website).host}</ExternalLink>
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
                    <li key={i}>
                      <span className="mr-2 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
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
        <Section title="Contact">
          {d.contactName ? <p className="font-medium">{d.contactName}</p> : null}
          {d.contactEmail ? (
            <p>{email ? <a href={email} className={linkClass}>{d.contactEmail}</a> : d.contactEmail}</p>
          ) : null}
          {d.contactPhone ? <p>{tel ? <a href={tel} className={linkClass}>{d.contactPhone}</a> : d.contactPhone}</p> : null}
        </Section>
      ) : null}

      {hasPlace ? (
        <Section title="Place">
          <p className="font-medium">{LOCATION_LABEL[d.locationType]}</p>
          {d.address ? <FreeText>{d.address}</FreeText> : null}
        </Section>
      ) : null}

      {d.schedule ? (
        <Section title="Schedule">
          <FreeText>{d.schedule}</FreeText>
        </Section>
      ) : null}

      {phases.map((p) =>
        p.blocks.some(([, text]) => text) ? (
          <Section key={p.title} title={p.title}>
            {p.blocks.map(([label, text]) =>
              text ? (
                label ? (
                  <Labeled key={label} label={label}><FreeText>{text}</FreeText></Labeled>
                ) : (
                  <FreeText key={p.title}>{text}</FreeText>
                )
              ) : null,
            )}
          </Section>
        ) : null,
      )}

      {d.checklist.length > 0 ? (
        <Section title="Your checklist">
          <p className="text-sm text-muted-foreground">
            {done} of {d.checklist.length} done
          </p>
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
        <Section title="Frequently asked questions">
          <BouncyAccordion
            items={d.faq.map((f, i) => ({ id: String(i), title: f.question, description: <FreeText>{f.answer}</FreeText> }))}
            classNames={{ title: "whitespace-normal break-words text-left" }}
          />
        </Section>
      ) : null}

      {d.glossary ? (
        <Section title="Glossary">
          <FreeText>{d.glossary}</FreeText>
        </Section>
      ) : null}
    </>
  );
}
