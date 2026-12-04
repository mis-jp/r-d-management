import { describe, expect, it } from "vitest";
import { canDropOnStatus, canEditOnBoard, canEditProgress } from "./board-rules";

const admin = { id: "a", role: "ADMIN" as const };
const emp = { id: "e1", role: "EMPLOYEE" as const };

const mine = { assigneeId: "e1", status: "IN_PROGRESS" as const, isArchived: false };
const notMine = { assigneeId: "e2", status: "IN_PROGRESS" as const, isArchived: false };
const open = { assigneeId: null, status: "NOT_STARTED" as const, isArchived: false };

describe("board rules", () => {
  it("employees can only edit their own open tasks", () => {
    expect(canEditOnBoard(emp, mine)).toBe(true);
    expect(canEditOnBoard(emp, notMine)).toBe(false);
    expect(canEditOnBoard(emp, { ...mine, status: "COMPLETED" })).toBe(false);
    expect(canEditOnBoard(emp, { ...mine, status: "CANCELLED" })).toBe(false);
  });

  it("admins can edit any assigned task, including closed ones", () => {
    expect(canEditOnBoard(admin, notMine)).toBe(true);
    expect(canEditOnBoard(admin, { ...notMine, status: "COMPLETED" })).toBe(true);
  });

  it("nobody edits archived tasks, and employees never touch unassigned ones", () => {
    expect(canEditOnBoard(admin, { ...mine, isArchived: true })).toBe(false);
    expect(canEditOnBoard(emp, { ...mine, isArchived: true })).toBe(false);
    expect(canEditOnBoard(emp, open)).toBe(false);
    expect(canEditOnBoard(admin, open)).toBe(true);
  });

  it("a drop must change the status and respect who may set it", () => {
    expect(canDropOnStatus(emp, mine, "IN_PROGRESS")).toBe(false);
    expect(canDropOnStatus(emp, mine, "IN_REVIEW")).toBe(true);
    expect(canDropOnStatus(emp, mine, "COMPLETED")).toBe(true);
    expect(canDropOnStatus(emp, mine, "CANCELLED")).toBe(false);
    expect(canDropOnStatus(admin, mine, "CANCELLED")).toBe(true);
    expect(canDropOnStatus(admin, open, "IN_PROGRESS")).toBe(true);
    expect(canDropOnStatus(emp, open, "IN_PROGRESS")).toBe(false);
  });

  it("progress is editable only while work is in flight", () => {
    expect(canEditProgress(emp, mine)).toBe(true);
    expect(canEditProgress(emp, { ...mine, status: "NOT_STARTED" })).toBe(true);
    expect(canEditProgress(emp, { ...mine, status: "ON_HOLD" })).toBe(true);
    expect(canEditProgress(admin, { ...mine, status: "COMPLETED" })).toBe(false);
    expect(canEditProgress(admin, { ...mine, status: "CANCELLED" })).toBe(false);
    expect(canEditProgress(emp, notMine)).toBe(false);
  });
});
