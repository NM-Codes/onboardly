import type { StudentViewDto } from "@shared/types";
import { Mail, Phone } from "lucide-react";
import { StatusBadge } from "../../components/StatusBadge";
import { formatDate } from "../../lib/format";
import { safeMailto, safeTel } from "../../lib/url";
import { FreeText, linkClass, PageHeader, Section, Tile } from "./parts";

export const LOCATION_LABEL = { onsite: "On-site", hybrid: "Hybrid", remote: "Remote" } as const;

/** "On-site" is the template default, so without an address it says nothing and is hidden. */
export const hasPlace = (i: StudentViewDto["internship"]) => Boolean(i.address) || i.locationType !== "onsite";

/** How to reach the supervisor: e-mail and phone as links when they are well-formed, else as text. */
export function ContactLinks({ email, phone }: { email: string; phone: string }) {
  const mailto = email ? safeMailto(email) : null;
  const tel = phone ? safeTel(phone) : null;
  return (
    <>
      {email ? (
        <p className="flex min-w-0 items-center gap-2">
          <Mail aria-hidden className="size-4 shrink-0" />
          {mailto ? <a href={mailto} className={`${linkClass} break-all`}>{email}</a> : <span className="break-all">{email}</span>}
        </p>
      ) : null}
      {phone ? (
        <p className="flex items-center gap-2">
          <Phone aria-hidden className="size-4 shrink-0" />
          {tel ? <a href={tel} className={linkClass}>{phone}</a> : <span>{phone}</span>}
        </p>
      ) : null}
    </>
  );
}

/** "Your internship": what the handler agreed with this student. Empty parts are hidden. */
export function InternshipView({ data }: { data: StudentViewDto }) {
  const i = data.internship;
  const done = i.checklist.filter((c) => c.doneAt !== null).length;
  const hasSupervisor = Boolean(i.contactName || i.contactEmail || i.contactPhone);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Your internship" subtitle="What you and your coordinator agreed." />

      <ul aria-label="At a glance" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Tile label="Internship period">
          {formatDate(data.startDate)} – {formatDate(data.endDate)}
        </Tile>
        {data.programme || data.school ? (
          <Tile label="Education">
            {data.programme || data.school}
            {data.programme && data.school ? (
              <span className="mt-0.5 block text-sm font-normal text-muted-foreground">{data.school}</span>
            ) : null}
          </Tile>
        ) : null}
        {hasPlace(i) ? (
          <Tile label="Place">
            {LOCATION_LABEL[i.locationType]}
            {i.address ? (
              <span className="mt-0.5 block whitespace-pre-wrap text-sm font-normal text-muted-foreground">{i.address}</span>
            ) : null}
          </Tile>
        ) : null}
      </ul>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        {hasSupervisor ? (
          <Section title="Main supervisor">
            {i.contactName ? <p className="font-medium">{i.contactName}</p> : null}
            <ContactLinks email={i.contactEmail} phone={i.contactPhone} />
          </Section>
        ) : null}
        {i.schedule ? (
          <Section title="Schedule">
            <FreeText>{i.schedule}</FreeText>
          </Section>
        ) : null}
        {i.firstDayInfo ? (
          <Section title="First day">
            <FreeText>{i.firstDayInfo}</FreeText>
          </Section>
        ) : null}
        {i.project ? (
          <Section title="Agreed project">
            <FreeText>{i.project}</FreeText>
          </Section>
        ) : null}
        {i.learningGoals ? (
          <Section title="Learning goals">
            <FreeText>{i.learningGoals}</FreeText>
          </Section>
        ) : null}
        {i.studentInfo ? (
          <Section title="Also agreed">
            <FreeText>{i.studentInfo}</FreeText>
          </Section>
        ) : null}
      </div>

      {i.checklist.length > 0 ? (
        <Section title="Access & equipment">
          <p className="text-sm text-muted-foreground">{`${done} of ${i.checklist.length} done`}</p>
          <ul className="flex flex-col gap-2">
            {i.checklist.map((c) => (
              <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-background/60 p-4">
                <div className="min-w-0">
                  <p className="font-medium break-words">{c.label}</p>
                  {c.description ? <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{c.description}</p> : null}
                </div>
                <StatusBadge status={c.doneAt ? "done" : "pending"} />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
