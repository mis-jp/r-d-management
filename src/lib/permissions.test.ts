import { describe, expect, it } from "vitest";
import { canArchiveTask, canClaim, canComment, canDeleteTask, canRestoreTask, canUpdateWork, canViewTask, canViewTaskDiscussion, isOpenTask } from "./permissions";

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

  it("comments stay between admins and the assigned employee", () => {
    expect(canViewTaskDiscussion(admin, mine)).toBe(true);
    expect(canViewTaskDiscussion(emp, mine)).toBe(true);
    expect(canViewTaskDiscussion(other, mine)).toBe(false);
    expect(canViewTaskDiscussion(other, open)).toBe(false);
    expect(canViewTaskDiscussion(emp, open)).toBe(false);
    expect(canComment(emp, mine)).toBe(true);
    expect(canComment(other, mine)).toBe(false);
    expect(canComment(emp, open)).toBe(false);
  });

  it("any admin can archive, move to bin, or restore; employees cannot", () => {
    const otherAdmin = { id: "a2", role: "ADMIN" as const };
    expect(canArchiveTask(admin)).toBe(true);
    expect(canArchiveTask(otherAdmin)).toBe(true);
    expect(canDeleteTask(admin, { createdById: "a" })).toBe(true);
    expect(canDeleteTask(otherAdmin, { createdById: "a" })).toBe(true);
    expect(canRestoreTask(admin)).toBe(true);
    expect(canArchiveTask(emp)).toBe(false);
    expect(canDeleteTask(emp, { createdById: "e1" })).toBe(false);
    expect(canRestoreTask(emp)).toBe(false);
  });

  it("binned tasks are hidden from every viewer", () => {
    const binned = { ...mine, deletedAt: new Date() };
    expect(canViewTask(admin, binned)).toBe(false);
    expect(canViewTask(emp, binned)).toBe(false);
    expect(canUpdateWork(admin, binned)).toBe(false);
    expect(isOpenTask({ ...open, deletedAt: new Date() })).toBe(false);
  });

  it("only employees can claim, and only OPEN tasks", () => {
    expect(canClaim(emp, open)).toBe(true);
    expect(canClaim(emp, { ...open, status: "IN_REVIEW" })).toBe(false);
    expect(canClaim(admin, open)).toBe(false);
    expect(canClaim(other, mine)).toBe(false);
  });
});
