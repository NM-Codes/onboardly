import type { StudentViewDto } from "@shared/types";
import { ExternalLink as ExternalIcon, FileText, Link2 } from "lucide-react";
import { BouncyAccordion } from "@/components/motion/bouncy-accordion";
import { safeHttpUrl } from "../../lib/url";
import { ExternalLink, FreeText, PageHeader, Section } from "./parts";

/** "Reference": company info, links and documents, FAQ and glossary from the template. Always open. */
export function ReferenceView({ company }: { company: StudentViewDto["company"] }) {
  const website = company.website ? safeHttpUrl(company.website) : null;
  const hasAbout = Boolean(company.info || company.website);
  const empty = !hasAbout && company.resources.length === 0 && company.faq.length === 0 && !company.glossary;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Reference" subtitle="Look things up whenever you need to." />
      {empty ? <p className="text-muted-foreground">Nothing here yet.</p> : null}

      {hasAbout ? (
        <Section title={company.name ? `About ${company.name}` : "About the company"}>
          {company.info ? <FreeText>{company.info}</FreeText> : null}
          {website ? (
            <p>
              <ExternalLink
                href={website}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Visit {new URL(website).host}
                <ExternalIcon aria-hidden className="size-4" />
              </ExternalLink>
            </p>
          ) : company.website ? (
            <p className="break-all">Website: {company.website}</p>
          ) : null}
        </Section>
      ) : null}

      {company.resources.length > 0 ? (
        <Section title="Links and documents">
          <ul className="grid gap-3 sm:grid-cols-2">
            {company.resources.map((r, i) => {
              const href = safeHttpUrl(r.url);
              const Icon = r.kind === "document" ? FileText : Link2;
              return (
                <li key={i} className="flex min-w-0 gap-3 rounded-xl border border-border bg-background/60 p-4">
                  <Icon aria-hidden className="mt-1 size-5 shrink-0 text-brand" />
                  <div className="min-w-0">
                    <span className="sr-only">{r.kind === "document" ? "Document: " : "Link: "}</span>
                    {href ? <ExternalLink href={href}>{r.title}</ExternalLink> : <span className="font-medium">{r.title}</span>}
                    {r.description ? <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{r.description}</p> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      ) : null}

      {company.faq.length > 0 ? (
        <Section title="FAQ">
          <BouncyAccordion
            items={company.faq.map((f, i) => ({ id: String(i), title: f.question, description: <FreeText>{f.answer}</FreeText> }))}
            classNames={{ title: "whitespace-normal break-words text-left" }}
          />
        </Section>
      ) : null}

      {company.glossary ? (
        <Section title="Glossary">
          <FreeText>{company.glossary}</FreeText>
        </Section>
      ) : null}
    </div>
  );
}
