import type { Role, TaskStatus } from "@prisma/client";

type Actor = { id: string; role: Role };
type TaskAccessFields = {
  assigneeId: string | null;
  status: TaskStatus;
  isArchived: boolean;
  deletedAt?: Date | string | null;
};

export const isAdmin = (user: Actor) => user.role === "ADMIN";

function isBinned(task: { deletedAt?: Date | string | null }): boolean {
  return task.deletedAt != null;
}

/**
 * OPEN / claimable: unassigned, Not Started, and not archived.
 * In Progress / In Review / On Hold must be assigned (or returned to OPEN which resets status).
 */
export function isOpenTask(task: TaskAccessFields): boolean {
  return task.assigneeId === null && !task.isArchived && !isBinned(task) && task.status === "NOT_STARTED";
}

/** Admins see everything that is not in the bin; employees see their own tasks and claimable OPEN tasks. */
export function canViewTask(user: Actor, task: TaskAccessFields): boolean {
  if (isBinned(task)) return false;
  if (isAdmin(user)) return true;
  if (task.isArchived) return false;
  return task.assigneeId === user.id || isOpenTask(task);
}

/** Status/progress/time updates: admins, or the current assignee of an active task. */
export function canUpdateWork(user: Actor, task: TaskAccessFields): boolean {
  if (isBinned(task) || task.isArchived) return false;
  if (isAdmin(user)) return true;
  return task.assigneeId === user.id;
}

export function canComment(user: Actor, task: TaskAccessFields): boolean {
  return canUpdateWork(user, task);
}

/**
 * Task comments are a private thread between admins and the assigned employee.
 * Other employees, including people browsing an OPEN task, cannot see them.
 */
export function canViewTaskDiscussion(user: Actor, task: TaskAccessFields): boolean {
  if (isBinned(task)) return false;
  if (isAdmin(user)) return true;
  if (task.isArchived) return false;
  return task.assigneeId === user.id;
}

/** Any admin may archive a live task. Employees never archive. */
export function canArchiveTask(user: Actor): boolean {
  return isAdmin(user);
}

/**
 * Any admin may move a task to the recycle bin. Restore is available for 30 days,
 * so deletion is no longer limited to the admin who created the task.
 */
export function canDeleteTask(user: Actor, _task?: { createdById: string }): boolean {
  return isAdmin(user);
}

/** Any admin may restore a binned task before the 30-day purge. */
export function canRestoreTask(user: Actor): boolean {
  return isAdmin(user);
}

export function canClaim(user: Actor, task: TaskAccessFields): boolean {
  return user.role === "EMPLOYEE" && isOpenTask(task);
}
