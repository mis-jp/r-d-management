// src/lib/departments.test.ts
import { describe, expect, it } from "vitest";
import {
  departmentFromHris,
  isCreativesAdminEmployeeId,
  DEPARTMENT_SCHEMA,
} from "./departments";

describe("departmentFromHris", () => {
  it("maps HRIS names to departments", () => {
    expect(departmentFromHris("Research and Development")).toBe("rd");
    expect(departmentFromHris("RESEARCH & DEVELOPMENT")).toBe("rd");
    expect(departmentFromHris("Creatives")).toBe("creatives");
    expect(departmentFromHris(" CREATIVE ")).toBe("creatives");
  });

  it("returns null for other departments", () => {
    expect(departmentFromHris("Operations")).toBeNull();
    expect(departmentFromHris(null)).toBeNull();
  });
});

describe("creatives admins", () => {
  it("lists the four named admins only", () => {
    expect(isCreativesAdminEmployeeId("KG0751")).toBe(true);
    expect(isCreativesAdminEmployeeId("KG0089")).toBe(true);
    expect(isCreativesAdminEmployeeId("KG0833")).toBe(true);
    expect(isCreativesAdminEmployeeId("KG0001")).toBe(true);
    expect(isCreativesAdminEmployeeId("KG0686")).toBe(false);
  });
});

it("maps departments to schemas", () => {
  expect(DEPARTMENT_SCHEMA.rd).toBe("public");
  expect(DEPARTMENT_SCHEMA.creatives).toBe("creatives");
});
