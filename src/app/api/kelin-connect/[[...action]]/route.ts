import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { withDbRetry } from "@/lib/db-retry";
import { notFound } from "@/lib/errors";
import type { SessionUser } from "@/lib/auth/session";
import { daysLeftInBin } from "@/lib/bin";
import { revalidateTasks } from "@/lib/cache";
import {
  claimTask,
  createTask,
  deleteTask,
  getTaskForViewer,
  getAttachmentForViewer,
  listAttachmentsForViewer,
  listCommentsForViewer,
  purgeExpiredBinTasks,
  restoreTaskFromBin,
  setArchived,
  updateTask,
  updateWork,
  addAttachments,
  addComment,
  assignTask,
} from "@/server/services/task-service";
import { filesFromForm, readUpload } from "@/server/services/attachment-storage";
import { canComment, canUpdateWork, canViewTaskDiscussion } from "@/lib/permissions";
import { getMobileMetrics } from "@/server/services/metrics-service";
import { loadMobileHome } from "@/server/services/mobile-home-service";
import { listUsers } from "@/server/repositories/user-repository";
import {
  getMobileTask,
  listBinTasks,
  listMobileTasks,
} from "@/server/repositories/task-repository";
import {
  markAllRead,
  markRead,
  recentNotifications,
} from "@/server/services/notification-service";
import {
  corsHeaders,
  fail,
  findUserForKelinExchange,
  mapTask,
  mapUser,
  messageOf,
  ok,
  readJson,
  requestDepartment,
  requireMobileUser,
  resolveMobileUser,
  statusOf,
  type MobileSessionUser,
} from "../mobile-http";
import {
  chooseDepartment,
  DEPARTMENT_LABEL,
  departmentFromHris,
  type Department,
} from "@/lib/departments";
import { runInDepartment } from "@/lib/department-context";
import { departmentAccountsFor } from "@/server/services/department-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "sin1";
export const maxDuration = 60;

type Ctx = { params: Promise<{ action?: string[] }> };

function normalizeAction(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? "");
  return value.replace(/[^a-z0-9_]/gi, "").toLowerCase();
}

function collectEmails(body: Record<string, unknown>): string[] {
  const out: string[] = [];
  const push = (v: unknown) => {
    if (typeof v === "string" && v.includes("@")) out.push(v);
    if (Array.isArray(v)) for (const item of v) push(item);
  };
  push(body.emails);
  push(body.Emails);
  push(body.email);
  push(body.Email);
  push(body.EMAIL);
  return out;
}

function collectEmployeeIds(body: Record<string, unknown>): string[] {
  const out: string[] = [];
  const push = (v: unknown) => {
    if (typeof v === "string" && v.trim()) out.push(v.trim());
    if (Array.isArray(v)) for (const item of v) push(item);
  };
  push(body.employeeIds);
  push(body.employeeId);
  push(body.EMPLOYEEID);
  push(body.loginid);
  push(body.LOGINID);
  push(body.loginId);
  push(body.workcode);
  push(body.WORKCODE);
  return out;
}

function collectName(body: Record<string, unknown>): string | null {
  for (const v of [body.name, body.fullName, body.fullname, body.NAME, body.FULLNAME, body.employeeName]) {
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return null;
}

async function loadVisibleTask(user: SessionUser, idOrKey: string) {
  const raw = String(idOrKey || "").trim();
  if (!raw) throw notFound("Task not found.");
  let task = await getTaskForViewer(user, raw);
  if (!task) {
    const byId = await withDbRetry(() =>
      db.task.findUnique({ where: { id: raw }, select: { taskKey: true } }),
    );
    if (byId) task = await getTaskForViewer(user, byId.taskKey);
  }
  if (!task) throw notFound("Task not found.");
  return task;
}

async function loadMobileVisibleTask(user: SessionUser, idOrKey: string) {
  const raw = String(idOrKey || "").trim();
  if (!raw) throw notFound("Task not found.");
  const task = await getMobileTask(user, raw);
  if (!task) throw notFound("Task not found.");
  return task;
}

function mapNotification(n: {
  id: string;
  type: string;
  message: string;
  isRead: boolean;
  createdAt: Date;
  taskId?: string | null;
  task?: { taskKey: string } | null;
}) {
  return {
    id: n.id,
    type: n.type,
    message: n.message,
    isRead: n.isRead,
    createdAt: n.createdAt.toISOString(),
    taskId: n.taskId ?? null,
    taskKey: n.task?.taskKey ?? null,
  };
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

function mapComment(c: {
  id: string;
  taskId: string;
  authorId: string;
  authorName?: string;
  author?: { name: string };
  kind: string;
  body: string;
  createdAt: Date | string;
}) {
  return {
    id: c.id,
    taskId: c.taskId,
    authorId: c.authorId,
    authorName: c.authorName ?? c.author?.name ?? null,
    kind: c.kind,
    body: c.body,
    createdAt: new Date(c.createdAt).toISOString(),
  };
}

function mapAttachment(a: {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: Date | string;
  uploadedBy: { id: string; name: string };
}) {
  return {
    id: a.id,
    fileName: a.fileName,
    mimeType: a.mimeType,
    sizeBytes: a.sizeBytes,
    createdAt: new Date(a.createdAt).toISOString(),
    uploadedById: a.uploadedBy.id,
    uploadedByName: a.uploadedBy.name,
  };
}

/** Resolves the department once, then runs the action with every `db` call bound to it. */
async function route(req: NextRequest, ctx: Ctx) {
  const { action } = await ctx.params;
  const key = normalizeAction(action);
  const contentType = req.headers.get("content-type") || "";
  const isMultipart = req.method !== "GET" && contentType.toLowerCase().includes("multipart/form-data");
  const body = req.method === "GET" || isMultipart ? {} : await readJson(req);

  if (key === "health" || key === "") {
    return ok({
      ok: true,
      service: "rd-management-kelin",
      source: "website-neon",
      time: new Date().toISOString(),
    });
  }

  let department: Department;
  try {
    department = requestDepartment(req, body);
  } catch (err) {
    return fail(statusOf(err), messageOf(err));
  }
  return runInDepartment(department, () => handle(req, action, key, isMultipart, body, department));
}

async function handle(
  req: NextRequest,
  action: string[] | undefined,
  key: string,
  isMultipart: boolean,
  body: Record<string, unknown>,
  department: Department,
) {
  try {
    if (
      key === "auth_kelin_exchange" ||
      key === "auth_from_kelin" ||
      key === "auth_kelin"
    ) {
      const session = await findUserForKelinExchange({
        emails: collectEmails(body),
        employeeIds: collectEmployeeIds(body),
        department,
        name: collectName(body),
      });
      return ok(session);
    }

    if (key === "my_departments" || key === "departments") {
      const accounts = await departmentAccountsFor({
        emails: collectEmails(body),
        employeeIds: collectEmployeeIds(body),
      });
      const preferred = departmentFromHris(
        typeof body.hrisDepartment === "string" ? body.hrisDepartment : null,
      );
      return ok({
        departments: accounts.map((a) => ({
          department: a.department,
          label: DEPARTMENT_LABEL[a.department],
          role: a.role,
        })),
        choice: chooseDepartment(accounts, preferred),
      });
    }

    if (key === "auth_me") {
      const user = await resolveMobileUser(req, department);
      if (!user) return fail(401, "Unauthorized.");
      return ok({ user: mapUser({ ...user, isActive: true }) });
    }

    if (key === "home" || key === "bootstrap") {
      let sessionUser: MobileSessionUser | null = await resolveMobileUser(req, department);
      let issued: { token: string; expiresAt: string } | null = null;
      if (!sessionUser) {
        const session = await findUserForKelinExchange({
          emails: collectEmails(body),
          employeeIds: collectEmployeeIds(body),
          department,
          name: collectName(body),
        });
        sessionUser = {
          id: session.user.id,
          name: session.user.name,
          email: session.user.email,
          role: session.user.role === "ADMIN" ? "ADMIN" : "EMPLOYEE",
          jobTitle: session.user.jobTitle ?? null,
          avatarColor: null,
          department,
        };
        issued = { token: session.token, expiresAt: session.expiresAt };
      }
      const home = await loadMobileHome(sessionUser);
      return ok({
        user: mapUser({ ...sessionUser, isActive: true }),
        users: home.users.map(mapUser),
        myTasks: home.myTasks.map(mapTask),
        openTasks: home.openTasks.map(mapTask),
        allTasks: home.allTasks.map(mapTask),
        notifications: home.notifications.map(mapNotification),
        metrics: home.metrics,
        ...(issued ?? {}),
      });
    }

    const user = await requireMobileUser(req, department);

    switch (key) {
      case "users_list": {
        const q = typeof body.q === "string" ? body.q : undefined;
        const role =
          body.role === "ADMIN" || body.role === "EMPLOYEE" ? body.role : undefined;
        const activeOnly = body.active !== false && body.active !== 0;
        const rows = await listUsers({
          q,
          role,
          status: activeOnly ? "active" : undefined,
        });
        return ok(rows.map(mapUser));
      }
      case "tasks_list": {
        const mine = body.mine === true || body.mine === 1;
        const open = body.open === true || body.open === 1;
        const limit = Math.min(Number(body.limit || 200), 200);
        if (open) {
          const items = await listMobileTasks(user, "open", limit);
          return ok(items.map(mapTask));
        }
        const scope = mine || user.role !== "ADMIN" ? "mine" : "all";
        const items = await listMobileTasks(user, scope, limit);
        return ok(items.map(mapTask));
      }
      case "tasks_get": {
        const task = await loadMobileVisibleTask(user, String(body.id || body.key || ""));
        const [attachments, comments] = await Promise.all([
          listAttachmentsForViewer(user, task.id),
          listCommentsForViewer(user, task.id),
        ]);
        return ok({
          ...mapTask(task as never),
          attachments: attachments.map(mapAttachment),
          comments: comments.map(mapComment),
          canUpload: canUpdateWork(user, task),
          canComment: canComment(user, task) && canViewTaskDiscussion(user, task),
          canViewDiscussion: canViewTaskDiscussion(user, task),
        });
      }
      case "tasks_create": {
        if (user.role !== "ADMIN") return fail(403, "Admin access required.");
        const assigneeId =
          typeof body.assigneeId === "string" && body.assigneeId.trim()
            ? body.assigneeId.trim()
            : undefined;
        const created = await createTask(user, {
          title: String(body.title || ""),
          description: typeof body.description === "string" ? body.description : undefined,
          priority: (body.priority as "LOW" | "NORMAL" | "HIGH" | "URGENT") || "NORMAL",
          status: "NOT_STARTED",
          assignmentMode: assigneeId ? "ASSIGN" : "OPEN",
          assigneeId,
          "tagIds[]": [],
          newTags: [],
        });
        revalidateTasks();
        const full = await loadVisibleTask(user, created.taskKey);
        return ok(mapTask(full as never), 201);
      }
      case "tasks_update": {
        const existing = await loadVisibleTask(user, String(body.id || body.key || ""));
        if (body.assigneeId !== undefined && user.role === "ADMIN") {
          const assigneeId = body.assigneeId === null ? "" : String(body.assigneeId || "");
          if (assigneeId) await assignTask(user, existing.id, assigneeId);
        }
        if (body.title || body.description || body.priority) {
          await updateTask(user, {
            taskId: existing.id,
            title: String(body.title || existing.title),
            description:
              typeof body.description === "string"
                ? body.description
                : existing.description ?? undefined,
            priority: (body.priority as never) || existing.priority,
            "tagIds[]": [],
            newTags: [],
          });
        }
        if (body.status || body.progress != null) {
          await updateWork(user, existing.id, {
            status: body.status ? (String(body.status) as never) : undefined,
            progress: body.progress != null ? Number(body.progress) : undefined,
          });
        }
        revalidateTasks();
        const refreshed = await loadVisibleTask(user, existing.taskKey);
        return ok(mapTask(refreshed as never));
      }
      case "tasks_claim": {
        const existing = await loadVisibleTask(user, String(body.id || body.key || ""));
        const claimed = await claimTask(user, existing.id);
        revalidateTasks();
        const refreshed = await loadVisibleTask(user, claimed.taskKey);
        return ok(mapTask(refreshed as never));
      }
      case "tasks_archive": {
        if (user.role !== "ADMIN") return fail(403, "Admin access required.");
        const existing = await loadVisibleTask(user, String(body.id || body.key || ""));
        const archived = body.archived !== false && body.archived !== 0 && body.archived !== "false";
        await setArchived(user, existing.id, archived);
        revalidateTasks();
        if (archived) return ok({ ok: true, taskKey: existing.taskKey, archived: true });
        const refreshed = await loadVisibleTask(user, existing.taskKey);
        return ok(mapTask(refreshed as never));
      }
      case "tasks_delete":
      case "tasks_bin": {
        if (user.role !== "ADMIN") return fail(403, "Admin access required.");
        const existing = await loadVisibleTask(user, String(body.id || body.key || ""));
        const result = await deleteTask(user, existing.id);
        revalidateTasks();
        return ok({ ok: true, taskKey: result.taskKey, deleted: true });
      }
      case "tasks_restore": {
        if (user.role !== "ADMIN") return fail(403, "Admin access required.");
        const raw = String(body.id || body.key || "").trim();
        if (!raw) return fail(400, "Task id is required.");
        let taskId = raw;
        const byKey = await withDbRetry(() => db.task.findUnique({ where: { taskKey: raw }, select: { id: true } }));
        if (byKey) taskId = byKey.id;
        const restored = await restoreTaskFromBin(user, taskId);
        revalidateTasks();
        const refreshed = await loadVisibleTask(user, restored.taskKey);
        return ok(mapTask(refreshed as never));
      }
      case "tasks_bin_list": {
        if (user.role !== "ADMIN") return fail(403, "Admin access required.");
        await purgeExpiredBinTasks().catch((error) => console.error("[bin-purge]", error));
        const rows = await listBinTasks();
        return ok(
          rows.map((task) =>
            mapTask({
              ...task,
              daysLeftInBin: task.deletedAt ? daysLeftInBin(task.deletedAt) : 0,
            }),
          ),
        );
      }
      case "tasks_status": {
        const existing = await loadVisibleTask(user, String(body.id || body.key || ""));
        await updateWork(user, existing.id, {
          status: String(body.status || "") as never,
          progress: body.progress != null ? Number(body.progress) : undefined,
        });
        revalidateTasks();
        const refreshed = await loadVisibleTask(user, existing.taskKey);
        return ok(mapTask(refreshed as never));
      }
      case "notifications_list": {
        const rows = await recentNotifications(user.id, Number(body.limit || 50));
        return ok(rows.map(mapNotification));
      }
      case "notifications_read": {
        if (Array.isArray(body.ids) && body.ids.length) {
          for (const id of body.ids) await markRead(user.id, String(id));
        } else {
          await markAllRead(user.id);
        }
        return ok({ ok: true });
      }
      case "metrics_summary": {
        return ok(await getMobileMetrics(user));
      }
      case "comments_list": {
        const task = await loadMobileVisibleTask(
          user,
          String(body.taskId || body.id || body.key || ""),
        );
        const rows = await listCommentsForViewer(user, task.id);
        return ok(rows.map(mapComment));
      }
      case "comments_add": {
        const text = String(body.body || "").trim();
        if (!text) return fail(400, "taskId and body are required.");
        const existing = await loadMobileVisibleTask(
          user,
          String(body.taskId || body.id || body.key || ""),
        );
        const kind = body.kind === "PROGRESS_UPDATE" ? "PROGRESS_UPDATE" : "COMMENT";
        await addComment(user, existing.id, kind, text);
        const created = await withDbRetry(() =>
          db.comment.findFirst({
            where: { taskId: existing.id, authorId: user.id },
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              taskId: true,
              authorId: true,
              kind: true,
              body: true,
              createdAt: true,
              author: { select: { name: true } },
            },
          }),
        );
        if (!created) return fail(500, "Comment was not saved.");
        return ok(mapComment(created), 201);
      }
      case "attachments_list": {
        const task = await loadMobileVisibleTask(
          user,
          String(body.taskId || body.id || body.key || ""),
        );
        const rows = await listAttachmentsForViewer(user, task.id);
        return ok(rows.map(mapAttachment));
      }
      case "attachments_upload": {
        if (!isMultipart) return fail(400, "Upload the file as multipart form data.");
        const form = await req.formData();
        const existing = await loadMobileVisibleTask(
          user,
          String(form.get("taskId") || form.get("id") || form.get("key") || ""),
        );
        const files = filesFromForm(form);
        if (!files.length) return fail(400, "Choose at least one file.");
        await addAttachments(user, existing.id, files);
        revalidateTasks();
        const rows = await listAttachmentsForViewer(user, existing.id);
        return ok(rows.map(mapAttachment), 201);
      }
      case "attachments_download":
      case "attachments_get": {
        const attachmentId = String(body.id || req.nextUrl.searchParams.get("id") || "").trim();
        if (!attachmentId) return fail(400, "Attachment id is required.");
        const attachment = await getAttachmentForViewer(user, attachmentId);
        if (!attachment) return fail(404, "Attachment not found.");
        let bytes: Buffer;
        try {
          bytes = await readUpload(attachment.storageKey, attachment.data);
        } catch {
          return fail(404, "File is missing from storage.");
        }
        const inline = req.nextUrl.searchParams.get("inline") === "1";
        return new Response(new Uint8Array(bytes), {
          headers: {
            ...corsHeaders(),
            "Content-Type": attachment.mimeType,
            "Content-Length": String(bytes.length),
            "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
          },
        });
      }
      default:
        return fail(404, `Unknown action: ${action}`);
    }
  } catch (err) {
    console.error("[kelin-connect]", key, err);
    return fail(statusOf(err), messageOf(err));
  }
}

export async function GET(req: NextRequest, ctx: Ctx) {
  return route(req, ctx);
}

export async function POST(req: NextRequest, ctx: Ctx) {
  return route(req, ctx);
}