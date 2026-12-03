import { describe, expect, it } from "vitest";
import seedSql from "../../seed/dev-chas-academy.sql?raw";
import sampleJson from "../../seed/onboarding-sample.json?raw";
import { validateOnboarding } from "../../src/worker/onboardingValidation";

/** The JSON between `SET onboarding = '` and `' WHERE id = 1` in the dev seed. */
function seededOnboarding(): unknown {
  const m = seedSql.match(/SET onboarding = '([\s\S]*?)'\s*WHERE id = 1;/);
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
