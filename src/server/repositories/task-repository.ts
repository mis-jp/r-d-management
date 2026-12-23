import "server-only";
import { addDays, endOfDay, endOfMonth, endOfWeek, startOfDay } from "date-fns";
import type { Prisma, Role } from "@prisma/client";
import { db } from "@/lib/db";
import { withDbRetry } from "@/lib/db-retry";
import { CACHE_TAGS, cachedQuery, toDate, toNullableDate } from "@/lib/cache";
import { CLOSED_STATUSES, PAGE_SIZE } from "@/lib/constants";
import type { SessionUser } from "@/lib/auth/session";
import { canViewTask } from "@/lib/permissions";
import type { TaskFilters } from "@/lib/validations/task";

export const taskListSelect = {
  id: true,
  taskKey: true,
  title: true,
  status: true,
  priority: true,
  progress: true,
  dueDate: true,
  startDate: true,
  completedAt: true,
  estimatedMinutes: true,
  actualMinutes: true,
  isArchived: true,
  createdAt: true,
  updatedAt: true,
  assigneeId: true,
  assignee: { select: { id: true, name: true, avatarColor: true } },
  tags: { select: { id: true, name: true, color: true }, orderBy: { name: "asc" } },
  _count: { select: { comments: true, attachments: true } },
} satisfies Prisma.TaskSelect;

/** Board and OPEN cards never show comment or file counts. */
export const taskBoardSelect = {
  id: true,
  taskKey: true,
  title: true,
  status: true,
  priority: true,
  progress: true,
  dueDate: true,
  startDate: true,
  completedAt: true,
  estimatedMinutes: true,
  actualMinutes: true,
  isArchived: true,
  createdAt: true,
  updatedAt: true,
  assigneeId: true,
  assignee: { select: { id: true, name: true, avatarColor: true } },
  tags: { select: { id: true, name: true, color: true }, orderBy: { name: "asc" } },
} satisfies Prisma.TaskSelect;

export const taskOpenListSelect = {
  ...taskBoardSelect,
  description: true,
} satisfies Prisma.TaskSelect;

/** Calendar chips only need identity, status, due date, and whether the task is OPEN. */
export const taskCalendarSelect = {
  id: true,
  taskKey: true,
  title: true,
  status: true,
  dueDate: true,
  assigneeId: true,
} satisfies Prisma.TaskSelect;

/** Overview cards only need identity, status, due date, and assignee. */
export const taskDashboardSelect = {
  id: true,
  taskKey: true,
  title: true,
  status: true,
  priority: true,
  progress: true,
  dueDate: true,
  startDate: true,
  completedAt: true,
  estimatedMinutes: true,
  actualMinutes: true,
  isArchived: true,
  createdAt: true,
  updatedAt: true,
  assigneeId: true,
  assignee: { select: { id: true, name: true, avatarColor: true } },
} satisfies Prisma.TaskSelect;

export const taskEditSelect = {
  id: true,
  taskKey: true,
  title: true,
  description: true,
  status: true,
  priority: true,
  startDate: true,
  dueDate: true,
  estimatedMinutes: true,
  deletedAt: true,
  tags: { select: { id: true, name: true, color: true }, orderBy: { name: "asc" } },
} satisfies Prisma.TaskSelect;

/** Slim list payload for KelinConnect mobile. Skips comment/file counts the app never shows. */
export const taskMobileListSelect = {
  id: true,
  taskKey: true,
  title: true,
  status: true,
  priority: true,
  progress: true,
  description: true,
  dueDate: true,
  isArchived: true,
  assigneeId: true,
  assignee: { select: { name: true } },
  createdBy: { select: { name: true } },
} satisfies Prisma.TaskSelect;

export type TaskMobileListItem = Prisma.TaskGetPayload<{ select: typeof taskMobileListSelect }>;

export type TaskListItem = Prisma.TaskGetPayload<{ select: typeof taskListSelect }>;
export type TaskBoardItem = Prisma.TaskGetPayload<{ select: typeof taskBoardSelect }>;
export type TaskOpenListItem = Prisma.TaskGetPayload<{ select: typeof taskOpenListSelect }>;
export type TaskDashboardItem = Prisma.TaskGetPayload<{ select: typeof taskDashboardSelect }>;
export type TaskCalendarItem = Prisma.TaskGetPayload<{ select: typeof taskCalendarSelect }>;
export type TaskEditItem = Prisma.TaskGetPayload<{ select: typeof taskEditSelect }>;

type DatedTask = {
  dueDate: Date | string | null;
  startDate: Date | string | null;
  completedAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
};

export function hydrateTaskListItem<T extends DatedTask>(t: T): T {
  return {
    ...t,
    dueDate: toNullableDate(t.dueDate),
    startDate: toNullableDate(t.startDate),
    completedAt: toNullableDate(t.completedAt),
    createdAt: toDate(t.createdAt),
    updatedAt: toDate(t.updatedAt),
  };
}

/** Which slice of tasks a page shows. Employees are always limited to `mine` or `open`. */
export type TaskScope = "all" | "mine" | "open" | "board";

/** Live tasks only. Binned rows stay out of lists, boards, search, and metrics. */
export function liveTaskWhere(): Prisma.TaskWhereInput {
  return { deletedAt: null };
}

export function openTaskWhere(): Prisma.TaskWhereInput {
  return { assigneeId: null, isArchived: false, deletedAt: null, status: "NOT_STARTED" };
}

export function overdueWhere(now = new Date()): Prisma.TaskWhereInput {
  return { dueDate: { lt: startOfDay(now) }, status: { notIn: CLOSED_STATUSES }, isArchived: false, deletedAt: null };
}

export function buildTaskWhere(viewer: Pick<SessionUser, "id" | "role">, scope: TaskScope, filters: TaskFilters): Prisma.TaskWhereInput {
  const isAdmin = viewer.role === "ADMIN";
  const and: Prisma.TaskWhereInput[] = [liveTaskWhere()];

  if (scope === "open") {
    and.push(openTaskWhere());
  } else if (scope === "mine" || !isAdmin) {
    and.push({ assigneeId: viewer.id });
  }

  if (isAdmin && filters.archived === "only") and.push({ isArchived: true });
  else if (!(isAdmin && filters.archived === "include")) and.push({ isArchived: false });

  if (filters.q) {
    const q = filters.q.trim();
    const or: Prisma.TaskWhereInput[] = [
      { taskKey: { contains: q } },
      { title: { contains: q } },
      { tags: { some: { name: { contains: q } } } },
    ];
    if (isAdmin) or.push({ assignee: { name: { contains: q } } });
    and.push({ OR: or });
  }
  if (filters.status) and.push({ status: filters.status });
  if (filters.priority) and.push({ priority: filters.priority });
  if (filters.tag) and.push({ tags: { some: { id: filters.tag } } });

  if (isAdmin && filters.assignee && scope !== "open") {
    and.push(filters.assignee === "open" ? { assigneeId: null } : { assigneeId: filters.assignee });
  }

  const now = new Date();
  switch (filters.due) {
    case "overdue":
      and.push(overdueWhere(now));
      break;
    case "today":
      and.push({ dueDate: { gte: startOfDay(now), lte: endOfDay(now) } });
      break;
    case "week":
      and.push({ dueDate: { gte: startOfDay(now), lte: endOfWeek(now, { weekStartsOn: 1 }) } });
      break;
    case "month":
      and.push({ dueDate: { gte: startOfDay(now), lte: endOfMonth(now) } });
      break;
    case "none":
      and.push({ dueDate: null });
      break;
  }

  if (filters.createdFrom) and.push({ createdAt: { gte: new Date(`${filters.createdFrom}T00:00:00`) } });
  if (filters.createdTo) and.push({ createdAt: { lte: new Date(`${filters.createdTo}T23:59:59.999`) } });

  return { AND: and };
}

export function buildTaskOrder(filters: TaskFilters): Prisma.TaskOrderByWithRelationInput[] {
  const dir = filters.dir ?? (filters.sort === "due" || filters.sort === "key" ? "asc" : "desc");
  switch (filters.sort) {
    case "due":
      return [{ dueDate: { sort: dir, nulls: "last" } }, { priority: "desc" }];
    case "priority":
      return [{ priority: dir }, { dueDate: { sort: "asc", nulls: "last" } }];
    case "created":
      return [{ createdAt: dir }];
    case "progress":
      return [{ progress: dir }, { updatedAt: "desc" }];
    case "key":
      return [{ createdAt: dir }];
    case "updated":
    default:
      return [{ updatedAt: dir }];
  }
}

const cachedListTasks = cachedQuery(
  async (role: Role, viewerId: string, scope: TaskScope, filters: TaskFilters, pageSize: number) => {
    const where = buildTaskWhere({ id: viewerId, role }, scope, filters);
    const page = filters.page ?? 1;
    return withDbRetry(async () => {
      const itemsPromise = db.task.findMany({
        where,
        orderBy: buildTaskOrder(filters),
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: taskListSelect,
      });
      const countPromise = db.task.count({ where });
      const items = await itemsPromise;
      // First page that isn't full already tells us the total.
      const total = page === 1 && items.length < pageSize ? items.length : await countPromise;
      if (page === 1 && items.length < pageSize) void countPromise.catch(() => undefined);
      return { items, total, page, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
    });
  },
  ["tasks-list"],
  { revalidate: 60, tags: [CACHE_TAGS.tasks] },
  (res) => ({ ...res, items: res.items.map(hydrateTaskListItem) }),
);

export function listTasks(viewer: SessionUser, scope: TaskScope, filters: TaskFilters, pageSize = PAGE_SIZE) {
  const keyId = viewer.role === "ADMIN" && scope !== "mine" ? "" : viewer.id;
  return cachedListTasks(viewer.role, keyId, scope, filters, pageSize);
}

const cachedListOpenTasks = cachedQuery(
  async (role: Role, filters: TaskFilters, pageSize: number) => {
    const where = buildTaskWhere({ id: "", role }, "open", filters);
    const page = filters.page ?? 1;
    return withDbRetry(async () => {
      const itemsPromise = db.task.findMany({
        where,
        orderBy: buildTaskOrder(filters),
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: taskOpenListSelect,
      });
      const countPromise = db.task.count({ where });
      const items = await itemsPromise;
      const total = page === 1 && items.length < pageSize ? items.length : await countPromise;
      if (page === 1 && items.length < pageSize) void countPromise.catch(() => undefined);
      return { items, total, page, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
    });
  },
  ["tasks-open-list"],
  { revalidate: 60, tags: [CACHE_TAGS.tasks] },
  (res) => ({ ...res, items: res.items.map(hydrateTaskListItem) }),
);

export function listOpenTasks(viewer: SessionUser, filters: TaskFilters, pageSize = PAGE_SIZE) {
  return cachedListOpenTasks(viewer.role, filters, pageSize);
}

const cachedMobileTasks = cachedQuery(
  async (role: Role, viewerId: string, scope: TaskScope, take: number) => {
    const where = buildTaskWhere({ id: viewerId, role }, scope, { page: 1 });
    return withDbRetry(() =>
      db.task.findMany({
        where,
        orderBy: [{ updatedAt: "desc" }],
        take,
        select: taskMobileListSelect,
      }),
    );
  },
  ["tasks-mobile-list"],
  { revalidate: 45, tags: [CACHE_TAGS.tasks] },
  (rows) => rows.map((t) => ({ ...t, dueDate: toNullableDate(t.dueDate) })),
);

/** Unpaginated mobile lists. One query, no count, no unused joins. */
export function listMobileTasks(viewer: SessionUser, scope: TaskScope, take = 200) {
  const keyId = viewer.role === "ADMIN" && scope !== "mine" ? "" : viewer.id;
  return cachedMobileTasks(viewer.role, keyId, scope, take);
}

const taskMobileHomeSelect = {
  id: true,
  taskKey: true,
  title: true,
  status: true,
  priority: true,
  progress: true,
  dueDate: true,
  isArchived: true,
  assigneeId: true,
  completedAt: true,
  assignee: { select: { name: true } },
  createdBy: { select: { name: true } },
} satisfies Prisma.TaskSelect;

const cachedMobileHomeTasks = cachedQuery(
  async (role: Role, viewerId: string, take: number) => {
    const where: Prisma.TaskWhereInput =
      role === "ADMIN"
        ? { deletedAt: null, isArchived: false }
        : {
            deletedAt: null,
            isArchived: false,
            OR: [{ assigneeId: viewerId }, { assigneeId: null, status: "NOT_STARTED" }],
          };
    return withDbRetry(() =>
      db.task.findMany({
        where,
        orderBy: [{ updatedAt: "desc" }],
        take,
        select: taskMobileHomeSelect,
      }),
    );
  },
  ["tasks-mobile-home"],
  { revalidate: 45, tags: [CACHE_TAGS.tasks] },
  (rows) =>
    rows.map((t) => ({
      ...t,
      dueDate: toNullableDate(t.dueDate),
      completedAt: toNullableDate(t.completedAt),
    })),
);

/** One task query for KelinConnect home. Admin gets every live row; employees get mine + open. */
export function listMobileHomeTasks(viewer: SessionUser, take = 400) {
  return cachedMobileHomeTasks(viewer.role, viewer.id, take);
}

export async function getMobileTask(viewer: SessionUser, idOrKey: string) {
  const raw = idOrKey.trim();
  if (!raw) return null;
  const task = await withDbRetry(() =>
    db.task.findFirst({
      where: { OR: [{ id: raw }, { taskKey: raw }], deletedAt: null },
      select: {
        ...taskMobileListSelect,
        createdById: true,
        deletedAt: true,
      },
    }),
  );
  if (!task) return null;
  if (!canViewTask(viewer, task)) return null;
  return { ...task, dueDate: toNullableDate(task.dueDate) };
}

const cachedListTasksForView = cachedQuery(
  (role: Role, viewerId: string, scope: TaskScope, filters: TaskFilters, take: number) => {
    const where = buildTaskWhere({ id: viewerId, role }, scope, filters);
    return withDbRetry(() =>
      db.task.findMany({
        where,
        orderBy: buildTaskOrder(filters),
        take,
        select: taskBoardSelect,
      }),
    );
  },
  ["tasks-view"],
  { revalidate: 60, tags: [CACHE_TAGS.tasks] },
  (rows) => rows.map(hydrateTaskListItem),
);

/** Unpaginated variant for board and calendar views (capped to keep pages responsive). */
export function listTasksForView(
  viewer: SessionUser,
  scope: TaskScope,
  filters: TaskFilters,
  extra?: Prisma.TaskWhereInput,
  take = 500,
) {
  if (extra) {
    const where = buildTaskWhere(viewer, scope, filters);
    return withDbRetry(() =>
      db.task.findMany({
        where: { AND: [where, extra] },
        orderBy: buildTaskOrder(filters),
        take,
        select: taskBoardSelect,
      }),
    );
  }
  const keyId = viewer.role === "ADMIN" && scope !== "mine" ? "" : viewer.id;
  return cachedListTasksForView(viewer.role, keyId, scope, filters, take);
}

const cachedTasksDueBetween = cachedQuery(
  (role: Role, viewerId: string, startIso: string, endIso: string, includeOpen: boolean) => {
    const visibility: Prisma.TaskWhereInput =
      role === "ADMIN"
        ? {}
        : includeOpen
          ? { OR: [{ assigneeId: viewerId }, openTaskWhere()] }
          : { assigneeId: viewerId };
    return withDbRetry(() =>
      db.task.findMany({
        where: {
          AND: [visibility, { isArchived: false, deletedAt: null, dueDate: { gte: new Date(startIso), lte: new Date(endIso) } }],
        },
        orderBy: [{ dueDate: "asc" }, { priority: "desc" }],
        select: taskCalendarSelect,
      }),
    );
  },
  ["tasks-due-between"],
  { revalidate: 60, tags: [CACHE_TAGS.tasks] },
  (rows) => rows.map((t) => ({ ...t, dueDate: toNullableDate(t.dueDate) })),
);

export function tasksDueBetween(viewer: SessionUser, start: Date, end: Date, includeOpen: boolean) {
  const keyId = viewer.role === "ADMIN" ? "" : viewer.id;
  return cachedTasksDueBetween(viewer.role, keyId, start.toISOString(), end.toISOString(), includeOpen);
}

export function dueSoonWhere(days = 7, now = new Date()): Prisma.TaskWhereInput {
  return {
    dueDate: { gte: startOfDay(now), lte: endOfDay(addDays(now, days)) },
    status: { notIn: CLOSED_STATUSES },
    isArchived: false,
    deletedAt: null,
  };
}

export const taskDetailInclude = {
  assignee: { select: { id: true, name: true, email: true, avatarColor: true, jobTitle: true } },
  createdBy: { select: { id: true, name: true, avatarColor: true } },
  tags: { select: { id: true, name: true, color: true }, orderBy: { name: "asc" } },
  comments: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      kind: true,
      body: true,
      createdAt: true,
      author: { select: { id: true, name: true, avatarColor: true, role: true } },
    },
  },
  activities: {
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      action: true,
      oldValue: true,
      newValue: true,
      createdAt: true,
      actor: { select: { id: true, name: true, avatarColor: true } },
      subjectUser: { select: { id: true, name: true } },
    },
  },
  attachments: {
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      fileName: true,
      mimeType: true,
      sizeBytes: true,
      createdAt: true,
      uploadedBy: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.TaskInclude;

export type TaskDetail = Prisma.TaskGetPayload<{ include: typeof taskDetailInclude }>;

function hydrateTaskDetail(t: TaskDetail): TaskDetail {
  return {
    ...t,
    dueDate: toNullableDate(t.dueDate),
    startDate: toNullableDate(t.startDate),
    completedAt: toNullableDate(t.completedAt),
    claimedAt: toNullableDate(t.claimedAt),
    createdAt: toDate(t.createdAt),
    updatedAt: toDate(t.updatedAt),
    comments: t.comments.map((c) => ({ ...c, createdAt: toDate(c.createdAt) })),
    activities: t.activities.map((a) => ({ ...a, createdAt: toDate(a.createdAt) })),
    attachments: t.attachments.map((a) => ({ ...a, createdAt: toDate(a.createdAt) })),
  };
}

export const getTaskByKey = cachedQuery(
  (taskKey: string) => withDbRetry(() => db.task.findUnique({ where: { taskKey }, include: taskDetailInclude })),
  ["task-by-key"],
  { revalidate: 60, tags: [CACHE_TAGS.tasks] },
  (t) => (t ? hydrateTaskDetail(t) : null),
);

/** Edit form payload. Skips comments, activity, and attachments the form never shows. */
export const getTaskForEdit = cachedQuery(
  (taskKey: string) => withDbRetry(() => db.task.findUnique({ where: { taskKey }, select: taskEditSelect })),
  ["task-for-edit"],
  { revalidate: 60, tags: [CACHE_TAGS.tasks] },
  (t) =>
    t
      ? {
          ...t,
          dueDate: toNullableDate(t.dueDate),
          startDate: toNullableDate(t.startDate),
        }
      : null,
);

export const binTaskSelect = {
  ...taskListSelect,
  deletedAt: true,
  deletedBy: { select: { id: true, name: true } },
} satisfies Prisma.TaskSelect;

export type BinTaskItem = Prisma.TaskGetPayload<{ select: typeof binTaskSelect }>;

function hydrateBinTask(t: BinTaskItem): BinTaskItem {
  return {
    ...hydrateTaskListItem(t),
    deletedAt: toNullableDate(t.deletedAt),
  };
}

/** Admin recycle bin. Caller must already have checked the viewer is an admin. */
export function listBinTasks() {
  return withDbRetry(async () => {
    const items = await db.task.findMany({
      where: { deletedAt: { not: null } },
      orderBy: { deletedAt: "desc" },
      select: binTaskSelect,
    });
    return items.map(hydrateBinTask);
  });
}

/** Filter and form dropdowns only need tag identity. */
export const listFilterTags = cachedQuery(
  () =>
    withDbRetry(() =>
      db.tag.findMany({
        orderBy: { name: "asc" },
        select: { id: true, name: true, color: true },
      }),
    ),
  ["tags-filter-list"],
  { revalidate: 300, tags: [CACHE_TAGS.tags] },
);

export const listTags = cachedQuery(
  () =>
    withDbRetry(() =>
      db.tag.findMany({
        orderBy: { name: "asc" },
        select: { id: true, name: true, color: true, _count: { select: { tasks: true } } },
      }),
    ),
  ["tags-list"],
  { revalidate: 300, tags: [CACHE_TAGS.tags, CACHE_TAGS.tasks] },
);
