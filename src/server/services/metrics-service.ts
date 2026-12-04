import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { withDbRetry } from "@/lib/db-retry";
import { CACHE_TAGS, cachedQuery, toDate, toNullableDate } from "@/lib/cache";
import type { DateRange } from "@/lib/date-range";
import {
  averageCompletionDays,
  averageProgress,
  completionRate,
  createdVsCompleted,
  employeeWorkload,
  isActive,
  isOverdue,
  overdueTrend,
  priorityDistribution,
  statusDistribution,
  type MetricTask,
} from "@/lib/metrics";
import {
  dueSoonWhere,
  hydrateTaskListItem,
  openTaskWhere,
  overdueWhere,
  taskListSelect,
} from "@/server/repositories/task-repository";

const metricSelect = {
  status: true,
  priority: true,
  progress: true,
  createdAt: true,
  completedAt: true,
  dueDate: true,
  claimedAt: true,
  assigneeId: true,
  estimatedMinutes: true,
} satisfies Prisma.TaskSelect;

function hydrateMetricTask(t: MetricTask): MetricTask {
  return {
    ...t,
    createdAt: toDate(t.createdAt),
    completedAt: toNullableDate(t.completedAt),
    dueDate: toNullableDate(t.dueDate),
    claimedAt: toNullableDate(t.claimedAt),
  };
}

/** Archived tasks are excluded from every metric. Cached across all dashboard/report/team views. */
export const loadMetricTasks = cachedQuery(
  (assigneeId?: string): Promise<MetricTask[]> =>
    withDbRetry(() =>
      db.task.findMany({
        where: assigneeId ? { assigneeId, isArchived: false } : { isArchived: false },
        select: metricSelect,
      }),
    ),
  ["metric-tasks"],
  { revalidate: 60, tags: [CACHE_TAGS.tasks] },
  (rows) => rows.map(hydrateMetricTask),
);

const loadEmployees = cachedQuery(
  () =>
    withDbRetry(() =>
      db.user.findMany({
        where: { role: "EMPLOYEE", isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, avatarColor: true, jobTitle: true, employeeId: true },
      }),
    ),
  ["metric-employees"],
  { revalidate: 120, tags: [CACHE_TAGS.users] },
);

const recentActivitySelect = {
  id: true,
  action: true,
  oldValue: true,
  newValue: true,
  createdAt: true,
  actor: { select: { id: true, name: true, avatarColor: true } },
  subjectUser: { select: { id: true, name: true } },
  task: { select: { taskKey: true, title: true } },
} satisfies Prisma.ActivityLogSelect;

const loadAdminDashboardLists = cachedQuery(
  () =>
    Promise.all([
      withDbRetry(() =>
        db.task.findMany({
          where: { isArchived: false },
          orderBy: { updatedAt: "desc" },
          take: 6,
          select: taskListSelect,
        }),
      ),
      withDbRetry(() =>
        db.activityLog.findMany({
          where: { taskId: { not: null } },
          orderBy: { createdAt: "desc" },
          take: 10,
          select: recentActivitySelect,
        }),
      ),
      withDbRetry(() =>
        db.task.findMany({
          where: { isArchived: false, status: "IN_REVIEW" },
          orderBy: { updatedAt: "asc" },
          take: 5,
          select: taskListSelect,
        }),
      ),
    ]),
  ["admin-dashboard-lists"],
  { revalidate: 30, tags: [CACHE_TAGS.tasks, CACHE_TAGS.activity] },
  ([recentTasks, recentActivity, awaitingReview]) =>
    [
      recentTasks.map(hydrateTaskListItem),
      recentActivity.map((a) => ({ ...a, createdAt: toDate(a.createdAt) })),
      awaitingReview.map(hydrateTaskListItem),
    ] as [typeof recentTasks, typeof recentActivity, typeof awaitingReview],
);

export async function getAdminDashboard(range: DateRange) {
  const now = new Date();
  const [tasks, employees, [recentTasks, recentActivity, awaitingReview]] = await Promise.all([
    loadMetricTasks(),
    loadEmployees(),
    loadAdminDashboardLists(),
  ]);

  const open = tasks.filter((t) => t.assigneeId === null && t.status === "NOT_STARTED").length;
  const overdue = tasks.filter((t) => isOverdue(t, now)).length;
  const rate = completionRate(tasks, range);
  return {
    counts: {
      active: tasks.filter(isActive).length,
      open,
      inProgress: tasks.filter((t) => t.status === "IN_PROGRESS").length,
      inReview: tasks.filter((t) => t.status === "IN_REVIEW").length,
      completed: tasks.filter((t) => t.status === "COMPLETED").length,
      completedInRange: rate.completed,
      overdue,
    },
    completion: rate,
    averageProgress: averageProgress(tasks),
    status: statusDistribution(tasks),
    trend: createdVsCompleted(tasks, range),
    workload: employeeWorkload(employees, tasks, range, now),
    recentTasks,
    recentActivity,
    awaitingReview,
  };
}

const loadEmployeeDashboardLists = cachedQuery(
  (userId: string) => {
    const now = new Date();
    return Promise.all([
      withDbRetry(() =>
        db.task.findMany({
          where: { ...dueSoonWhere(7, now), assigneeId: userId },
          orderBy: [{ dueDate: "asc" }, { priority: "desc" }],
          take: 6,
          select: taskListSelect,
        }),
      ),
      withDbRetry(() =>
        db.task.findMany({
          where: { ...overdueWhere(now), assigneeId: userId },
          orderBy: { dueDate: "asc" },
          take: 6,
          select: taskListSelect,
        }),
      ),
      withDbRetry(() =>
        db.activityLog.findMany({
          where: { task: { assigneeId: userId, isArchived: false } },
          orderBy: { createdAt: "desc" },
          take: 8,
          select: recentActivitySelect,
        }),
      ),
      withDbRetry(() => db.task.count({ where: openTaskWhere() })),
    ]);
  },
  ["employee-dashboard-lists"],
  { revalidate: 30, tags: [CACHE_TAGS.tasks, CACHE_TAGS.activity] },
  ([dueSoon, overdueTasks, recentActivity, openCount]) =>
    [
      dueSoon.map(hydrateTaskListItem),
      overdueTasks.map(hydrateTaskListItem),
      recentActivity.map((a) => ({ ...a, createdAt: toDate(a.createdAt) })),
      openCount,
    ] as [typeof dueSoon, typeof overdueTasks, typeof recentActivity, typeof openCount],
);

export async function getEmployeeDashboard(userId: string, range: DateRange) {
  const now = new Date();
  const [tasks, [dueSoon, overdueTasks, recentActivity, openCount]] = await Promise.all([
    loadMetricTasks(userId),
    loadEmployeeDashboardLists(userId),
  ]);

  const rate = completionRate(tasks, range);
  const active = tasks.filter(isActive);
  return {
    counts: {
      active: active.length,
      overdue: tasks.filter((t) => isOverdue(t, now)).length,
      dueSoon: dueSoon.length,
      completedInRange: rate.completed,
      openAvailable: openCount,
    },
    completion: rate,
    averageProgress: averageProgress(tasks),
    status: statusDistribution(tasks),
    overview: [
      { label: "Completed", value: rate.completed },
      { label: "Active", value: active.length },
      { label: "Overdue", value: tasks.filter((t) => isOverdue(t, now)).length },
    ],
    trend: createdVsCompleted(tasks, range).map(({ label, completed }) => ({ label, completed })),
    dueSoon,
    overdueTasks,
    recentActivity,
  };
}

export async function getTeamWorkload(range: DateRange) {
  const [tasks, employees] = await Promise.all([loadMetricTasks(), loadEmployees()]);
  const openTasks = tasks.filter((t) => t.assigneeId === null && t.status === "NOT_STARTED").length;
  const rows = employeeWorkload(employees, tasks, range);
  const totalActive = rows.reduce((s, r) => s + r.active, 0);
  return {
    rows,
    openTasks,
    averageActive: rows.length ? Math.round((totalActive / rows.length) * 10) / 10 : 0,
  };
}

export async function getReports(range: DateRange) {
  const [tasks, employees] = await Promise.all([loadMetricTasks(), loadEmployees()]);
  const workload = employeeWorkload(employees, tasks, range);
  return {
    totals: completionRate(tasks, range),
    averageCompletionDays: averageCompletionDays(tasks, range),
    averageProgress: averageProgress(tasks),
    createdVsCompleted: createdVsCompleted(tasks, range),
    status: statusDistribution(tasks),
    priority: priorityDistribution(tasks),
    overdueTrend: overdueTrend(tasks, range),
    currentOverdue: tasks.filter((t) => isOverdue(t)).length,
    byEmployee: workload,
    hasData: tasks.length > 0,
  };
}

export async function getEmployeeStats(userId: string, range: DateRange) {
  const tasks = await loadMetricTasks(userId);
  return {
    completion: completionRate(tasks, range),
    averageProgress: averageProgress(tasks),
    status: statusDistribution(tasks),
    active: tasks.filter(isActive).length,
    overdue: tasks.filter((t) => isOverdue(t)).length,
    completedAllTime: tasks.filter((t) => t.status === "COMPLETED").length,
  };
}
