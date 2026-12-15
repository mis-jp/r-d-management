import { NextResponse } from "next/server";
import type { SessionUser } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { db } from "@/lib/db";
import { withDbRetry } from "@/lib/db-retry";
import { signSession, verifySession } from "@/lib/auth/token";
import { userPublicSelect } from "@/server/repositories/user-repository";

export type ApiOk<T> = { status: "success"; success: true; data: T };
export type ApiErr = { status: "error"; success: false; message: string };

export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ status: "success", success: true, data } satisfies ApiOk<T>, {
    status,
    headers: corsHeaders(),
  });
}

export function fail(status: number, message: string) {
  return NextResponse.json(
    { status: "error", success: false, message } satisfies ApiErr,
    { status, headers: corsHeaders() },
  );
}

export function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-RD-Session",
  };
}

export function mapUser(u: {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  jobTitle?: string | null;
  department?: string | null;
  employeeId?: string | null;
}) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role === "ADMIN" ? "ADMIN" : "EMPLOYEE",
    isActive: u.isActive,
    jobTitle: u.jobTitle ?? null,
    department: u.department ?? null,
    employeeId: u.employeeId ?? null,
  };
}

export function mapTask(t: {
  id: string;
  taskKey: string;
  title: string;
  status: string;
  priority: string;
  progress?: number | null;
  description?: string | null;
  dueDate?: Date | string | null;
  assigneeId?: string | null;
  assignee?: { name?: string | null } | null;
  createdBy?: { name?: string | null } | null;
}) {
  return {
    id: t.id,
    key: t.taskKey,
    taskKey: t.taskKey,
    title: t.title,
    status: t.status,
    priority: t.priority,
    progress: t.progress ?? 0,
    description: t.description ?? null,
    dueAt: t.dueDate ? new Date(t.dueDate).toISOString() : null,
    dueDate: t.dueDate ? new Date(t.dueDate).toISOString() : null,
    assigneeId: t.assigneeId ?? null,
    assigneeName: t.assignee?.name ?? null,
    createdByName: t.createdBy?.name ?? null,
  };
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const raw = await req.json();
    return raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function getBearer(req: Request): string | null {
  const auth = req.headers.get("authorization") || req.headers.get("Authorization");
  if (auth && /^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, "").trim();
  const alt = req.headers.get("x-rd-session");
  return alt?.trim() || null;
}

export async function resolveMobileUser(req: Request): Promise<SessionUser | null> {
  const token = getBearer(req);
  const payload = await verifySession(token ?? undefined);
  if (!payload) return null;
  const user = await withDbRetry(() =>
    db.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        jobTitle: true,
        avatarColor: true,
        sessionVersion: true,
      },
    }),
  );
  if (!user || !user.isActive || user.sessionVersion !== payload.ver) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    jobTitle: user.jobTitle,
    avatarColor: user.avatarColor,
  };
}

export async function requireMobileUser(req: Request): Promise<SessionUser> {
  const user = await resolveMobileUser(req);
  if (!user) {
    throw Object.assign(new Error("Unauthorized."), { status: 401 });
  }
  return user;
}

export async function issueMobileSession(userId: string) {
  const user = await withDbRetry(() =>
    db.user.findUnique({
      where: { id: userId },
      select: { ...userPublicSelect, sessionVersion: true },
    }),
  );
  if (!user || !user.isActive) {
    throw Object.assign(new Error("This R&D account is deactivated."), { status: 403 });
  }
  const token = await signSession({ sub: user.id, ver: user.sessionVersion });
  const expiresAt = new Date(Date.now() + 400 * 24 * 60 * 60 * 1000).toISOString();
  await withDbRetry(() =>
    db.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    }),
  );
  return { token, user: mapUser(user), expiresAt };
}

export function statusOf(err: unknown): number {
  if (err instanceof AppError) {
    if (err.code === "UNAUTHORIZED") return 401;
    if (err.code === "FORBIDDEN") return 403;
    if (err.code === "NOT_FOUND") return 404;
    if (err.code === "CONFLICT") return 409;
    return 400;
  }
  const s = (err as { status?: number })?.status;
  return typeof s === "number" && s >= 400 && s < 600 ? s : 500;
}

export function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message;
  return "Request failed";
}

export async function findUserForKelinExchange(input: {
  emails: string[];
  employeeIds: string[];
}) {
  const emails = [...new Set(input.emails.map((e) => e.trim().toLowerCase()).filter((e) => e.includes("@")))];
  const employeeIds = [
    ...new Set(input.employeeIds.map((e) => e.trim().toUpperCase()).filter(Boolean)),
  ];

  let best: Awaited<ReturnType<typeof issueMobileSession>> | null = null;
  let lastErr: unknown;

  for (const email of emails) {
    try {
      const row = await withDbRetry(() =>
        db.user.findFirst({
          where: { email: { equals: email, mode: "insensitive" } },
          select: { id: true, role: true, isActive: true },
        }),
      );
      if (!row) {
        lastErr = Object.assign(new Error("R&D access required. Ask your R&D Admin to add you."), {
          status: 403,
        });
        continue;
      }
      if (!row.isActive) {
        lastErr = Object.assign(new Error("This R&D account is deactivated."), { status: 403 });
        continue;
      }
      const session = await issueMobileSession(row.id);
      if (session.user.role === "ADMIN") return session;
      best ??= session;
    } catch (err) {
      lastErr = err;
    }
  }

  for (const employeeId of employeeIds) {
    try {
      const row = await withDbRetry(() =>
        db.user.findFirst({
          where: { employeeId: { equals: employeeId, mode: "insensitive" } },
          select: { id: true, role: true, isActive: true },
        }),
      );
      if (!row?.isActive) {
        lastErr = Object.assign(new Error("R&D access required. Ask your R&D Admin to add you."), {
          status: 403,
        });
        continue;
      }
      const session = await issueMobileSession(row.id);
      if (session.user.role === "ADMIN") return session;
      best ??= session;
    } catch (err) {
      lastErr = err;
    }
  }

  if (best) return best;
  throw (
    lastErr ??
    Object.assign(new Error("R&D access required. Ask your R&D Admin to add you."), { status: 403 })
  );
}