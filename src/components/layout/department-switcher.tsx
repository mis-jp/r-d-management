"use client";

import { usePathname } from "next/navigation";
import { useTransition } from "react";
import { Building2, Check, ChevronDown, Loader2 } from "lucide-react";
import { DEPARTMENT_LABEL, type Department } from "@/lib/departments";
import { selectDepartmentAction } from "@/server/actions/department-actions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** Header switcher for admins of more than one department. */
export function DepartmentSwitcher({ current, options }: { current: Department; options: Department[] }) {
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  function switchTo(department: Department) {
    if (department === current) return;
    const form = new FormData();
    form.set("department", department);
    form.set("next", pathname || "/dashboard");
    startTransition(() => selectDepartmentAction(form));
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex items-center gap-2 rounded-lg border border-slate-200 bg-surface px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
        aria-label="Switch department"
        disabled={pending}
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Building2 className="size-4 text-brand-600" />}
        <span className="max-w-[9rem] truncate">{DEPARTMENT_LABEL[current]}</span>
        <ChevronDown className="size-3.5 text-slate-400" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Switch department</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {options.map((department) => (
          <DropdownMenuItem key={department} onSelect={() => switchTo(department)}>
            <Building2 /> {DEPARTMENT_LABEL[department]}
            {department === current && <Check className="ml-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
