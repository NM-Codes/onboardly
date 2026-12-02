import type { OnboardingContent, OnboardingInfo, TemplateDto } from "../../shared/types";

/** Column order shared by `template` and `placements` (the info columns). */
export const INFO_COLUMNS = [
  "company_name", "company_info", "company_website", "resources",
  "contact_name", "contact_email", "contact_phone",
  "location_type", "address", "schedule",
  "supervisor_info", "preboarding_info", "first_day_info", "first_week_info", "ongoing_info",
  "glossary", "faq",
] as const;

export function infoToValues(i: OnboardingInfo): unknown[] {
  return [
    i.companyName, i.companyInfo, i.companyWebsite, JSON.stringify(i.resources),
    i.contactName, i.contactEmail, i.contactPhone,
    i.locationType, i.address, i.schedule,
    i.supervisorInfo, i.preboardingInfo, i.firstDayInfo, i.firstWeekInfo, i.ongoingInfo,
    i.glossary, JSON.stringify(i.faq),
  ];
}

export function rowToInfo(r: Record<string, unknown>): OnboardingInfo {
  return {
    companyName: r.company_name as string,
    companyInfo: r.company_info as string,
    companyWebsite: r.company_website as string,
    resources: JSON.parse(r.resources as string),
    contactName: r.contact_name as string,
    contactEmail: r.contact_email as string,
    contactPhone: r.contact_phone as string,
    locationType: r.location_type as OnboardingInfo["locationType"],
    address: r.address as string,
    schedule: r.schedule as string,
    supervisorInfo: r.supervisor_info as string,
    preboardingInfo: r.preboarding_info as string,
    firstDayInfo: r.first_day_info as string,
    firstWeekInfo: r.first_week_info as string,
    ongoingInfo: r.ongoing_info as string,
    glossary: r.glossary as string,
    faq: JSON.parse(r.faq as string),
  };
}

export async function getTemplate(db: D1Database): Promise<TemplateDto> {
  const [row, items] = await db.batch([
    db.prepare(`SELECT ${INFO_COLUMNS.join(", ")}, onboarding FROM template WHERE id = 1`),
    db.prepare("SELECT label, description FROM template_checklist_items ORDER BY position"),
  ]);
  const r = row!.results[0] as Record<string, unknown>;
  return {
    ...rowToInfo(r),
    checklist: items!.results as TemplateDto["checklist"],
    // Not part of INFO_COLUMNS: onboarding content is not copied to placements.
    onboarding: JSON.parse(r.onboarding as string) as OnboardingContent,
  };
}

/** Replaces the whole template atomically (one batch = one transaction in D1). */
export async function saveTemplate(db: D1Database, t: TemplateDto): Promise<TemplateDto> {
  const set = INFO_COLUMNS.map((c) => `${c} = ?`).join(", ");
  await db.batch([
    db.prepare(`UPDATE template SET ${set}, onboarding = ? WHERE id = 1`).bind(...infoToValues(t), JSON.stringify(t.onboarding)),
    db.prepare("DELETE FROM template_checklist_items"),
    ...t.checklist.map((c, position) =>
      db
        .prepare("INSERT INTO template_checklist_items (label, description, position) VALUES (?, ?, ?)")
        .bind(c.label, c.description, position),
    ),
  ]);
  return getTemplate(db);
}
