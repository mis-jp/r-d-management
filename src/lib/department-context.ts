import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { cookies } from "next/headers";
import type { Department } from "@/lib/departments";
import { SESSION_COOKIE, verifySession } from "@/lib/auth/token";

const departmentStorage = new AsyncLocalStorage<Department>();

/** Runs `fn` with every `db` call inside it bound to `department`. */
export function runInDepartment<T>(department: Department, fn: () => T): T {
  return departmentStorage.run(department, fn);
}

function isOutsideRequestScope(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /outside a request scope/i.test(message);
}

/**
 * Department for the current work: an explicit `runInDepartment` scope first, then the
 * signed session cookie. Scripts and tests outside a request default to R&D.
 * Inside `unstable_cache` the scope must be set by the caller (see `cachedQuery`), so
 * a missing scope there throws instead of silently reading R&D data.
 */
export async function currentDepartment(): Promise<Department> {
  const scoped = departmentStorage.getStore();
  if (scoped) return scoped;
  let token: string | undefined;
  try {
    token = (await cookies()).get(SESSION_COOKIE)?.value;
  } catch (error) {
    if (isOutsideRequestScope(error)) return "rd";
    throw error;
  }
  const session = await verifySession(token);
  return session?.dept ?? "rd";
}
