"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import type { Role } from "@prisma/client";
import {
  ArrowLeftRight,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  UserRound,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ROLE_LABELS } from "@/lib/constants";
import { logoutAction } from "@/server/actions/auth-actions";
import { BrandLogo } from "@/components/brand/logo";
import { Avatar } from "@/components/ui/misc";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import type { Department } from "@/lib/departments";
import { DepartmentSwitcher } from "./department-switcher";
import { GlobalSearch } from "./global-search";
import { managementNavFor, titleForPath, workspaceNavFor, type NavItem } from "./nav-items";

export type ShellUser = { id: string; name: string; email: string; role: Role; avatarColor: string | null; jobTitle: string | null };

type Props = {
  user: ShellUser;
  department: Department;
  departmentLabel: string;
  /** Departments this admin can switch between; empty unless they administer 2+. */
  departmentOptions: Department[];
  notificationSlot: React.ReactNode;
  initialCollapsed: boolean;
  children: React.ReactNode;
};

export function AppShell({
  user,
  department,
  departmentLabel,
  departmentOptions,
  notificationSlot,
  initialCollapsed,
  children,
}: Props) {
  const pathname = usePathname();
  const canSwitchDepartment = departmentOptions.length >= 2;
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `sidebar=${next ? "collapsed" : "expanded"}; path=/; max-age=31536000; samesite=lax`;
  }

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:shadow"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-slate-200/80 bg-surface transition-[width] duration-200 lg:flex",
          collapsed ? "w-[72px]" : "w-64",
        )}
        aria-label="Main navigation"
      >
        <SidebarContent role={user.role} pathname={pathname} collapsed={collapsed} />
        <div className="mt-auto border-t border-slate-200/80 p-3">
          <button
            type="button"
            onClick={toggleCollapsed}
            className={cn(
              "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900",
              collapsed && "justify-center px-0",
            )}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
          >
            {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-[18px]" />}
            {!collapsed && <span>Collapse</span>}
          </button>
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-slate-950/40" onClick={() => setMobileOpen(false)} aria-hidden />
          <aside className="absolute inset-y-0 left-0 flex w-[18.5rem] max-w-[85vw] flex-col bg-surface shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 z-10 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              aria-label="Close navigation"
            >
              <X className="size-4" />
            </button>
            <SidebarContent role={user.role} pathname={pathname} collapsed={false} onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b bg-surface/90 px-4 backdrop-blur sm:px-6">
          <button
            type="button"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Menu className="size-5" />
          </button>
          <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
            <ol className="flex items-center gap-1.5 text-sm">
              <li className="hidden text-slate-400 sm:block">Project Monitoring · {departmentLabel}</li>
              <li className="hidden text-slate-300 sm:block" aria-hidden>
                /
              </li>
              <li className="truncate font-medium text-slate-900">{titleForPath(pathname)}</li>
            </ol>
          </nav>
          {canSwitchDepartment && <DepartmentSwitcher current={department} options={departmentOptions} />}
          <GlobalSearch role={user.role} />
          <ThemeToggle />
          {notificationSlot}
          <UserMenu user={user} canSwitchDepartment={canSwitchDepartment} />
        </header>
        <main id="main" className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}

function SidebarContent({
  role,
  pathname,
  collapsed,
  onNavigate,
}: {
  role: Role;
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  return (
    <>
      <div
        className={cn(
          "flex shrink-0 items-center justify-center border-b border-slate-200/80",
          collapsed ? "h-14 px-2" : "px-4 py-3 pr-12 lg:pr-4",
        )}
      >
        {collapsed ? (
          <BrandLogo mark className="h-8 w-auto" />
        ) : (
          <BrandLogo className="h-[4.25rem] w-auto max-w-[6.75rem] object-contain" />
        )}
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-4 scrollbar-thin">
        <div className="space-y-5">
          <NavSection
            title="Workspace"
            items={workspaceNavFor(role)}
            pathname={pathname}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          {role === "ADMIN" && (
            <NavSection
              title="Management"
              items={managementNavFor(role)}
              pathname={pathname}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          )}
        </div>
      </nav>
    </>
  );
}

function NavSection({
  title,
  items,
  pathname,
  collapsed,
  onNavigate,
}: {
  title: string;
  items: NavItem[];
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  return (
    <div>
      {!collapsed && (
        <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{title}</p>
      )}
      <ul className="space-y-1">
        {items.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                title={collapsed ? item.label : undefined}
                className={cn(
                  "group flex items-center rounded-xl text-sm font-medium transition-colors",
                  collapsed ? "justify-center px-0 py-2.5" : "gap-3 px-3 py-2.5",
                  active
                    ? "bg-brand-50 text-brand-700 shadow-[inset_0_0_0_1px_rgba(99,102,241,0.12)]"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                )}
              >
                <span
                  className={cn(
                    "inline-flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors",
                    active ? "bg-brand-100/80 text-brand-700" : "text-slate-400 group-hover:text-slate-600",
                  )}
                >
                  <Icon className="size-[18px]" aria-hidden />
                </span>
                {collapsed ? (
                  <span className="sr-only">{item.label}</span>
                ) : (
                  <span className="min-w-0 flex-1 truncate leading-none">{item.label}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function UserMenu({ user, canSwitchDepartment }: { user: ShellUser; canSwitchDepartment: boolean }) {
  const router = useRouter();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex items-center gap-2 rounded-lg p-1 hover:bg-slate-100" aria-label="Account menu">
        <Avatar name={user.name} color={user.avatarColor} size="md" />
        <span className="hidden text-left leading-tight xl:block">
          <span className="block text-sm font-medium text-slate-900">{user.name}</span>
          <span className="block text-xs text-slate-500">{ROLE_LABELS[user.role]}</span>
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>
          <span className="block truncate text-sm font-semibold text-slate-900">{user.name}</span>
          <span className="block truncate font-normal">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => router.push("/profile")}>
          <UserRound /> My profile
        </DropdownMenuItem>
        {user.role === "ADMIN" && (
          <DropdownMenuItem onSelect={() => router.push("/settings")}>
            <Settings /> Settings
          </DropdownMenuItem>
        )}
        {canSwitchDepartment && (
          <DropdownMenuItem onSelect={() => router.push("/select-department")}>
            <ArrowLeftRight /> Switch department
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void logoutAction()} className="text-red-600 [&_svg]:text-red-500">
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
