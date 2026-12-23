import { Suspense } from "react";
import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";
import { HeaderNotifications, NotificationBellFallback } from "@/components/layout/header-notifications";
import { managementNavFor, workspaceNavFor } from "@/components/layout/nav-items";
import { RoutePrefetch } from "@/components/layout/route-prefetch";
import { currentDepartment } from "@/lib/department-context";
import { DEPARTMENT_LABEL } from "@/lib/departments";
import { departmentChoiceForUser } from "@/server/services/department-access";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [user, store, department] = await Promise.all([requireUser(), cookies(), currentDepartment()]);
  const hrefs = [...workspaceNavFor(user.role), ...managementNavFor(user.role)].map((item) => item.href);
  const choice = await departmentChoiceForUser(department, user.id).catch(() => null);

  return (
    <AppShell
      user={user}
      department={department}
      departmentLabel={DEPARTMENT_LABEL[department]}
      departmentOptions={choice?.mode === "pick" ? choice.options : []}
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
