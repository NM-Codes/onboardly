import { expect, it } from "vitest";
import { generateToken, hashToken } from "../../src/worker/token";

it("generateToken ger unika värden med längd 22 och base64url-tecken", () => {
  const a = generateToken();
  const b = generateToken();
  expect(a).not.toBe(b);
  for (const t of [a, b]) {
    expect(t).toHaveLength(22);
    expect(t).toMatch(/^[A-Za-z0-9_-]{22}$/);
  }
});

it("hashToken är deterministisk, 64 hextecken och skiljer sig från indata", async () => {
  const h1 = await hashToken("abc");
  const h2 = await hashToken("abc");
  expect(h1).toBe(h2);
  expect(h1).toMatch(/^[0-9a-f]{64}$/);
  expect(h1).not.toBe("abc");
  expect(await hashToken("abd")).not.toBe(h1);
  // känt SHA-256-värde för "abc"
  expect(h1).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});
