import { describe, expect, it } from "vitest";
import seedSql from "../../seed/dev-chas-academy.sql?raw";
import sampleJson from "../../seed/onboarding-sample.json?raw";
import { sampleOnboarding, sampleTemplate } from "../../src/worker/demo/sample";
import { validateOnboarding } from "../../src/worker/onboardingValidation";

/** The JSON between `SET onboarding = '` and `' WHERE workspace_id = 1` in the dev seed. */
function seededOnboarding(): unknown {
  const m = seedSql.match(/SET onboarding = '([\s\S]*?)'\s*WHERE workspace_id = 1;/);
  if (!m?.[1]) throw new Error("the dev seed does not set template.onboarding");
  // SQL doubles single quotes inside a string literal.
  return JSON.parse(m[1].replaceAll("''", "'"));
}

describe("dev seed onboarding", () => {
  it("is the same content as seed/onboarding-sample.json", () => {
    expect(seededOnboarding()).toEqual(JSON.parse(sampleJson));
  });

  it("passes the server's validation, with 4 categories, 8 steps and every question type", () => {
    const result = validateOnboarding(seededOnboarding());
    if (typeof result === "string") throw new Error(result);
    expect(result.categories).toHaveLength(4);
    const steps = result.categories.flatMap((c) => c.steps);
    expect(steps).toHaveLength(8);
    const types = new Set(steps.flatMap((s) => s.questions.map((q) => q.type)));
    expect([...types].sort()).toEqual(["choice", "match", "order", "text"]);
  });
});

/** Evaluates `'text' || char(10) || 'more'` (the only SQL expression forms the seed uses) starting after `col = `. */
function seededString(col: string): string {
  const start = seedSql.search(new RegExp(`^\\s*(SET\\s+)?${col}\\s*=\\s*`, "m"));
  if (start === -1) throw new Error(`seed does not set ${col}`);
  let i = seedSql.indexOf("=", start) + 1;
  let out = "";
  for (;;) {
    while (/\s/.test(seedSql[i] ?? "")) i++;
    if (seedSql[i] === "'") {
      let j = i + 1;
      let lit = "";
      for (;;) {
        if (seedSql[j] === "'" && seedSql[j + 1] === "'") { lit += "'"; j += 2; }
        else if (seedSql[j] === "'") break;
        else lit += seedSql[j++];
      }
      out += lit;
      i = j + 1;
    } else if (seedSql.startsWith("char(10)", i)) {
      out += "\n";
      i += "char(10)".length;
    } else throw new Error(`unexpected SQL near ${seedSql.slice(i, i + 20)}`);
    while (/\s/.test(seedSql[i] ?? "")) i++;
    if (seedSql.startsWith("||", i)) i += 2;
    else return out;
  }
}

describe("seed SQL company/template values equal sample.ts", () => {
  it("company, contact, schedule, glossary and first-day text", () => {
    const t = sampleTemplate;
    expect(seededString("company_name")).toBe(t.companyName);
    expect(seededString("company_website")).toBe(t.companyWebsite);
    expect(seededString("company_info")).toBe(t.companyInfo);
    expect(seededString("contact_name")).toBe(t.contactName);
    expect(seededString("contact_email")).toBe(t.contactEmail);
    expect(seededString("contact_phone")).toBe(t.contactPhone);
    expect(seededString("location_type")).toBe(t.locationType);
    expect(seededString("address")).toBe(t.address);
    expect(seededString("schedule")).toBe(t.schedule);
    expect(seededString("first_day_info")).toBe(t.firstDayInfo);
    expect(seededString("glossary")).toBe(t.glossary);
  });

  it("links/documents and FAQ", () => {
    expect(JSON.parse(seededString("resources"))).toEqual(sampleTemplate.resources);
    expect(JSON.parse(seededString("faq"))).toEqual(sampleTemplate.faq);
  });

  it("checklist items", () => {
    const rows = [...seedSql.matchAll(/^\s*\(1, '((?:[^']|'')*)', '((?:[^']|'')*)', (\d+)\)[,;]/gm)];
    const items = rows
      .sort((a, b) => Number(a[3]) - Number(b[3]))
      .map((m) => ({ label: m[1]!.replaceAll("''", "'"), description: m[2]!.replaceAll("''", "'") }));
    expect(items).toEqual(sampleTemplate.checklist);
  });

  it("onboarding is the JSON sample", () => {
    expect(sampleOnboarding).toEqual(JSON.parse(sampleJson));
  });
});
