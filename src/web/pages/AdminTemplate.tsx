import type { LocationType, ResourceLink, TemplateDto } from "@shared/types";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { useEffect, useRef, useState } from "react";
import { ApiError, getTemplate, putTemplate } from "../api";
import { Button } from "@/components/motion/button/base";
import { type ButtonState, StatefulButton } from "@/components/motion/button/stateful";
import { Input } from "@/components/motion/input";
import { AddButton, ListCard, Section, SelectField, TextArea } from "../components/form";

const LOCATIONS: { value: LocationType; label: string }[] = [
  { value: "onsite", label: "On-site" },
  { value: "hybrid", label: "Hybrid" },
  { value: "remote", label: "Remote" },
];
const RESOURCE_KINDS = [
  { value: "link", label: "Link" },
  { value: "document", label: "Document" },
];

const errorMessage = (e: unknown) =>
  e instanceof ApiError ? e.message : "Something went wrong. Please try again.";

type Load = { status: "loading" } | { status: "error"; message: string } | { status: "ready" };

export function AdminTemplate() {
  useDocumentTitle("Template – Onboardly");
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [draft, setDraft] = useState<TemplateDto | null>(null);
  const [saveState, setSaveState] = useState<ButtonState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const fetchTemplate = () => {
    setLoad({ status: "loading" });
    getTemplate().then(
      (t) => {
        setDraft(t);
        setLoad({ status: "ready" });
      },
      (e) => setLoad({ status: "error", message: errorMessage(e) }),
    );
  };

  useEffect(() => {
    fetchTemplate();
    return () => clearTimeout(resetTimer.current);
  }, []);

  if (load.status === "loading") {
    return (
      <p role="status" className="text-muted-foreground">
        Loading template…
      </p>
    );
  }
  if (load.status === "error" || !draft) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
          {load.status === "error" ? load.message : "The template could not be loaded."}
        </p>
        <Button type="button" variant="outline" onClick={fetchTemplate}>
          Try again
        </Button>
      </div>
    );
  }

  /** Any edit clears the "saved" confirmation and a stale error. */
  const edit = (patch: Partial<TemplateDto>) => {
    setDraft({ ...draft, ...patch });
    setSavedAt(false);
    setSaveError(null);
  };
  const text = <K extends keyof TemplateDto>(key: K) => (value: string) => edit({ [key]: value } as Partial<TemplateDto>);

  const setResource = (i: number, patch: Partial<ResourceLink>) =>
    edit({ resources: draft.resources.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || saveState === "loading") return;
    clearTimeout(resetTimer.current);
    setSaveState("loading");
    setSaveError(null);
    try {
      setDraft(await putTemplate(draft));
      setSaveState("success");
      setSavedAt(true);
    } catch (err) {
      setSaveState("error");
      setSaveError(errorMessage(err));
    }
    resetTimer.current = setTimeout(() => setSaveState("idle"), 1800);
  }

  return (
    <form onSubmit={save} noValidate className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Onboarding template</h1>
        <p className="mt-1 text-muted-foreground">
          This is copied to every new student. Changing it later does not change students who already exist.
        </p>
      </div>

      <Section title="Company">
        <Input label="Company name" value={draft.companyName} onChange={text("companyName")} />
        <TextArea label="About the company" value={draft.companyInfo} onChange={text("companyInfo")} />
        <Input label="Company website" type="url" placeholder="https://" value={draft.companyWebsite} onChange={text("companyWebsite")} />
      </Section>

      <Section title="Links and documents" hint="Shown to the student under “About the company”. Only http(s) links are accepted.">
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

      <Section title="Contact person">
        <div className="grid gap-4 md:grid-cols-3">
          <Input label="Contact name" value={draft.contactName} onChange={text("contactName")} />
          <Input label="Contact email" type="email" value={draft.contactEmail} onChange={text("contactEmail")} />
          <Input label="Contact phone" type="tel" value={draft.contactPhone} onChange={text("contactPhone")} />
        </div>
      </Section>

      <Section title="Place and schedule">
        <div className="grid gap-4 md:grid-cols-2">
          <SelectField label="Location type" value={draft.locationType} options={LOCATIONS} onChange={(v) => edit({ locationType: v as LocationType })} />
          <Input label="Address" value={draft.address} onChange={text("address")} />
        </div>
        <TextArea label="Schedule" value={draft.schedule} onChange={text("schedule")} rows={3} />
      </Section>

      <Section title="The four phases" hint="Free text, shown to the student phase by phase.">
        <TextArea label="Supervisor information" value={draft.supervisorInfo} onChange={text("supervisorInfo")} />
        <TextArea label="Preboarding (phase 1)" value={draft.preboardingInfo} onChange={text("preboardingInfo")} />
        <TextArea label="First day (phase 2)" value={draft.firstDayInfo} onChange={text("firstDayInfo")} />
        <TextArea label="First week (phase 3)" value={draft.firstWeekInfo} onChange={text("firstWeekInfo")} />
        <TextArea label="During the placement and wrap-up (phase 4)" value={draft.ongoingInfo} onChange={text("ongoingInfo")} />
      </Section>

      <Section title="Checklist" hint="Copied to each student. Handlers tick items off as they are done.">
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

      <Section title="FAQ">
        {draft.faq.length === 0 ? <p className="text-sm text-muted-foreground">No questions yet.</p> : null}
        {draft.faq.map((f, i) => (
          <ListCard
            key={i}
            title={`Question ${i + 1}`}
            removeLabel={`Remove FAQ ${i + 1}`}
            onRemove={() => edit({ faq: draft.faq.filter((_, j) => j !== i) })}
          >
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

      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-4 border-t border-border bg-background/95 px-4 py-4 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
        <StatefulButton type="submit" state={saveState} loadingText="Saving" successText="Saved" errorText="Failed">
          Save template
        </StatefulButton>
        {savedAt ? (
          <p role="status" className="text-sm text-brand">
            Template saved.
          </p>
        ) : null}
        {saveError ? (
          <p role="alert" className="text-sm text-destructive">
            {saveError}
          </p>
        ) : null}
      </div>
    </form>
  );
}
