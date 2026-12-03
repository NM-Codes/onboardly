import { describe, expect, it } from "vitest";
import { newId } from "./ids";

describe("newId", () => {
  it("is 12 characters from [a-z0-9], starts with a letter and matches the server's id pattern", () => {
    for (let i = 0; i < 200; i++) {
      const id = newId();
      expect(id).toMatch(/^[a-z][a-z0-9]{11}$/);
      expect(id).toMatch(/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/);
    }
  });

  it("gives unique ids", () => {
    const ids = new Set(Array.from({ length: 2000 }, () => newId()));
    expect(ids.size).toBe(2000);
  });
});
