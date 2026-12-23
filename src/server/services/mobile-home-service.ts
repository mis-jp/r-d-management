import "server-only";
import type { SessionUser } from "@/lib/auth/session";
import { isActive, isOverdue, type MetricTask } from "@/lib/metrics";
import { listMobileHomeTasks } from "@/server/repositories/task-repository";
import { listMobileHomeUsers } from "@/server/repositories/user-repository";
import { recentNotifications } from "@/server/services/notification-service";

function toMetricTask(task: {
  status: MetricTask["status"];
  assigneeId: string | null;
  dueDate: Date | null;
  completedAt: Date | null;
}): MetricTask {
  return {
    status: task.status,
    assigneeId: task.assigneeId,
    dueDate: task.dueDate,
    completedAt: task.completedAt,
    progress: 0,
    priority: "NORMAL",
    createdAt: new Date(0),
    claimedAt: null,
    estimatedMinutes: null,
  };
}

/** One round of queries for KelinConnect. Lists and overview counts share the same task rows. */
export async function loadMobileHome(user: SessionUser) {
  const isAdmin = user.role === "ADMIN";
  const [users, tasks, notifications] = await Promise.all([
    listMobileHomeUsers(),
    listMobileHomeTasks(user),
    recentNotifications(user.id, 50),
  ]);

  const myTasks = tasks.filter((task) => task.assigneeId === user.id);
  const openTasks = tasks.filter((task) => task.assigneeId === null && task.status === "NOT_STARTED");
  const allTasks = isAdmin ? tasks : [];
  const metricRows = (isAdmin ? tasks : myTasks).map(toMetricTask);
  const now = new Date();
  const employees = isAdmin ? users.filter((row) => row.role === "EMPLOYEE") : [];

  return {
    users,
    myTasks,
    openTasks,
    allTasks,
    notifications,
    metrics: {
      totals: {
        total: metricRows.length,
        completed: metricRows.filter((task) => task.status === "COMPLETED").length,
        inProgress: metricRows.filter((task) => task.status === "IN_PROGRESS").length,
        inReview: metricRows.filter((task) => task.status === "IN_REVIEW").length,
        notStarted: metricRows.filter((task) => task.status === "NOT_STARTED").length,
        openUnassigned: metricRows.filter((task) => task.assigneeId === null && task.status === "NOT_STARTED").length,
        overdue: metricRows.filter((task) => isOverdue(task, now)).length,
      },
      byUser: employees.map((employee) => {
        const mine = metricRows.filter((task) => task.assigneeId === employee.id);
        return {
          userId: employee.id,
          name: employee.name,
          active: mine.filter(isActive).length,
          overdue: mine.filter((task) => isOverdue(task, now)).length,
          completed: mine.filter((task) => task.status === "COMPLETED").length,
        };
      }),
    },
  };
}
