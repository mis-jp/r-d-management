import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { unstable_cache } from "next/cache";
import { dbFor } from "@/lib/db";
import type { Department } from "@/lib/departments";
import { withDbRetry } from "@/lib/db-retry";
import { CACHE_TAGS, userCacheTag } from "@/lib/cache";
import { SESSION_COOKIE, sessionCookieOptions, signSession, verifySession } from "./token";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  jobTitle: string | null;
  avatarColor: string | null;
};

export async function createSession(userId: string, sessionVersion: number, department: Department = "rd") {
  const token = await signSession({ sub: userId, ver: sessionVersion, dept: department });
  const store = await cookies();
  store.set(SESSION_COOKIE, token, sessionCookieOptions());
}

export async function destroySession() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

/**
 * Resolves the signed-in user from the session cookie. Role and active state always
 * come from the database (cached briefly and invalidated on account/password changes),
 * never from the token or the browser.
 */
function fetchSessionUser(userId: string, department: Department) {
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
    ["session-user", department, userId],
    { revalidate: 60, tags: [CACHE_TAGS.users, userCacheTag(userId)] },
  )();
}

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const store = await cookies();
  const payload = await verifySession(store.get(SESSION_COOKIE)?.value);
  if (!payload) return null;

  try {
    const user = await fetchSessionUser(payload.sub, payload.dept);
    if (!user || !user.isActive || user.sessionVersion !== payload.ver) return null;

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      jobTitle: user.jobTitle,
      avatarColor: user.avatarColor,
    };
  } catch {
    // Database briefly offline — treat as signed out so public pages still render.
    return null;
  }
});

/** For pages and layouts: redirects to login when there is no valid session. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** For admin-only pages: employees are sent back to their dashboard. */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect("/dashboard?denied=1");
  return user;
}
