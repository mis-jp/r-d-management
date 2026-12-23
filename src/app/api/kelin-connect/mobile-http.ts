import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import type { SessionUser } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { dbFor } from "@/lib/db";
import { withDbRetry } from "@/lib/db-retry";
import { CACHE_TAGS, userCacheTag } from "@/lib/cache";
import { signSession, verifySession } from "@/lib/auth/token";
import { hashPassword } from "@/lib/auth/password";
import { AVATAR_COLORS } from "@/lib/constants";
import {
  resolveRequestDepartment,
  sessionAllowsDepartment,
  shouldAutoAdmin,
  type Department,
} from "@/lib/departments";
import { userPublicSelect } from "@/server/repositories/user-repository";
import { chooseKelinExchangeUser } from "@/lib/kelin-exchange-match";

export type MobileSessionUser = SessionUser & { department: Department };

/** Short names used in mobile error messages; R&D wording is unchanged for existing app builds. */
const ACCOUNT_LABEL: Record<Department, string> = { rd: "R&D", creatives: "Creatives" };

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
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-RD-Session, X-Department",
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

/**
 * Department for this request: body `department`, then `X-Department` header.
 * Missing means `rd` (older app builds); an unrecognised value is rejected with 403.
 */
export function requestDepartment(req: Request, body: Record<string, unknown> = {}): Department {
  const department = resolveRequestDepartment(body.department, req.headers.get("x-department"));
  if (!department) {
    throw Object.assign(new Error("Project Monitoring is not available for this department."), {
      status: 403,
    });
  }
  return department;
}

function cachedMobileSessionUser(userId: string, department: Department) {
  return unstable_cache(
    () =>
      withDbRetry(() =>
        dbFor(department).user.findUnique({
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
    ["mobile-session-user", department, userId],
    { revalidate: 45, tags: [CACHE_TAGS.users, userCacheTag(userId)] },
  )();
}

/** A token only opens the department it was issued for; tokens without `dept` are R&D. */
export async function resolveMobileUser(
  req: Request,
  department: Department = "rd",
): Promise<MobileSessionUser | null> {
  const token = getBearer(req);
  const payload = await verifySession(token ?? undefined);
  if (!payload) return null;
  if (!sessionAllowsDepartment(payload.dept, department)) return null;
  const user = await cachedMobileSessionUser(payload.sub, department);
  if (!user || !user.isActive || user.sessionVersion !== payload.ver) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    jobTitle: user.jobTitle,
    avatarColor: user.avatarColor,
    department,
  };
}

export async function requireMobileUser(
  req: Request,
  department: Department = "rd",
): Promise<MobileSessionUser> {
  const user = await resolveMobileUser(req, department);
  if (!user) {
    throw Object.assign(new Error("Unauthorized."), { status: 401 });
  }
  return user;
}

export async function issueMobileSession(userId: string, department: Department = "rd") {
  const client = dbFor(department);
  const user = await withDbRetry(() =>
    client.user.findUnique({
      where: { id: userId },
      select: { ...userPublicSelect, sessionVersion: true },
    }),
  );
  if (!user || !user.isActive) {
    throw Object.assign(new Error(`This ${ACCOUNT_LABEL[department]} account is deactivated.`), {
      status: 403,
    });
  }
  const token = await signSession({ sub: user.id, ver: user.sessionVersion, dept: department });
  const expiresAt = new Date(Date.now() + 400 * 24 * 60 * 60 * 1000).toISOString();
  void withDbRetry(() =>
    client.user.update({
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

function pickAvatarColor(seed: string) {
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

/** First Creatives login: create the account from HRIS data. Nobody knows the random password. */
async function autoJoinCreatives(input: { email: string; employeeId: string | null; name: string }) {
  const passwordHash = await hashPassword(randomBytes(32).toString("base64url"));
  return dbFor("creatives").user.create({
    data: {
      name: input.name.slice(0, 120),
      email: input.email,
      employeeId: input.employeeId,
      role: shouldAutoAdmin("creatives", input.employeeId) ? "ADMIN" : "EMPLOYEE",
      passwordHash,
      department: "Creatives",
      avatarColor: pickAvatarColor(input.email),
    },
    select: { ...userPublicSelect, sessionVersion: true },
  });
}

export async function findUserForKelinExchange(input: {
  emails: string[];
  employeeIds: string[];
  department?: Department;
  /** HRIS display name, used only when a Creatives account is auto-created. */
  name?: string | null;
}) {
  const department = input.department ?? "rd";
  const client = dbFor(department);
  const label = ACCOUNT_LABEL[department];
  const emails = [...new Set(input.emails.map((e) => e.trim().toLowerCase()).filter((e) => e.includes("@")))];
  const employeeIds = [
    ...new Set(input.employeeIds.map((e) => e.trim().toUpperCase()).filter(Boolean)),
  ];
  const accessRequired = () =>
    Object.assign(new Error(`${label} access required. Ask your ${label} Admin to add you.`), { status: 403 });

  if (!emails.length && !employeeIds.length) throw accessRequired();

  const rows = await withDbRetry(() =>
    client.user.findMany({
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
  let chosen = chooseKelinExchangeUser(active, { emails, employeeIds });
  if (!chosen && !rows.length && department === "creatives") {
    if (!emails.length) throw accessRequired();
    const employeeId = employeeIds[0] ?? null;
    const name = input.name?.trim() || employeeId || emails[0];
    chosen = await autoJoinCreatives({ email: emails[0], employeeId, name });
  }
  if (!chosen) {
    const deactivated = rows.some((row) => !row.isActive);
    if (!deactivated && active.length <= 1) throw accessRequired();
    throw Object.assign(
      new Error(
        deactivated
          ? `This ${label} account is deactivated.`
          : `${label} login matched more than one account. Ask your ${label} Admin to check your email and employee ID.`,
      ),
      { status: 403 },
    );
  }
  const token = await signSession({ sub: chosen.id, ver: chosen.sessionVersion, dept: department });
  const expiresAt = new Date(Date.now() + 400 * 24 * 60 * 60 * 1000).toISOString();
  void withDbRetry(() =>
    client.user.update({
      where: { id: chosen.id },
      data: { lastLoginAt: new Date() },
    }),
  ).catch((error) => console.error("[kelin-connect] lastLoginAt", error));
  return { token, user: mapUser(chosen), expiresAt };
}