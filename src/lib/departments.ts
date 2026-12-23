// src/lib/departments.ts
export const DEPARTMENTS = ["rd", "creatives"] as const;
export type Department = (typeof DEPARTMENTS)[number];

export const DEPARTMENT_SCHEMA: Record<Department, string> = {
  rd: "public",
  creatives: "creatives",
};

export const DEPARTMENT_LABEL: Record<Department, string> = {
  rd: "R&D Department",
  creatives: "Creatives",
};

const RD_HRIS_NAMES = new Set(["RESEARCH AND DEVELOPMENT", "RESEARCH & DEVELOPMENT"]);
const CREATIVES_HRIS_NAMES = new Set(["CREATIVES", "CREATIVE"]);

export function departmentFromHris(name: string | null | undefined): Department | null {
  const key = (name ?? "").trim().toUpperCase();
  if (RD_HRIS_NAMES.has(key)) return "rd";
  if (CREATIVES_HRIS_NAMES.has(key)) return "creatives";
  return null;
}

export const CREATIVES_ADMIN_EMPLOYEE_IDS = ["KG0751", "KG0089", "KG0833", "KG0001"] as const;

export function isCreativesAdminEmployeeId(id: string | null | undefined): boolean {
  const key = (id ?? "").trim().toUpperCase();
  return (CREATIVES_ADMIN_EMPLOYEE_IDS as readonly string[]).includes(key);
}

export function isDepartment(value: unknown): value is Department {
  return typeof value === "string" && (DEPARTMENTS as readonly string[]).includes(value);
}

/** Auto-join gives ADMIN only to the named Creatives IDs. R&D roles never change here. */
export function shouldAutoAdmin(department: Department, employeeId: string | null | undefined): boolean {
  return department === "creatives" && isCreativesAdminEmployeeId(employeeId);
}

/**
 * Department for a mobile request, from the first non-empty candidate (body, then header).
 * Accepts API codes (`rd`, `creatives`) or HRIS names. Nothing sent means `rd`, so older
 * app builds keep working; an unrecognised value returns `null` and must be rejected.
 */
export function resolveRequestDepartment(...candidates: unknown[]): Department | null {
  for (const raw of candidates) {
    if (raw === undefined || raw === null) continue;
    if (typeof raw !== "string") return null;
    const value = raw.trim();
    if (!value) continue;
    const code = value.toLowerCase();
    if (isDepartment(code)) return code;
    return departmentFromHris(value);
  }
  return "rd";
}

export type DepartmentAccount = { department: Department; role: string };

export type DepartmentChoice =
  | { mode: "pick"; options: Department[] }
  | { mode: "direct"; department: Department }
  | { mode: "none" };

/**
 * Admins of two or more departments pick one. Everyone else goes straight to their
 * department: the one they administer, else the preferred (HRIS) one, else the first account.
 */
export function chooseDepartment(
  accounts: DepartmentAccount[],
  preferred: Department | null = null,
): DepartmentChoice {
  const ordered = DEPARTMENTS.filter((d) => accounts.some((a) => a.department === d));
  if (!ordered.length) return { mode: "none" };
  const adminOf = ordered.filter((d) =>
    accounts.some((a) => a.department === d && a.role === "ADMIN"),
  );
  if (adminOf.length >= 2) return { mode: "pick", options: adminOf };
  if (adminOf.length === 1) return { mode: "direct", department: adminOf[0] };
  if (preferred && ordered.includes(preferred)) return { mode: "direct", department: preferred };
  return { mode: "direct", department: ordered[0] };
}

/** Tokens issued before departments existed carry no `dept` and only open R&D. */
export function sessionAllowsDepartment(tokenDept: Department | undefined, requested: Department): boolean {
  return (tokenDept ?? "rd") === requested;
}
