import type { LocationType, ResourceLink, TemplateDto } from "@shared/types";
import { Navigate, useParams } from "react-router";
import { Button } from "@/components/motion/button/base";
import { Input } from "@/components/motion/input";
import { AddButton, ListCard, Section, SelectField, TextArea } from "../components/form";
import { SaveBar } from "../components/SaveBar";
import { SectionTabs } from "../components/SectionTabs";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { useTemplateDraft } from "./admin/useTemplateDraft";

const LOCATIONS: { value: LocationType; label: string }[] = [
  { value: "onsite", label: "On-site" },
  { value: "hybrid", label: "Hybrid" },
  { value: "remote", label: "Remote" },
];
const RESOURCE_KINDS = [
  { value: "link", label: "Link" },
  { value: "document", label: "Document" },
];

const BASE = "/admin/company";
const TABS = [
  { id: "company", label: "Company" },
  { id: "links", label: "Links" },
  { id: "contact", label: "Contact & place" },
  { id: "first-day", label: "First day" },
  { id: "checklist", label: "Checklist" },
  { id: "faq", label: "FAQ & glossary" },
] as const;
type TabId = (typeof TABS)[number]["id"];

/**
 * The company information of the template, one part per tab. Edits are kept while moving between the tabs,
 * and Save sends the whole template (the onboarding steps unchanged).
 */
export function AdminCompany() {
  useDocumentTitle("Company – Onboardly");
  const section = useParams().section;
  const t = useTemplateDraft(BASE);

  if (!TABS.some((x) => x.id === section)) return <Navigate to={`${BASE}/company`} replace />;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold">Company</h1>
        <p className="mt-1 text-sm text-muted-foreground">Shared with every student. Contact, place, first day and checklist are copied to new students.</p>
      </div>
      <SectionTabs label="Company sections" tabs={TABS.map((x) => ({ to: `${BASE}/${x.id}`, label: x.label }))} />

      {t.load.status === "loading" ? (
        <p role="status" className="text-muted-foreground">
          Loading…
        </p>
      ) : t.load.status === "error" || !t.draft ? (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
            {t.load.status === "error" ? t.load.message : "The company information could not be loaded."}
          </p>
          <Button type="button" variant="outline" onClick={t.fetchTemplate}>
            Try again
          </Button>
        </div>
      ) : (
        <form
          noValidate
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            void t.save();
          }}
        >
          <CompanyTab tab={section as TabId} draft={t.draft} edit={t.edit} />
          <SaveBar state={t.saveState} dirty={t.dirty} savedOk={t.savedOk} error={t.saveError} />
        </form>
      )}
    </div>
  );
}

function CompanyTab({ tab, draft, edit }: { tab: TabId; draft: TemplateDto; edit: (patch: Partial<TemplateDto>) => void }) {
  const text = <K extends keyof TemplateDto>(key: K) => (value: string) => edit({ [key]: value } as Partial<TemplateDto>);
  const setResource = (i: number, patch: Partial<ResourceLink>) =>
    edit({ resources: draft.resources.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

  switch (tab) {
    case "company":
      return (
        <Section title="Company">
          <Input label="Company name" value={draft.companyName} onChange={text("companyName")} />
          <TextArea label="About the company" value={draft.companyInfo} onChange={text("companyInfo")} />
          <Input label="Company website" type="url" placeholder="https://" value={draft.companyWebsite} onChange={text("companyWebsite")} />
        </Section>
      );
    case "links":
      return (
        <Section title="Links and documents" hint="Shown under “About the company”. Only http(s) links.">
          {draft.resources.length === 0 ? <p className="text-sm text-muted-foreground">No links or documents yet.</p> : null}
          {draft.resources.map((r, i) => (
            <ListCard
              key={i}
              title={`Resource ${i + 1}`}
              removeLabel={`Remove resource ${i + 1}`}
              onRemove={() => edit({ resources: draft.resources.filter((_, j) => j !== i) })}
            >
              <SelectField
                label={`Resource ${i + 1} type`}
                hideLabel
                value={r.kind}
                options={RESOURCE_KINDS}
                onChange={(v) => setResource(i, { kind: v as ResourceLink["kind"] })}
              />
              <Input aria-label={`Resource ${i + 1} title`} placeholder="Title" value={r.title} onChange={(v) => setResource(i, { title: v })} />
              <Input aria-label={`Resource ${i + 1} URL`} placeholder="https://" type="url" value={r.url} onChange={(v) => setResource(i, { url: v })} />
              <Input aria-label={`Resource ${i + 1} description`} placeholder="Short description (optional)" value={r.description} onChange={(v) => setResource(i, { description: v })} />
            </ListCard>
          ))}
          <AddButton onClick={() => edit({ resources: [...draft.resources, { kind: "link", title: "", description: "", url: "" }] })}>
            Add resource
          </AddButton>
        </Section>
      );
    case "contact":
      return (
        <>
          <Section title="Contact person">
            <div className="grid gap-4 md:grid-cols-3">
              <Input label="Contact name" value={draft.contactName} onChange={text("contactName")} />
              <Input label="Contact email" type="email" value={draft.contactEmail} onChange={text("contactEmail")} />
              <Input label="Contact phone" type="tel" value={draft.contactPhone} onChange={text("contactPhone")} />
            </div>
          </Section>
          <Section title="Place and schedule" hint="Copied to new students.">
            <div className="grid gap-4 md:grid-cols-2">
              <SelectField label="Location type" value={draft.locationType} options={LOCATIONS} onChange={(v) => edit({ locationType: v as LocationType })} />
              <Input label="Address" value={draft.address} onChange={text("address")} />
            </div>
            <TextArea label="Schedule" value={draft.schedule} onChange={text("schedule")} rows={3} />
          </Section>
        </>
      );
    case "first-day":
      return (
        <Section title="First day" hint="Copied to each new student, who can then get their own version.">
          <TextArea label="First day" value={draft.firstDayInfo} onChange={text("firstDayInfo")} rows={6} />
        </Section>
      );
    case "checklist":
      return (
        <Section title="Checklist" hint="Copied to each new student. You tick items off on the student's page.">
          {draft.checklist.length === 0 ? <p className="text-sm text-muted-foreground">No checklist items yet.</p> : null}
          {draft.checklist.map((c, i) => (
            <ListCard
              key={i}
              title={`Item ${i + 1}`}
              removeLabel={`Remove checklist item ${i + 1}`}
              onRemove={() => edit({ checklist: draft.checklist.filter((_, j) => j !== i) })}
            >
              <Input
                aria-label={`Checklist item ${i + 1} label`}
                placeholder="What needs to be done"
                value={c.label}
                onChange={(v) => edit({ checklist: draft.checklist.map((x, j) => (j === i ? { ...x, label: v } : x)) })}
              />
              <Input
                aria-label={`Checklist item ${i + 1} description`}
                placeholder="Details (optional)"
                value={c.description}
                onChange={(v) => edit({ checklist: draft.checklist.map((x, j) => (j === i ? { ...x, description: v } : x)) })}
              />
            </ListCard>
          ))}
          <AddButton onClick={() => edit({ checklist: [...draft.checklist, { label: "", description: "" }] })}>Add checklist item</AddButton>
        </Section>
      );
    case "faq":
      return (
        <>
          <Section title="FAQ">
            {draft.faq.length === 0 ? <p className="text-sm text-muted-foreground">No questions yet.</p> : null}
            {draft.faq.map((f, i) => (
              <ListCard key={i} title={`Question ${i + 1}`} removeLabel={`Remove FAQ ${i + 1}`} onRemove={() => edit({ faq: draft.faq.filter((_, j) => j !== i) })}>
                <Input
                  aria-label={`FAQ ${i + 1} question`}
                  placeholder="Question"
                  value={f.question}
                  onChange={(v) => edit({ faq: draft.faq.map((x, j) => (j === i ? { ...x, question: v } : x)) })}
                />
                <textarea
                  aria-label={`FAQ ${i + 1} answer`}
                  placeholder="Answer"
                  rows={3}
                  value={f.answer}
                  onChange={(e) => edit({ faq: draft.faq.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)) })}
                  className="w-full resize-y rounded-2xl border border-border bg-transparent px-3.5 py-2.5 text-base leading-6 outline-none placeholder:text-muted-foreground/60 focus:border-foreground/40 focus:ring-2 focus:ring-ring/40"
                />
              </ListCard>
            ))}
            <AddButton onClick={() => edit({ faq: [...draft.faq, { question: "", answer: "" }] })}>Add FAQ entry</AddButton>
          </Section>
          <Section title="Glossary">
            <TextArea label="Glossary" value={draft.glossary} onChange={text("glossary")} rows={5} />
          </Section>
        </>
      );
  }
}
