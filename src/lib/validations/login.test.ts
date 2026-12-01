import { describe, expect, it } from "vitest";
import { loginSchema } from "./user";

describe("loginSchema", () => {
  it("accepts email identifiers", () => {
    const r = loginSchema.safeParse({
      identifier: " person@company.com ",
      password: "secret",
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.identifier).toBe("person@company.com");
  });

  it("accepts employee IDs", () => {
    const r = loginSchema.safeParse({ identifier: "KG0751", password: "secret" });
    expect(r.success).toBe(true);
  });

  it("rejects empty identifier or password", () => {
    expect(loginSchema.safeParse({ identifier: "", password: "x" }).success).toBe(false);
    expect(loginSchema.safeParse({ identifier: "KG0751", password: "" }).success).toBe(false);
  });

  it("rejects invalid identifier shapes", () => {
    expect(loginSchema.safeParse({ identifier: "bad id!", password: "x" }).success).toBe(false);
  });
});
