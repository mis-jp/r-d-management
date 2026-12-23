import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { withDbRetry } from "@/lib/db-retry";
import { CACHE_TAGS, cachedQuery, toDate, toNullableDate } from "@/lib/cache";

/** Public user fields. Password hashes are never selected outside the auth service. */
export const userPublicSelect = {
  id: true,
  name: true,
  email: true,
  employeeId: true,
  role: true,
  isActive: true,
  jobTitle: true,
  department: true,
  phone: true,
  bio: true,
  avatarColor: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

export type PublicUser = Prisma.UserGetPayload<{ select: typeof userPublicSelect }>;

function hydratePublicUser(u: PublicUser): PublicUser {
  return {
    ...u,
    lastLoginAt: toNullableDate(u.lastLoginAt),
    createdAt: toDate(u.createdAt),
    updatedAt: toDate(u.updatedAt),
  };
}

export const getUserById = cachedQuery(
  (id: string) => withDbRetry(() => db.user.findUnique({ where: { id }, select: userPublicSelect })),
  ["user-by-id"],
  { revalidate: 60, tags: [CACHE_TAGS.users] },
  (u) => (u ? hydratePublicUser(u) : null),
);

/** Active employees who can receive task assignments. */
export const listAssignableEmployees = cachedQuery(
  () =>
    withDbRetry(() =>
      db.user.findMany({
        where: { isActive: true, role: "EMPLOYEE" },
        orderBy: { name: "asc" },
        select: { id: true, name: true, jobTitle: true, avatarColor: true, employeeId: true },
      }),
    ),
  ["assignable-employees"],
  { revalidate: 120, tags: [CACHE_TAGS.users] },
);

export const listUsers = cachedQuery(
  (filters: { q?: string; role?: "ADMIN" | "EMPLOYEE"; status?: "active" | "inactive" }) => {
    const where: Prisma.UserWhereInput = {};
    if (filters.q) {
      where.OR = [
        { name: { contains: filters.q } },
        { email: { contains: filters.q } },
        { employeeId: { contains: filters.q } },
      ];
    }
    if (filters.role) where.role = filters.role;
    if (filters.status) where.isActive = filters.status === "active";
    return withDbRetry(() =>
      db.user.findMany({
        where,
        orderBy: [{ isActive: "desc" }, { name: "asc" }],
        select: userPublicSelect,
      }),
    );
  },
  ["users-list"],
  { revalidate: 60, tags: [CACHE_TAGS.users] },
  (rows) => rows.map(hydratePublicUser),
);

/** Slim active roster for the KelinConnect home payload. */
export const listMobileHomeUsers = cachedQuery(
  () =>
    withDbRetry(() =>
      db.user.findMany({
        where: { isActive: true },
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          email: true,
          employeeId: true,
          role: true,
          isActive: true,
          jobTitle: true,
          department: true,
        },
      }),
    ),
  ["users-mobile-home"],
  { revalidate: 60, tags: [CACHE_TAGS.users] },
);

export const listMentionableUsers = cachedQuery(
  () =>
    withDbRetry(() =>
      db.user.findMany({
        where: { isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, email: true },
      }),
    ),
  ["mentionable-users"],
  { revalidate: 120, tags: [CACHE_TAGS.users] },
);
