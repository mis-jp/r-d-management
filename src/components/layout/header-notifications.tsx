import { Bell } from "lucide-react";
import { recentNotifications, unreadCount } from "@/server/services/notification-service";
import { NotificationMenu } from "./notification-menu";

export function NotificationBellFallback() {
  return (
    <span className="rounded-lg p-2 text-slate-400" aria-hidden>
      <Bell className="size-5" />
    </span>
  );
}

/** Loads the header bell after the page shell so navigation is not blocked on notifications. */
export async function HeaderNotifications({ userId }: { userId: string }) {
  let unread = 0;
  let notifications: Awaited<ReturnType<typeof recentNotifications>> = [];
  try {
    [unread, notifications] = await Promise.all([unreadCount(userId), recentNotifications(userId)]);
  } catch (error) {
    console.error("[HeaderNotifications] notification fetch failed:", error);
  }

  return (
    <NotificationMenu
      unread={unread}
      notifications={notifications.map((n) => ({
        id: n.id,
        type: n.type,
        message: n.message,
        isRead: n.isRead,
        createdAt: n.createdAt.toISOString(),
        taskKey: n.task?.taskKey ?? null,
      }))}
    />
  );
}
