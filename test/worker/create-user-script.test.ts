import { describe, expect, it } from "vitest";
import seedSql from "../../seed/dev-chas-academy.sql?raw";
import { hashPassword, sqlString, upsertSql, validateUsername } from "../../scripts/create-user.mjs";
import { verifyPassword } from "../../src/worker/auth/password";

describe("scripts/create-user.mjs", () => {
  it("produces a hash that the worker's verifyPassword accepts", async () => {
    const hash = await hashPassword("a long enough password");
    expect(hash).toMatch(/^pbkdf2-sha256\$100000\$[\w-]+\$[\w-]+$/);
    expect(await verifyPassword("a long enough password", hash)).toBe(true);
    expect(await verifyPassword("another password!!", hash)).toBe(false);
  });

  it("validates usernames and escapes SQL literals", () => {
    expect(validateUsername("nm.owner-1_x")).toBe(true);
    for (const bad of ["", "a b", "x'y", "a".repeat(65)]) expect(validateUsername(bad)).toBe(false);
    expect(sqlString("it's")).toBe("'it''s'");
    expect(upsertSql("nm", "h")).toContain("ON CONFLICT(username) DO UPDATE SET password_hash = excluded.password_hash");
  });

  it("the dev seed account hash verifies the password 'dev'", async () => {
    const m = seedSql.match(/VALUES \('dev', '([^']+)', 1\)/);
    expect(m?.[1]).toBeTruthy();
    expect(await verifyPassword("dev", m![1]!)).toBe(true);
  });
});
