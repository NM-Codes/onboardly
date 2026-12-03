import type { OnboardingContent, OnboardingInfo, TemplateDto } from "../../shared/types";

/** Column order shared by `template` and `placements` (the info columns). */
export const INFO_COLUMNS = [
  "company_name", "company_info", "company_website", "resources",
  "contact_name", "contact_email", "contact_phone",
  "location_type", "address", "schedule",
  "first_day_info",
  "glossary", "faq",
] as const;

export function infoToValues(i: OnboardingInfo): unknown[] {
  return [
    i.companyName, i.companyInfo, i.companyWebsite, JSON.stringify(i.resources),
    i.contactName, i.contactEmail, i.contactPhone,
    i.locationType, i.address, i.schedule,
    i.firstDayInfo,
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
    firstDayInfo: r.first_day_info as string,
    glossary: r.glossary as string,
    faq: JSON.parse(r.faq as string),
  };
}

/** Null when the workspace has no template row (e.g. a demo workspace deleted by the cleanup cron meanwhile). */
export async function getTemplateOrNull(db: D1Database, workspaceId: number): Promise<TemplateDto | null> {
  const [row, items] = await db.batch([
    db.prepare(`SELECT ${INFO_COLUMNS.join(", ")}, onboarding FROM template WHERE workspace_id = ?`).bind(workspaceId),
    db.prepare("SELECT label, description FROM template_checklist_items WHERE workspace_id = ? ORDER BY position").bind(workspaceId),
  ]);
  const r = row!.results[0] as Record<string, unknown> | undefined;
  if (!r) return null;
  return {
    ...rowToInfo(r),
    checklist: items!.results as TemplateDto["checklist"],
    // Not part of INFO_COLUMNS: onboarding content is not copied to placements.
    onboarding: JSON.parse(r.onboarding as string) as OnboardingContent,
  };
}

/** Throws for a workspace without a template row (admin paths: the workspace always has one). */
export async function getTemplate(db: D1Database, workspaceId: number): Promise<TemplateDto> {
  const t = await getTemplateOrNull(db, workspaceId);
  if (!t) throw new Error(`workspace ${workspaceId} has no template`);
  return t;
}

/** The statements that replace a workspace's whole template (shared by saveTemplate and createTemplate). */
function replaceTemplateStatements(db: D1Database, workspaceId: number, t: TemplateDto): D1PreparedStatement[] {
  const set = INFO_COLUMNS.map((c) => `${c} = ?`).join(", ");
  return [
    db.prepare(`UPDATE template SET ${set}, onboarding = ? WHERE workspace_id = ?`).bind(...infoToValues(t), JSON.stringify(t.onboarding), workspaceId),
    db.prepare("DELETE FROM template_checklist_items WHERE workspace_id = ?").bind(workspaceId),
    ...t.checklist.map((c, position) =>
      db
        .prepare("INSERT INTO template_checklist_items (workspace_id, label, description, position) VALUES (?, ?, ?, ?)")
        .bind(workspaceId, c.label, c.description, position),
    ),
  ];
}

/** Replaces the whole template atomically (one batch = one transaction in D1). */
export async function saveTemplate(db: D1Database, workspaceId: number, t: TemplateDto): Promise<TemplateDto> {
  await db.batch(replaceTemplateStatements(db, workspaceId, t));
  return getTemplate(db, workspaceId);
}

/**
 * Creates a workspace's template row and fills it, in ONE batch (one D1 query).
 * `getTemplate` throws for a workspace without a row.
 */
export async function createTemplate(db: D1Database, workspaceId: number, t: TemplateDto): Promise<void> {
  await db.batch([
    db.prepare("INSERT INTO template (workspace_id) VALUES (?)").bind(workspaceId),
    ...replaceTemplateStatements(db, workspaceId, t),
  ]);
}
