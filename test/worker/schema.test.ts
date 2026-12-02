import { env } from "cloudflare:workers";
import { expect, it } from "vitest";

const placement = (tokenHash: string, start = "2026-01-12", end = "2026-03-20") =>
  env.DB.prepare(
    `INSERT INTO placements (student_name, student_email, start_date, end_date, token_hash)
     VALUES ('Test', 't@example.com', ?, ?, ?)`,
  ).bind(start, end, tokenHash);

it("migrationen skapar mallraden med id=1", async () => {
  const row = await env.DB.prepare("SELECT id, location_type FROM template").first();
  expect(row).toEqual({ id: 1, location_type: "onsite" });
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
    env.DB.prepare("UPDATE template SET location_type = 'moon' WHERE id = 1").run(),
  ).rejects.toThrow();
});
