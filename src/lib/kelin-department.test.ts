import { describe, expect, it } from "vitest";
import { resolveRequestDepartment, sessionAllowsDepartment, shouldAutoAdmin } from "./departments";

it("only treats Creatives admin IDs as admins on auto-join", () => {
  expect(shouldAutoAdmin("creatives", "KG0833")).toBe(true);
  expect(shouldAutoAdmin("creatives", "KG0686")).toBe(false);
  expect(shouldAutoAdmin("rd", "KG0833")).toBe(false);
});

describe("resolveRequestDepartment", () => {
  it("defaults to rd when no department is sent (older app builds)", () => {
    expect(resolveRequestDepartment()).toBe("rd");
    expect(resolveRequestDepartment(undefined, null)).toBe("rd");
    expect(resolveRequestDepartment("", "   ")).toBe("rd");
  });

  it("accepts API codes and HRIS department names", () => {
    expect(resolveRequestDepartment("creatives")).toBe("creatives");
    expect(resolveRequestDepartment(" RD ")).toBe("rd");
    expect(resolveRequestDepartment("Research & Development")).toBe("rd");
    expect(resolveRequestDepartment("CREATIVE")).toBe("creatives");
  });

  it("uses the first non-empty value", () => {
    expect(resolveRequestDepartment(undefined, "creatives")).toBe("creatives");
    expect(resolveRequestDepartment("rd", "creatives")).toBe("rd");
  });

  it("rejects an unrecognised department", () => {
    expect(resolveRequestDepartment("Operations")).toBeNull();
    expect(resolveRequestDepartment("Operations", "rd")).toBeNull();
    expect(resolveRequestDepartment(42)).toBeNull();
  });
});

describe("sessionAllowsDepartment", () => {
  it("only opens the department the token was issued for", () => {
    expect(sessionAllowsDepartment("creatives", "creatives")).toBe(true);
    expect(sessionAllowsDepartment("rd", "creatives")).toBe(false);
    expect(sessionAllowsDepartment("creatives", "rd")).toBe(false);
  });

  it("treats tokens without dept as R&D tokens", () => {
    expect(sessionAllowsDepartment(undefined, "rd")).toBe(true);
    expect(sessionAllowsDepartment(undefined, "creatives")).toBe(false);
  });
});
