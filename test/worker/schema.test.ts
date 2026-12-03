import { env } from "cloudflare:workers";
import { expect, it } from "vitest";

const placement = (tokenHash: string, start = "2026-01-12", end = "2026-03-20") =>
  env.DB.prepare(
    `INSERT INTO placements (student_name, student_email, start_date, end_date, token_hash)
     VALUES ('Test', 't@example.com', ?, ?, ?)`,
  ).bind(start, end, tokenHash);

it("migrationen skapar mallraden för arbetsyta 1", async () => {
  const row = await env.DB.prepare("SELECT workspace_id, location_type FROM template").first();
  expect(row).toEqual({ workspace_id: 1, location_type: "onsite" });
});

it("att ta bort en placering raderar dess checklistepunkter", async () => {
  const res = await placement("hash-cascade").run();
  const id = res.meta.last_row_id;
  await env.DB.prepare(
    "INSERT INTO checklist_items (placement_id, label, position) VALUES (?, 'Punkt', 0)",
  ).bind(id).run();

  await env.DB.prepare("DELETE FROM placements WHERE id = ?").bind(id).run();

  const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM checklist_items WHERE placement_id = ?")
    .bind(id).first<{ n: number }>();
  expect(left?.n).toBe(0);
});

it("två placeringar med samma token_hash ger fel", async () => {
  await placement("hash-dup").run();
  await expect(placement("hash-dup").run()).rejects.toThrow();
});

it("slutdatum före startdatum avvisas av CHECK", async () => {
  await expect(placement("hash-dates", "2026-03-20", "2026-01-12").run()).rejects.toThrow();
});

it("ogiltig location_type avvisas av CHECK", async () => {
  await expect(
    env.DB.prepare("UPDATE template SET location_type = 'moon' WHERE workspace_id = 1").run(),
  ).rejects.toThrow();
});

it("template.onboarding har defaultvärdet {\"categories\":[]}", async () => {
  const row = await env.DB.prepare("SELECT onboarding FROM template WHERE workspace_id = 1").first<{ onboarding: string }>();
  expect(row?.onboarding).toBe('{"categories":[]}');
});

it("placements.student_notes har defaultvärdet tom sträng", async () => {
  const res = await placement("hash-notes").run();
  const row = await env.DB.prepare("SELECT student_notes FROM placements WHERE id = ?")
    .bind(res.meta.last_row_id).first<{ student_notes: string }>();
  expect(row?.student_notes).toBe("");
});

it("att ta bort en placering raderar dess svar och avklarade steg", async () => {
  const id = (await placement("hash-progress-cascade").run()).meta.last_row_id;
  await env.DB.prepare(
    "INSERT INTO step_answers (placement_id, question_id, value, updated_at) VALUES (?, 'q1', '{}', '2026-01-12')",
  ).bind(id).run();
  await env.DB.prepare(
    "INSERT INTO step_completions (placement_id, step_id, completed_at) VALUES (?, 's1', '2026-01-12')",
  ).bind(id).run();

  await env.DB.prepare("DELETE FROM placements WHERE id = ?").bind(id).run();

  const answers = await env.DB.prepare("SELECT COUNT(*) AS n FROM step_answers WHERE placement_id = ?")
    .bind(id).first<{ n: number }>();
  const completions = await env.DB.prepare("SELECT COUNT(*) AS n FROM step_completions WHERE placement_id = ?")
    .bind(id).first<{ n: number }>();
  expect(answers?.n).toBe(0);
  expect(completions?.n).toBe(0);
});

it("två svar på samma (placement_id, question_id) ger fel", async () => {
  const id = (await placement("hash-answer-pk").run()).meta.last_row_id;
  const insert = () =>
    env.DB.prepare(
      "INSERT INTO step_answers (placement_id, question_id, value, updated_at) VALUES (?, 'q1', '{}', '2026-01-12')",
    ).bind(id).run();
  await insert();
  await expect(insert()).rejects.toThrow();
});

it("workspace 1 exists as owner", async () => {
  const row = await env.DB.prepare("SELECT id, kind, name FROM workspaces WHERE id = 1").first();
  expect(row).toEqual({ id: 1, kind: "owner", name: "My workspace" });
});

it("template row belongs to workspace 1", async () => {
  const row = await env.DB.prepare("SELECT workspace_id FROM template").first();
  expect(row).toEqual({ workspace_id: 1 });
});

it("placements and template_checklist_items have a workspace_id column", async () => {
  for (const table of ["placements", "template_checklist_items"]) {
    const cols = await env.DB.prepare(`SELECT name FROM pragma_table_info('${table}')`).all<{ name: string }>();
    expect(cols.results.map((c) => c.name)).toContain("workspace_id");
  }
});

const count = async (sql: string, ...args: unknown[]) =>
  (await env.DB.prepare(sql).bind(...args).first<{ n: number }>())!.n;

async function seedWorkspace(): Promise<number> {
  const ws = (await env.DB.prepare("INSERT INTO workspaces (kind, name) VALUES ('demo', 'Demo')").run()).meta.last_row_id;
  await env.DB.prepare("INSERT INTO template (workspace_id) VALUES (?)").bind(ws).run();
  await env.DB.prepare(
    "INSERT INTO template_checklist_items (label, position, workspace_id) VALUES ('T', 0, ?)",
  ).bind(ws).run();
  const pid = (
    await env.DB.prepare(
      `INSERT INTO placements (student_name, start_date, end_date, token_hash, workspace_id)
       VALUES ('S', '2026-01-12', '2026-03-20', ?, ?)`,
    ).bind(`hash-ws-${ws}`, ws).run()
  ).meta.last_row_id;
  await env.DB.prepare("INSERT INTO checklist_items (placement_id, label, position) VALUES (?, 'C', 0)").bind(pid).run();
  await env.DB.prepare(
    "INSERT INTO step_answers (placement_id, question_id, value, updated_at) VALUES (?, 'q1', '{}', '2026-01-12')",
  ).bind(pid).run();
  await env.DB.prepare(
    "INSERT INTO step_completions (placement_id, step_id, completed_at) VALUES (?, 's1', '2026-01-12')",
  ).bind(pid).run();
  const uid = (
    await env.DB.prepare("INSERT INTO users (username, password_hash, workspace_id) VALUES (?, 'h', ?)")
      .bind(`user-${ws}`, ws).run()
  ).meta.last_row_id;
  await env.DB.prepare(
    "INSERT INTO sessions (id_hash, workspace_id, user_id, expires_at) VALUES (?, ?, ?, '2999-01-01')",
  ).bind(`sess-${ws}`, ws, uid).run();
  return ws;
}

it("deleting a workspace cascades to its template, template checklist, placements, checklist_items, step_answers, step_completions, users and sessions", async () => {
  const ws = await seedWorkspace();
  await env.DB.prepare("DELETE FROM workspaces WHERE id = ?").bind(ws).run();

  expect(await count("SELECT COUNT(*) AS n FROM template WHERE workspace_id = ?", ws)).toBe(0);
  expect(await count("SELECT COUNT(*) AS n FROM template_checklist_items WHERE workspace_id = ?", ws)).toBe(0);
  expect(await count("SELECT COUNT(*) AS n FROM placements WHERE workspace_id = ?", ws)).toBe(0);
  expect(await count("SELECT COUNT(*) AS n FROM users WHERE workspace_id = ?", ws)).toBe(0);
  expect(await count("SELECT COUNT(*) AS n FROM sessions WHERE workspace_id = ?", ws)).toBe(0);
  // Grandchildren are keyed by placement, so the whole tables must hold no orphans.
  expect(await count("SELECT COUNT(*) AS n FROM checklist_items WHERE placement_id NOT IN (SELECT id FROM placements)")).toBe(0);
  expect(await count("SELECT COUNT(*) AS n FROM step_answers WHERE placement_id NOT IN (SELECT id FROM placements)")).toBe(0);
  expect(await count("SELECT COUNT(*) AS n FROM step_completions WHERE placement_id NOT IN (SELECT id FROM placements)")).toBe(0);
});

it("deleting a demo workspace leaves workspace 1 untouched", async () => {
  // Workspace 1 gets the same kind of data as the demo one.
  const pid1 = (
    await env.DB.prepare(
      `INSERT INTO placements (student_name, start_date, end_date, token_hash, workspace_id)
       VALUES ('Owner student', '2026-01-12', '2026-03-20', 'hash-ws-1-keep', 1)`,
    ).run()
  ).meta.last_row_id;
  await env.DB.prepare("INSERT INTO checklist_items (placement_id, label, position) VALUES (?, 'C', 0)").bind(pid1).run();
  const uid1 = (
    await env.DB.prepare("INSERT INTO users (username, password_hash, workspace_id) VALUES ('owner-keep', 'h', 1)").run()
  ).meta.last_row_id;
  await env.DB.prepare(
    "INSERT INTO sessions (id_hash, workspace_id, user_id, expires_at) VALUES ('sess-ws-1-keep', 1, ?, '2999-01-01')",
  ).bind(uid1).run();

  const ws = await seedWorkspace();
  await env.DB.prepare("DELETE FROM workspaces WHERE id = ?").bind(ws).run();

  expect(await count("SELECT COUNT(*) AS n FROM workspaces WHERE id = 1")).toBe(1);
  expect(await count("SELECT COUNT(*) AS n FROM template WHERE workspace_id = 1")).toBe(1);
  expect(await count("SELECT COUNT(*) AS n FROM placements WHERE id = ? AND workspace_id = 1", pid1)).toBe(1);
  expect(await count("SELECT COUNT(*) AS n FROM checklist_items WHERE placement_id = ?", pid1)).toBe(1);
  expect(await count("SELECT COUNT(*) AS n FROM users WHERE id = ? AND workspace_id = 1", uid1)).toBe(1);
  expect(await count("SELECT COUNT(*) AS n FROM sessions WHERE id_hash = 'sess-ws-1-keep'")).toBe(1);
});
