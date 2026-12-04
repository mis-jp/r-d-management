import { describe, expect, it } from "vitest";
import { canClaim, canDeleteTask, canUpdateWork, canViewTask, isOpenTask } from "./permissions";

const admin = { id: "a", role: "ADMIN" as const };
const emp = { id: "e1", role: "EMPLOYEE" as const };
const other = { id: "e2", role: "EMPLOYEE" as const };

const open = { assigneeId: null, status: "NOT_STARTED" as const, isArchived: false };
const mine = { assigneeId: "e1", status: "IN_PROGRESS" as const, isArchived: false };

describe("permissions", () => {
  it("OPEN means unassigned Not Started work that is not archived", () => {
    expect(isOpenTask(open)).toBe(true);
    expect(isOpenTask({ ...open, status: "IN_PROGRESS" })).toBe(false);
    expect(isOpenTask({ ...open, status: "IN_REVIEW" })).toBe(false);
    expect(isOpenTask({ ...open, status: "ON_HOLD" })).toBe(false);
    expect(isOpenTask({ ...open, status: "COMPLETED" })).toBe(false);
    expect(isOpenTask({ ...open, status: "CANCELLED" })).toBe(false);
    expect(isOpenTask({ ...open, isArchived: true })).toBe(false);
    expect(isOpenTask(mine)).toBe(false);
  });

  it("employees only see their own tasks and OPEN tasks", () => {
    expect(canViewTask(emp, mine)).toBe(true);
    expect(canViewTask(other, mine)).toBe(false);
    expect(canViewTask(other, open)).toBe(true);
    expect(canViewTask(other, { ...open, status: "IN_PROGRESS" })).toBe(false);
    expect(canViewTask(emp, { ...mine, isArchived: true })).toBe(false);
    expect(canViewTask(admin, { ...mine, isArchived: true })).toBe(true);
  });

  it("only the assignee or an admin can update work", () => {
    expect(canUpdateWork(emp, mine)).toBe(true);
    expect(canUpdateWork(other, mine)).toBe(false);
    expect(canUpdateWork(emp, open)).toBe(false);
    expect(canUpdateWork(admin, open)).toBe(true);
  });

  it("only the admin who created a task can delete it", () => {
    const otherAdmin = { id: "a2", role: "ADMIN" as const };
    expect(canDeleteTask(admin, { createdById: "a" })).toBe(true);
    expect(canDeleteTask(otherAdmin, { createdById: "a" })).toBe(false);
    // An employee never deletes, even if the data somehow lists them as the creator.
    expect(canDeleteTask(emp, { createdById: "e1" })).toBe(false);
  });

  it("only employees can claim, and only OPEN tasks", () => {
    expect(canClaim(emp, open)).toBe(true);
    expect(canClaim(emp, { ...open, status: "IN_REVIEW" })).toBe(false);
    expect(canClaim(admin, open)).toBe(false);
    expect(canClaim(other, mine)).toBe(false);
  });
});
