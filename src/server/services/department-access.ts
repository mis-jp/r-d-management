import "server-only";
import { randomBytes } from "node:crypto";
import { unstable_cache } from "next/cache";
import { hashPassword } from "@/lib/auth/password";
import { CACHE_TAGS, userCacheTag } from "@/lib/cache";
import { AVATAR_COLORS } from "@/lib/constants";
import { dbFor } from "@/lib/db";
import { withDbRetry } from "@/lib/db-retry";
import {
  chooseDepartment,
  DEPARTMENTS,
  isCreativesAdminEmployeeId,
  type Department,
  type DepartmentChoice,
} from "@/lib/departments";

export type DepartmentAccountRow = {
  department: Department;
  /** Empty when the account is not created yet (see `pending`). */
  userId: string;
  role: "ADMIN" | "EMPLOYEE";
  sessionVersion: number;
  /** Configured Creatives admin without a Creatives row yet; created on first pick. */
  pending?: true;
};

/**
 * Active accounts for one person across departments, matched by employee ID first,
 * then by email. Ambiguous matches inside a department are skipped.
 */
export async function departmentAccountsFor(identity: {
  emails: string[];
  employeeIds: string[];
}): Promise<DepartmentAccountRow[]> {
  const emails = [...new Set(identity.emails.map((e) => e.trim().toLowerCase()).filter((e) => e.includes("@")))];
  const employeeIds = [...new Set(identity.employeeIds.map((e) => e.trim().toUpperCase()).filter(Boolean))];
  if (!emails.length && !employeeIds.length) return [];

  const perDepartment = await Promise.all(
    DEPARTMENTS.map(async (department) => {
      let rows;
      try {
        rows = await withDbRetry(() =>
          dbFor(department).user.findMany({
            where: {
              isActive: true,
              OR: [
                ...employeeIds.map((employeeId) => ({ employeeId: { equals: employeeId, mode: "insensitive" as const } })),
                ...emails.map((email) => ({ email: { equals: email, mode: "insensitive" as const } })),
              ],
            },
            select: { id: true, role: true, sessionVersion: true, email: true, employeeId: true },
          }),
        );
      } catch (error) {
        if (department === "rd") throw error;
        console.error(`[department-access] ${department} lookup skipped`, error);
        return [];
      }
      const byId = rows.filter((r) => employeeIds.includes((r.employeeId ?? "").toUpperCase()));
      const byEmail = rows.filter((r) => emails.includes(r.email.toLowerCase()));
      const match = byId.length === 1 ? byId[0] : byId.length === 0 && byEmail.length === 1 ? byEmail[0] : null;
      return match
        ? [{ department, userId: match.id, role: match.role, sessionVersion: match.sessionVersion }]
        : [];
    }),
  );
  const accounts: DepartmentAccountRow[] = perDepartment.flat();

  const hasCreatives = accounts.some((a) => a.department === "creatives");
  if (!hasCreatives && accounts.length && employeeIds.some(isCreativesAdminEmployeeId)) {
    accounts.push({ department: "creatives", userId: "", role: "ADMIN", sessionVersion: 0, pending: true });
  }
  return accounts;
}

/** Same person's accounts, starting from a signed-in user in one department. */
export async function departmentAccountsForUser(
  department: Department,
  userId: string,
): Promise<DepartmentAccountRow[]> {
  const me = await withDbRetry(() =>
    dbFor(department).user.findUnique({ where: { id: userId }, select: { email: true, employeeId: true } }),
  );
  if (!me) return [];
  return departmentAccountsFor({
    emails: [me.email],
    employeeIds: me.employeeId ? [me.employeeId] : [],
  });
}

function pickAvatarColor(seed: string) {
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

/**
 * Creates the Creatives admin account for a configured Creatives admin the first time
 * they open Creatives, copying name/email/employee ID from their current account.
 */
export async function ensureDepartmentAccount(
  account: DepartmentAccountRow,
  source: { department: Department; userId: string },
): Promise<DepartmentAccountRow> {
  if (!account.pending) return account;
  const me = await withDbRetry(() =>
    dbFor(source.department).user.findUnique({
      where: { id: source.userId },
      select: { name: true, email: true, employeeId: true, jobTitle: true, phone: true },
    }),
  );
  if (!me || !isCreativesAdminEmployeeId(me.employeeId)) throw new Error("Not a Creatives admin.");

  const client = dbFor(account.department);
  const existing = await withDbRetry(() =>
    client.user.findFirst({
      where: { OR: [{ employeeId: me.employeeId! }, { email: me.email.toLowerCase() }] },
      select: { id: true, role: true, sessionVersion: true },
    }),
  );
  if (existing) {
    return { department: account.department, userId: existing.id, role: existing.role, sessionVersion: existing.sessionVersion };
  }

  const created = await withDbRetry(async () =>
    client.user.create({
      data: {
        name: me.name.slice(0, 120),
        email: me.email.toLowerCase(),
        employeeId: me.employeeId,
        role: "ADMIN",
        passwordHash: await hashPassword(randomBytes(32).toString("base64url")),
        jobTitle: me.jobTitle,
        phone: me.phone,
        department: "Creatives",
        avatarColor: pickAvatarColor(me.email),
      },
      select: { id: true, role: true, sessionVersion: true },
    }),
  );
  return { department: account.department, userId: created.id, role: created.role, sessionVersion: created.sessionVersion };
}

/** Whether the signed-in user picks a department (admin of 2+), cached briefly for the app shell. */
export function departmentChoiceForUser(department: Department, userId: string): Promise<DepartmentChoice> {
  return unstable_cache(
    async () => chooseDepartment(await departmentAccountsForUser(department, userId), department),
    ["department-choice-v2", department, userId],
    { revalidate: 120, tags: [CACHE_TAGS.users, userCacheTag(userId)] },
  )();
}
