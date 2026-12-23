"use server";

import { redirect } from "next/navigation";
import { createSession, requireUser } from "@/lib/auth/session";
import { currentDepartment } from "@/lib/department-context";
import { chooseDepartment, isDepartment } from "@/lib/departments";
import { departmentAccountsForUser, ensureDepartmentAccount } from "@/server/services/department-access";

function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === "string" ? value : "";
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") && !next.startsWith("/select-department")
    ? next
    : "/dashboard";
}

/** Switches the session to another department the signed-in admin also administers. */
export async function selectDepartmentAction(formData: FormData) {
  const user = await requireUser();
  const target = formData.get("department");
  if (!isDepartment(target)) redirect("/select-department");

  const from = await currentDepartment();
  const accounts = await departmentAccountsForUser(from, user.id);
  const choice = chooseDepartment(accounts);
  const found = accounts.find((a) => a.department === target);
  if (choice.mode !== "pick" || !choice.options.includes(target) || !found) redirect("/dashboard");

  const account = await ensureDepartmentAccount(found, { department: from, userId: user.id });
  await createSession(account.userId, account.sessionVersion, target);
  redirect(safeNext(formData.get("next")));
}
