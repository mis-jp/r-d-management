import "server-only";
import { unstable_cache } from "next/cache";
import type { NotificationType } from "@prisma/client";
import { db, type TxClient } from "@/lib/db";
import { withDbRetry } from "@/lib/db-retry";
import { CACHE_TAGS, notificationsCacheTag, toDate } from "@/lib/cache";
import {
  PREFERENCE_CONTROLLED_TYPES,
  parseNotificationPrefs,
  wantsNotification,
} from "@/lib/notification-prefs";

type NotifyInput = {
  recipientIds: (string | null | undefined)[];
  /** The user who caused the event never notifies themselves. */
  actorId: string;
  type: NotificationType;
  message: string;
  taskId?: string | null;
};

export async function notify(tx: TxClient, input: NotifyInput) {
  let recipients = [...new Set(input.recipientIds.filter((id): id is string => !!id && id !== input.actorId))];
  if (!recipients.length) return;
  if (PREFERENCE_CONTROLLED_TYPES.includes(input.type)) {
    const prefUsers = await tx.user.findMany({
      where: { id: { in: recipients } },
      select: { id: true, notificationPrefs: true },
    });
    const optedOut = new Set(
      prefUsers
        .filter((u) => !wantsNotification(parseNotificationPrefs(u.notificationPrefs), input.type))
        .map((u) => u.id),
    );
    recipients = recipients.filter((id) => !optedOut.has(id));
    if (!recipients.length) return;
  }
  await tx.notification.createMany({
    data: recipients.map((recipientId) => ({
      recipientId,
      type: input.type,
      message: input.message.slice(0, 500),
      taskId: input.taskId ?? null,
    })),
  });
}

export async function activeAdminIds(tx: TxClient): Promise<string[]> {
  const admins = await tx.user.findMany({ where: { role: "ADMIN", isActive: true }, select: { id: true } });
  return admins.map((a) => a.id);
}

export function unreadCount(userId: string) {
  return unstable_cache(
    () =>
      withDbRetry(() =>
        db.notification.count({ where: { recipientId: userId, isRead: false } }),
      ),
    ["notifications-unread", userId],
    { revalidate: 30, tags: [CACHE_TAGS.notifications, notificationsCacheTag(userId)] },
  )();
}

export async function recentNotifications(userId: string, take = 8) {
  const rows = await unstable_cache(
    () =>
      withDbRetry(() =>
        db.notification.findMany({
          where: { recipientId: userId },
          orderBy: { createdAt: "desc" },
          take,
          select: {
            id: true,
            type: true,
            message: true,
            isRead: true,
            createdAt: true,
            taskId: true,
            task: { select: { taskKey: true } },
          },
        }),
      ),
    ["notifications-recent", userId, String(take)],
    { revalidate: 30, tags: [CACHE_TAGS.notifications, notificationsCacheTag(userId)] },
  )();
  return rows.map((n) => ({ ...n, createdAt: toDate(n.createdAt) }));
}

export async function markRead(userId: string, notificationId: string) {
  await withDbRetry(() =>
    db.notification.updateMany({
      where: { id: notificationId, recipientId: userId },
      data: { isRead: true },
    }),
  );
}

export async function markAllRead(userId: string) {
  await withDbRetry(() =>
    db.notification.updateMany({
      where: { recipientId: userId, isRead: false },
      data: { isRead: true },
    }),
  );
}
