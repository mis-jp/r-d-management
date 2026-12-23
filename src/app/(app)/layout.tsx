import { Suspense } from "react";
import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";
import { HeaderNotifications, NotificationBellFallback } from "@/components/layout/header-notifications";
import { managementNavFor, workspaceNavFor } from "@/components/layout/nav-items";
import { RoutePrefetch } from "@/components/layout/route-prefetch";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [user, store] = await Promise.all([requireUser(), cookies()]);
  const hrefs = [...workspaceNavFor(user.role), ...managementNavFor(user.role)].map((item) => item.href);

  return (
    <AppShell
      user={user}
      initialCollapsed={store.get("sidebar")?.value === "collapsed"}
      notificationSlot={
        <Suspense fallback={<NotificationBellFallback />}>
          <HeaderNotifications userId={user.id} />
        </Suspense>
      }
    >
      <RoutePrefetch hrefs={hrefs} />
      {children}
    </AppShell>
  );
}
