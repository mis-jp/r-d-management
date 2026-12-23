import "server-only";
import { unstable_cache } from "next/cache";
import { CACHE_TAGS, userCacheTag } from "@/lib/cache";
import { dbFor } from "@/lib/db";
import { withDbRetry } from "@/lib/db-retry";
import { chooseDepartment, DEPARTMENTS, type Department, type DepartmentChoice } from "@/lib/departments";

export type DepartmentAccountRow = {
  department: Department;
  userId: string;
  role: "ADMIN" | "EMPLOYEE";
  sessionVersion: number;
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
  return perDepartment.flat();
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

/** Whether the signed-in user picks a department (admin of 2+), cached briefly for the app shell. */
export function departmentChoiceForUser(department: Department, userId: string): Promise<DepartmentChoice> {
  return unstable_cache(
    async () => chooseDepartment(await departmentAccountsForUser(department, userId), department),
    ["department-choice", department, userId],
    { revalidate: 120, tags: [CACHE_TAGS.users, userCacheTag(userId)] },
  )();
}
