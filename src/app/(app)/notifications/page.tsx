import type { Metadata } from "next";
import { Bell } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { CACHE_TAGS, notificationsCacheTag, toDate } from "@/lib/cache";
import { db } from "@/lib/db";
import { withDbRetry } from "@/lib/db-retry";
import { firstParam } from "@/lib/utils";
import { unreadCount } from "@/server/services/notification-service";
import { unstable_cache } from "next/cache";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Pagination } from "@/components/shared/pagination";
import { ParamToggle } from "@/components/tasks/view-toggle";
import { MarkAllReadButton, NotificationRow } from "./notification-row";

export const metadata: Metadata = { title: "Notifications" };

const PAGE_SIZE = 25;

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const filter = firstParam(params.filter) === "unread" ? "unread" : "all";
  const page = Math.max(1, Number(firstParam(params.page)) || 1);
  const [pageData, unread] = await Promise.all([
    unstable_cache(
      async () => {
        const where = { recipientId: user.id, ...(filter === "unread" ? { isRead: false } : {}) };
        return withDbRetry(async () => {
          const [items, total] = await Promise.all([
            db.notification.findMany({
              where,
              orderBy: { createdAt: "desc" },
              skip: (page - 1) * PAGE_SIZE,
              take: PAGE_SIZE,
              select: { id: true, type: true, message: true, isRead: true, createdAt: true, task: { select: { taskKey: true } } },
            }),
            filter === "unread" ? Promise.resolve(-1) : db.notification.count({ where }),
          ]);
          return { items, total };
        });
      },
      ["notifications-page", user.id, filter, String(page)],
      { revalidate: 30, tags: [CACHE_TAGS.notifications, notificationsCacheTag(user.id)] },
    )(),
    unreadCount(user.id),
  ]);
  const items = pageData.items.map((n) => ({ ...n, createdAt: toDate(n.createdAt) }));
  const total = filter === "unread" ? unread : pageData.total;

  return (
    <>
      <PageHeader
        title="Notifications"
        description={unread ? `You have ${unread} unread notification${unread === 1 ? "" : "s"}.` : "You're all caught up."}
        actions={
          <>
            <ParamToggle
              label="Filter"
              name="filter"
              value={filter}
              basePath="/notifications"
              params={params}
              options={[
                { value: "all", label: "All" },
                { value: "unread", label: "Unread" },
              ]}
            />
            {unread > 0 && <MarkAllReadButton />}
          </>
        }
      />
      <Card>
        {items.length === 0 ? (
          <EmptyState
            icon={<Bell />}
            title={filter === "unread" ? "No unread notifications." : "No notifications yet."}
            description="You'll be notified about assignments, claims, comments, mentions and reviews."
          />
        ) : (
          <ul className="divide-y">
            {items.map((n) => (
              <NotificationRow
                key={n.id}
                notification={{
                  id: n.id,
                  type: n.type,
                  message: n.message,
                  isRead: n.isRead,
                  createdAt: n.createdAt.toISOString(),
                  taskKey: n.task?.taskKey ?? null,
                }}
              />
            ))}
          </ul>
        )}
        <Pagination
          page={page}
          pageCount={Math.max(1, Math.ceil(total / PAGE_SIZE))}
          total={total}
          pageSize={PAGE_SIZE}
          basePath="/notifications"
          params={params}
        />
      </Card>
    </>
  );
}
