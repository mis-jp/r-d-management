"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import type { NotificationType } from "@prisma/client";
import { Bell, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/server/actions/notification-actions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LocalTime } from "@/components/shared/local-time";

export type ShellNotification = {
  id: string;
  type: NotificationType;
  message: string;
  isRead: boolean;
  createdAt: string;
  taskKey: string | null;
};

export function NotificationMenu({ unread, notifications }: { unread: number; notifications: ShellNotification[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function open(n: ShellNotification) {
    startTransition(async () => {
      if (!n.isRead) await markNotificationReadAction(n.id);
      router.push(n.taskKey ? `/tasks/${n.taskKey}` : "/notifications");
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
      >
        <Bell className="size-5" />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-4 text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <p className="text-sm font-semibold">Notifications</p>
          {unread > 0 && (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const res = await markAllNotificationsReadAction();
                  if (res.ok) toast.success("All caught up.");
                })
              }
              className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline"
            >
              <CheckCheck className="size-3.5" /> Mark all read
            </button>
          )}
        </div>
        <div className="max-h-96 overflow-y-auto p-1">
          {notifications.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-slate-500">You&apos;re all caught up.</p>
          ) : (
            notifications.map((n) => (
              <DropdownMenuItem key={n.id} onSelect={() => open(n)} className="items-start py-2">
                <span
                  className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.isRead ? "bg-transparent" : "bg-brand-500")}
                  aria-label={n.isRead ? undefined : "Unread"}
                />
                <span className="min-w-0">
                  <span className={cn("block text-sm leading-snug", n.isRead ? "text-slate-600" : "font-medium text-slate-900")}>
                    {n.message}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-400">
                    <LocalTime value={n.createdAt} relative />
                  </span>
                </span>
              </DropdownMenuItem>
            ))
          )}
        </div>
        <div className="border-t p-1">
          <DropdownMenuItem onSelect={() => router.push("/notifications")} className="justify-center text-brand-600">
            View all notifications
          </DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
