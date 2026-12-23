import { NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import type { SessionUser } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { db } from "@/lib/db";
import { withDbRetry } from "@/lib/db-retry";
import { CACHE_TAGS, userCacheTag } from "@/lib/cache";
import { signSession, verifySession } from "@/lib/auth/token";
import { userPublicSelect } from "@/server/repositories/user-repository";
import { chooseKelinExchangeUser } from "@/lib/kelin-exchange-match";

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
  isArchived?: boolean | null;
  deletedAt?: Date | string | null;
  deletedBy?: { name?: string | null } | null;
  daysLeftInBin?: number | null;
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
    isArchived: t.isArchived === true,
    deletedAt: t.deletedAt ? new Date(t.deletedAt).toISOString() : null,
    deletedByName: t.deletedBy?.name ?? null,
    daysLeftInBin: t.daysLeftInBin ?? null,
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

function cachedMobileSessionUser(userId: string) {
  return unstable_cache(
    () =>
      withDbRetry(() =>
        db.user.findUnique({
          where: { id: userId },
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
      ),
    ["mobile-session-user", userId],
    { revalidate: 45, tags: [CACHE_TAGS.users, userCacheTag(userId)] },
  )();
}

export async function resolveMobileUser(req: Request): Promise<SessionUser | null> {
  const token = getBearer(req);
  const payload = await verifySession(token ?? undefined);
  if (!payload) return null;
  const user = await cachedMobileSessionUser(payload.sub);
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
  void withDbRetry(() =>
    db.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    }),
  ).catch((error) => console.error("[kelin-connect] lastLoginAt", error));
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

  if (!emails.length && !employeeIds.length) {
    throw Object.assign(new Error("R&D access required. Ask your R&D Admin to add you."), { status: 403 });
  }

  const rows = await withDbRetry(() =>
    db.user.findMany({
      where: {
        OR: [
          ...emails.map((email) => ({ email: { equals: email, mode: "insensitive" as const } })),
          ...employeeIds.map((employeeId) => ({
            employeeId: { equals: employeeId, mode: "insensitive" as const },
          })),
        ],
      },
      select: { ...userPublicSelect, sessionVersion: true },
    }),
  );

  const active = rows.filter((row) => row.isActive);
  const chosen = chooseKelinExchangeUser(active, { emails, employeeIds });
  if (!chosen) {
    const deactivated = rows.some((row) => !row.isActive);
    throw Object.assign(
      new Error(
        deactivated
          ? "This R&D account is deactivated."
          : active.length > 1
            ? "R&D login matched more than one account. Ask your R&D Admin to check your email and employee ID."
            : "R&D access required. Ask your R&D Admin to add you.",
      ),
      { status: 403 },
    );
  }
  const token = await signSession({ sub: chosen.id, ver: chosen.sessionVersion });
  const expiresAt = new Date(Date.now() + 400 * 24 * 60 * 60 * 1000).toISOString();
  void withDbRetry(() =>
    db.user.update({
      where: { id: chosen.id },
      data: { lastLoginAt: new Date() },
    }),
  ).catch((error) => console.error("[kelin-connect] lastLoginAt", error));
  return { token, user: mapUser(chosen), expiresAt };
}