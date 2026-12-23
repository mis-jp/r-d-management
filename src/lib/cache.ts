import "server-only";
import { revalidateTag, unstable_cache, updateTag } from "next/cache";
import { currentDepartment, runInDepartment } from "@/lib/department-context";
import type { Department } from "@/lib/departments";

export const CACHE_TAGS = {
  tasks: "tasks",
  tags: "tags",
  users: "users",
  activity: "activity",
  notifications: "notifications",
} as const;

export const userCacheTag = (userId: string) => `user:${userId}`;
export const notificationsCacheTag = (userId: string) => `notifications:${userId}`;

/**
 * Wrapper around Next.js `unstable_cache` with an optional hydrator so Date fields
 * survive JSON serialization cleanly. Entries are keyed and scoped per department, so
 * R&D and Creatives never share cached rows.
 */
export function cachedQuery<Args extends unknown[], Result>(
  fn: (...args: Args) => Promise<Result>,
  keyParts: string[],
  options: { revalidate: number; tags: string[] },
  hydrate?: (value: Result) => Result,
): (...args: Args) => Promise<Result> {
  const cached = unstable_cache(
    (department: Department, ...args: Args) => runInDepartment(department, () => fn(...args)),
    keyParts,
    options,
  );
  return async (...args: Args) => {
    const value = await cached(await currentDepartment(), ...args);
    return hydrate ? hydrate(value) : value;
  };
}

/** `unstable_cache` for one-off queries, keyed and scoped by the current department. */
export async function cachedForDepartment<Result>(
  fn: () => Promise<Result>,
  keyParts: string[],
  options: { revalidate: number; tags: string[] },
): Promise<Result> {
  const department = await currentDepartment();
  return unstable_cache(() => runInDepartment(department, fn), [...keyParts, department], options)();
}

export function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

export function toNullableDate(value: Date | string | null): Date | null {
  if (value === null) return null;
  return value instanceof Date ? value : new Date(value);
}

// --- Immediate read-your-own-writes invalidation for Server Actions ----------

export function invalidateTasks() {
  updateTag(CACHE_TAGS.tasks);
  updateTag(CACHE_TAGS.activity);
  updateTag(CACHE_TAGS.notifications);
}

/** Route handlers cannot call updateTag; expire the task cache immediately instead. */
export function revalidateTasks() {
  revalidateTag(CACHE_TAGS.tasks, { expire: 0 });
  revalidateTag(CACHE_TAGS.activity, { expire: 0 });
  revalidateTag(CACHE_TAGS.notifications, { expire: 0 });
}

export function invalidateUsers(userId?: string) {
  updateTag(CACHE_TAGS.users);
  updateTag(CACHE_TAGS.activity);
  if (userId) updateTag(userCacheTag(userId));
}

export function invalidateTags() {
  updateTag(CACHE_TAGS.tags);
  updateTag(CACHE_TAGS.tasks);
}

export function invalidateNotifications(userId?: string) {
  if (userId) {
    updateTag(notificationsCacheTag(userId));
  } else {
    updateTag(CACHE_TAGS.notifications);
  }
}
