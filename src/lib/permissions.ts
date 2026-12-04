import type { Role, TaskStatus } from "@prisma/client";

type Actor = { id: string; role: Role };
type TaskAccessFields = {
  assigneeId: string | null;
  status: TaskStatus;
  isArchived: boolean;
};

export const isAdmin = (user: Actor) => user.role === "ADMIN";

/**
 * OPEN / claimable: unassigned, Not Started, and not archived.
 * In Progress / In Review / On Hold must be assigned (or returned to OPEN which resets status).
 */
export function isOpenTask(task: TaskAccessFields): boolean {
  return task.assigneeId === null && !task.isArchived && task.status === "NOT_STARTED";
}

/** Admins see everything; employees see their own tasks and claimable OPEN tasks. */
export function canViewTask(user: Actor, task: TaskAccessFields): boolean {
  if (isAdmin(user)) return true;
  if (task.isArchived) return false;
  return task.assigneeId === user.id || isOpenTask(task);
}

/** Status/progress/time updates: admins, or the current assignee of an active task. */
export function canUpdateWork(user: Actor, task: TaskAccessFields): boolean {
  if (isAdmin(user)) return true;
  return task.assigneeId === user.id && !task.isArchived;
}

export function canComment(user: Actor, task: TaskAccessFields): boolean {
  return canUpdateWork(user, task);
}

/**
 * Permanent deletion: only the admin who created the task. Other admins can still archive it,
 * which hides it without destroying its history.
 */
export function canDeleteTask(user: Actor, task: { createdById: string }): boolean {
  return isAdmin(user) && task.createdById === user.id;
}

export function canClaim(user: Actor, task: TaskAccessFields): boolean {
  return user.role === "EMPLOYEE" && isOpenTask(task);
}
