import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { withDbRetry } from "@/lib/db-retry";
import { resolveRange } from "@/lib/date-range";
import { notFound } from "@/lib/errors";
import type { SessionUser } from "@/lib/auth/session";
import {
  claimTask,
  createTask,
  getTaskForViewer,
  updateTask,
  updateWork,
  addComment,
  assignTask,
} from "@/server/services/task-service";
import { getAdminDashboard, getEmployeeDashboard } from "@/server/services/metrics-service";
import { listUsers } from "@/server/repositories/user-repository";
import { listOpenTasks, listTasks } from "@/server/repositories/task-repository";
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
  requireMobileUser,
  resolveMobileUser,
  statusOf,
} from "../mobile-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

async function handle(req: NextRequest, ctx: Ctx) {
  const { action } = await ctx.params;
  const key = normalizeAction(action);
  const body = req.method === "GET" ? {} : await readJson(req);

  try {
    if (key === "health" || key === "") {
      return ok({
        ok: true,
        service: "rd-management-kelin",
        source: "website-neon",
        time: new Date().toISOString(),
      });
    }

    if (
      key === "auth_kelin_exchange" ||
      key === "auth_from_kelin" ||
      key === "auth_kelin"
    ) {
      const session = await findUserForKelinExchange({
        emails: collectEmails(body),
        employeeIds: collectEmployeeIds(body),
      });
      return ok(session);
    }

    if (key === "auth_me") {
      const user = await resolveMobileUser(req);
      if (!user) return fail(401, "Unauthorized.");
      return ok({ user: mapUser({ ...user, isActive: true }) });
    }

    const user = await requireMobileUser(req);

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
        const status = typeof body.status === "string" ? body.status : undefined;
        const q = typeof body.q === "string" ? body.q : undefined;
        const limit = Number(body.limit || 200);
        if (open) {
          const res = await listOpenTasks(
            user,
            { page: 1, status: status as never, q },
            Math.min(limit, 200),
          );
          return ok(res.items.map(mapTask));
        }
        const scope = mine || user.role !== "ADMIN" ? "mine" : "all";
        const res = await listTasks(
          user,
          scope,
          { page: 1, status: status as never, q },
          Math.min(limit, 200),
        );
        return ok(res.items.map(mapTask));
      }
      case "tasks_get": {
        const task = await loadVisibleTask(user, String(body.id || body.key || ""));
        return ok(mapTask(task as never));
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
        const refreshed = await loadVisibleTask(user, existing.taskKey);
        return ok(mapTask(refreshed as never));
      }
      case "tasks_claim": {
        const existing = await loadVisibleTask(user, String(body.id || body.key || ""));
        const claimed = await claimTask(user, existing.id);
        const refreshed = await loadVisibleTask(user, claimed.taskKey);
        return ok(mapTask(refreshed as never));
      }
      case "tasks_status": {
        const existing = await loadVisibleTask(user, String(body.id || body.key || ""));
        await updateWork(user, existing.id, {
          status: String(body.status || "") as never,
          progress: body.progress != null ? Number(body.progress) : undefined,
        });
        const refreshed = await loadVisibleTask(user, existing.taskKey);
        return ok(mapTask(refreshed as never));
      }
      case "notifications_list": {
        const rows = await recentNotifications(user.id, Number(body.limit || 50));
        return ok(
          rows.map((n) => ({
            id: n.id,
            type: n.type,
            message: n.message,
            isRead: n.isRead,
            createdAt: n.createdAt.toISOString(),
            taskKey: n.task?.taskKey ?? null,
          })),
        );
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
        const range = resolveRange("30d");
        if (user.role === "ADMIN") {
          const dash = await getAdminDashboard(range);
          return ok({
            totals: {
              total: dash.counts.active + dash.counts.completed,
              completed: dash.counts.completed,
              inProgress: dash.counts.inProgress,
              inReview: dash.counts.inReview,
              notStarted: dash.counts.open,
              openUnassigned: dash.counts.open,
              overdue: dash.counts.overdue,
            },
            byUser: dash.workload.map((w) => ({
              userId: w.id,
              name: w.name,
              active: w.active,
              overdue: w.overdue,
              completed: w.completedInRange,
            })),
          });
        }
        const dash = await getEmployeeDashboard(user.id, range);
        return ok({
          totals: {
            total: dash.counts.active + dash.counts.completedInRange,
            completed: dash.counts.completedInRange,
            inProgress: dash.counts.active,
            inReview: 0,
            notStarted: 0,
            openUnassigned: dash.counts.openAvailable,
            overdue: dash.counts.overdue,
          },
          byUser: [],
        });
      }
      case "comments_add": {
        const taskId = String(body.taskId || "");
        const text = String(body.body || "");
        const comment = await addComment(user, taskId, "COMMENT", text);
        return ok(comment, 201);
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
  return handle(req, ctx);
}

export async function POST(req: NextRequest, ctx: Ctx) {
  return handle(req, ctx);
}