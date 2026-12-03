import type { ChecklistItem, OnboardingInfo, PlacementDto, PlacementInput, TemplateDto } from "../../shared/types";
import { flattenStepIds } from "../../shared/steps";
import { generateToken, hashToken } from "../token";
import { getCompletedStepsByPlacement } from "./progress";
import { getTemplate, INFO_COLUMNS, infoToValues, rowToInfo } from "./template";

const INPUT_COLUMNS = ["student_name", "student_email", "start_date", "end_date", "project", "learning_goals", "student_info", "school", "programme"] as const;
const ALL_COLUMNS = [...INFO_COLUMNS, ...INPUT_COLUMNS];
const SELECT = `SELECT id, link_revoked_at, ${ALL_COLUMNS.join(", ")} FROM placements`;
/** Child rows are only reachable through a placement of the caller's workspace. */
const OWNED = "placement_id IN (SELECT id FROM placements WHERE workspace_id = ?)";

type Row = Record<string, unknown>;

const inputToValues = (i: PlacementInput): unknown[] => [
  i.studentName, i.studentEmail, i.startDate, i.endDate, i.project, i.learningGoals, i.studentInfo, i.school, i.programme,
];

const toItem = (r: Row): ChecklistItem => ({
  id: r.id as number,
  label: r.label as string,
  description: r.description as string,
  position: r.position as number,
  doneAt: (r.done_at as string | null) ?? null,
  doneBy: (r.done_by as string | null) ?? null,
});

function toPlacement(r: Row, checklist: ChecklistItem[], stepsDone: number, stepsTotal: number): PlacementDto {
  return {
    ...rowToInfo(r),
    studentName: r.student_name as string,
    studentEmail: r.student_email as string,
    startDate: r.start_date as string,
    endDate: r.end_date as string,
    project: r.project as string,
    learningGoals: r.learning_goals as string,
    studentInfo: r.student_info as string,
    school: r.school as string,
    programme: r.programme as string,
    id: r.id as number,
    linkRevokedAt: (r.link_revoked_at as string | null) ?? null,
    checklist,
    stepsDone,
    stepsTotal,
  };
}

const ITEM_SELECT = "SELECT id, placement_id, label, description, position, done_at, done_by FROM checklist_items";

/** Done steps are counted against the current template: steps that were removed from it do not count. */
const countDone = (stepIds: ReadonlySet<string>, done: string[] | undefined) => (done ?? []).filter((id) => stepIds.has(id)).length;

export async function listPlacements(db: D1Database, workspaceId: number): Promise<PlacementDto[]> {
  const [template, completed] = await Promise.all([getTemplate(db, workspaceId), getCompletedStepsByPlacement(db, workspaceId)]);
  const stepIds = flattenStepIds(template.onboarding);
  const stepSet = new Set(stepIds);
  const [placements, items] = await db.batch([
    db.prepare(`${SELECT} WHERE workspace_id = ? ORDER BY start_date DESC, id DESC`).bind(workspaceId),
    db.prepare(`${ITEM_SELECT} WHERE ${OWNED} ORDER BY placement_id, position`).bind(workspaceId),
  ]);
  const byPlacement = new Map<number, ChecklistItem[]>();
  for (const r of items!.results as Row[]) {
    const list = byPlacement.get(r.placement_id as number) ?? [];
    list.push(toItem(r));
    byPlacement.set(r.placement_id as number, list);
  }
  return (placements!.results as Row[]).map((r) => {
    const id = r.id as number;
    return toPlacement(r, byPlacement.get(id) ?? [], countDone(stepSet, completed.get(id)), stepIds.length);
  });
}

export async function getPlacement(db: D1Database, workspaceId: number, id: number): Promise<PlacementDto | null> {
  const [p, items, done, template] = await Promise.all([
    db.prepare(`${SELECT} WHERE id = ? AND workspace_id = ?`).bind(id, workspaceId).all<Row>(),
    db.prepare(`${ITEM_SELECT} WHERE placement_id = ? AND ${OWNED} ORDER BY position`).bind(id, workspaceId).all<Row>(),
    db.prepare(`SELECT step_id FROM step_completions WHERE placement_id = ? AND ${OWNED}`).bind(id, workspaceId).all<{ step_id: string }>(),
    getTemplate(db, workspaceId),
  ]);
  const row = p.results[0];
  if (!row) return null;
  const stepIds = flattenStepIds(template.onboarding);
  const stepSet = new Set(stepIds);
  return toPlacement(row, items.results.map(toItem), countDone(stepSet, done.results.map((r) => r.step_id)), stepIds.length);
}

/** INSERT of a placement (template info copied in) plus its checklist items, identified by `tokenHash`. */
export function insertPlacementStatements(
  db: D1Database,
  workspaceId: number,
  template: TemplateDto,
  input: PlacementInput,
  tokenHash: string,
): D1PreparedStatement[] {
  const cols = [...ALL_COLUMNS, "token_hash", "workspace_id"];
  return [
    db
      .prepare(`INSERT INTO placements (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`)
      .bind(...infoToValues(template), ...inputToValues(input), tokenHash, workspaceId),
    ...template.checklist.map((c, position) =>
      db
        .prepare(
          `INSERT INTO checklist_items (placement_id, label, description, position)
           VALUES ((SELECT id FROM placements WHERE token_hash = ?), ?, ?, ?)`,
        )
        .bind(tokenHash, c.label, c.description, position),
    ),
  ];
}

/** Copies the current template (fields + checklist) into a new placement, in one batch. */
export async function createPlacement(
  db: D1Database,
  workspaceId: number,
  input: PlacementInput,
): Promise<{ placement: PlacementDto; token: string }> {
  const template = await getTemplate(db, workspaceId);
  const token = generateToken();
  const tokenHash = await hashToken(token);

  await db.batch(insertPlacementStatements(db, workspaceId, template, input, tokenHash));

  const row = await db.prepare("SELECT id FROM placements WHERE token_hash = ?").bind(tokenHash).first<{ id: number }>();
  return { placement: (await getPlacement(db, workspaceId, row!.id))!, token };
}

/** Saves a full, already merged and validated placement (info + input fields). */
export async function updatePlacement(
  db: D1Database,
  workspaceId: number,
  id: number,
  merged: OnboardingInfo & PlacementInput,
): Promise<PlacementDto | null> {
  const set = ALL_COLUMNS.map((c) => `${c} = ?`).join(", ");
  const res = await db
    .prepare(`UPDATE placements SET ${set} WHERE id = ? AND workspace_id = ?`)
    .bind(...infoToValues(merged), ...inputToValues(merged), id, workspaceId)
    .run();
  return res.meta.changes === 0 ? null : getPlacement(db, workspaceId, id);
}

export async function deletePlacement(db: D1Database, workspaceId: number, id: number): Promise<boolean> {
  const res = await db.prepare("DELETE FROM placements WHERE id = ? AND workspace_id = ?").bind(id, workspaceId).run();
  return res.meta.changes > 0;
}

/** New token: the old hash is overwritten, so the old link stops working immediately. Also re-enables a revoked link. */
export async function regenerateToken(db: D1Database, workspaceId: number, id: number): Promise<string | null> {
  const token = generateToken();
  const res = await db
    .prepare("UPDATE placements SET token_hash = ?, link_revoked_at = NULL WHERE id = ? AND workspace_id = ?")
    .bind(await hashToken(token), id, workspaceId)
    .run();
  return res.meta.changes === 0 ? null : token;
}

export async function revokeLink(db: D1Database, workspaceId: number, id: number): Promise<boolean> {
  const res = await db
    .prepare("UPDATE placements SET link_revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND workspace_id = ?")
    .bind(id, workspaceId)
    .run();
  return res.meta.changes > 0;
}

export async function addChecklistItem(
  db: D1Database,
  workspaceId: number,
  placementId: number,
  item: { label: string; description: string },
): Promise<ChecklistItem | null> {
  const res = await db
    .prepare(
      `INSERT INTO checklist_items (placement_id, label, description, position)
       SELECT id, ?, ?, (SELECT COALESCE(MAX(position) + 1, 0) FROM checklist_items WHERE placement_id = ?)
       FROM placements WHERE id = ? AND workspace_id = ?`,
    )
    .bind(item.label, item.description, placementId, placementId, workspaceId)
    .run();
  if (res.meta.changes === 0) return null;
  const row = await db.prepare(`${ITEM_SELECT} WHERE id = ?`).bind(res.meta.last_row_id).first<Row>();
  return toItem(row!);
}

export async function updateChecklistItem(
  db: D1Database,
  workspaceId: number,
  placementId: number,
  itemId: number,
  patch: { label?: string; description?: string; done?: boolean },
  doneBy: string,
): Promise<ChecklistItem | null> {
  const where = "WHERE id = ? AND placement_id = ? AND placement_id IN (SELECT id FROM placements WHERE workspace_id = ?)";
  const current = await db.prepare(`${ITEM_SELECT} ${where}`).bind(itemId, placementId, workspaceId).first<Row>();
  if (!current) return null;

  const sets: string[] = [];
  const values: unknown[] = [];
  if (patch.label !== undefined) { sets.push("label = ?"); values.push(patch.label); }
  if (patch.description !== undefined) { sets.push("description = ?"); values.push(patch.description); }
  if (patch.done === true && current.done_at === null) {
    sets.push("done_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')", "done_by = ?");
    values.push(doneBy);
  } else if (patch.done === false) {
    sets.push("done_at = NULL", "done_by = NULL");
  }
  if (sets.length > 0) {
    await db.prepare(`UPDATE checklist_items SET ${sets.join(", ")} ${where}`).bind(...values, itemId, placementId, workspaceId).run();
  }
  return toItem((await db.prepare(`${ITEM_SELECT} ${where}`).bind(itemId, placementId, workspaceId).first<Row>())!);
}

export async function deleteChecklistItem(db: D1Database, workspaceId: number, placementId: number, itemId: number): Promise<boolean> {
  const res = await db
    .prepare(`DELETE FROM checklist_items WHERE id = ? AND placement_id = ? AND ${OWNED}`)
    .bind(itemId, placementId, workspaceId)
    .run();
  return res.meta.changes > 0;
}

/** Workspace that owns a placement (student side: the token already identified the placement). */
export async function getPlacementWorkspaceId(db: D1Database, placementId: number): Promise<number | null> {
  const r = await db.prepare("SELECT workspace_id FROM placements WHERE id = ?").bind(placementId).first<{ workspace_id: number | null }>();
  return r?.workspace_id ?? null;
}
