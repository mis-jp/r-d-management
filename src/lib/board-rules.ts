import type { Role, TaskStatus } from "@prisma/client";
import { CLOSED_STATUSES, EMPLOYEE_STATUSES } from "@/lib/constants";

type Viewer = { id: string; role: Role };
type BoardTask = { status: TaskStatus; assigneeId: string | null; isArchived: boolean; deletedAt?: Date | string | null };

/**
 * Whether the viewer may change this card directly on the board (drag it or adjust progress).
 * Mirrors the server rules in `updateWork` (and the status menu): admins can edit any active task,
 * assignees only their own and only while it is still open. Employees never touch unassigned tasks;
 * they claim them first.
 * The server re-checks all of this; this only decides what the UI offers.
 */
export function canEditOnBoard(viewer: Viewer, task: BoardTask): boolean {
  if (task.isArchived || task.deletedAt) return false;
  if (viewer.role === "ADMIN") return true;
  if (task.assigneeId !== viewer.id) return false;
  return !CLOSED_STATUSES.includes(task.status);
}

/** Whether dropping this card on the given status column would be accepted. */
export function canDropOnStatus(viewer: Viewer, task: BoardTask, target: TaskStatus): boolean {
  if (!canEditOnBoard(viewer, task) || target === task.status) return false;
  return viewer.role === "ADMIN" || EMPLOYEE_STATUSES.includes(target);
}

/** Progress only means something for work in flight; completed is always 100% and cancelled is frozen. */
export function canEditProgress(viewer: Viewer, task: BoardTask): boolean {
  return canEditOnBoard(viewer, task) && task.status !== "COMPLETED" && task.status !== "CANCELLED";
}
