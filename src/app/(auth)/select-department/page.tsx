import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ArrowRight, FlaskConical, Palette } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { currentDepartment } from "@/lib/department-context";
import { DEPARTMENT_LABEL, type Department } from "@/lib/departments";
import { BrandLogo } from "@/components/brand/logo";
import { selectDepartmentAction } from "@/server/actions/department-actions";
import { departmentChoiceForUser } from "@/server/services/department-access";

export const metadata: Metadata = { title: "Choose department" };

const DEPARTMENT_CARD: Record<Department, { icon: typeof Palette; text: string }> = {
  rd: { icon: FlaskConical, text: "Research & Development projects, tasks and reports." },
  creatives: { icon: Palette, text: "Creatives projects, tasks and reports." },
};

export default async function SelectDepartmentPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const current = await currentDepartment();
  const choice = await departmentChoiceForUser(current, user.id);
  if (choice.mode !== "pick") redirect("/dashboard");
  const { next } = await searchParams;

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-[#050b17] px-5 py-10">
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_55%_at_12%_-8%,rgba(99,102,241,0.4),transparent_60%),radial-gradient(ellipse_60%_50%_at_92%_108%,rgba(14,165,233,0.28),transparent_55%)]"
        aria-hidden
      />
      <main className="relative w-full max-w-2xl rounded-[2rem] border border-white/15 bg-slate-950/40 p-6 text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.22),0_40px_100px_-30px_rgba(2,6,23,0.9)] backdrop-blur-xl sm:p-10">
        <BrandLogo className="h-auto w-40 max-w-full" priority />
        <h1 className="mt-6 font-display text-3xl tracking-tight sm:text-4xl">Choose department</h1>
        <p className="mt-2 text-sm text-white/70">
          Hi {user.name}, you are an admin in more than one department. Pick where you want to work.
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {choice.options.map((department) => {
            const card = DEPARTMENT_CARD[department];
            const Icon = card.icon;
            return (
              <form key={department} action={selectDepartmentAction}>
                <input type="hidden" name="department" value={department} />
                <input type="hidden" name="next" value={next ?? ""} />
                <button
                  type="submit"
                  className="group flex h-full w-full flex-col items-start gap-3 rounded-2xl border border-white/15 bg-white/[0.07] p-5 text-left transition-colors hover:border-indigo-300/60 hover:bg-white/[0.12] focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300"
                >
                  <span className="flex size-10 items-center justify-center rounded-xl bg-white/10 text-indigo-100">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="text-lg font-semibold">{DEPARTMENT_LABEL[department]}</span>
                  <span className="text-sm leading-snug text-white/70">{card.text}</span>
                  <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-medium text-indigo-200">
                    {department === current ? "Continue" : "Open"}
                    <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </span>
                </button>
              </form>
            );
          })}
        </div>
      </main>
    </div>
  );
}
