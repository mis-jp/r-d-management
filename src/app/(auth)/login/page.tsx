import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FileText, Hand, ListChecks, ShieldCheck } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { BrandLogo } from "@/components/brand/logo";
import { CursorParticles } from "@/components/login/cursor-particles";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const HIGHLIGHTS = [
  { icon: Hand, title: "Claim open tasks", text: "Pick up unassigned work the moment it is published." },
  { icon: ListChecks, title: "Track progress", text: "Status, due dates and workload in one place." },
  { icon: FileText, title: "Daily reports", text: "Attach evidence and keep accomplishments on record." },
] as const;

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getCurrentUser()) redirect("/dashboard");
  const { next } = await searchParams;

  return (
    <div className="login-page relative min-h-dvh overflow-hidden bg-[#050b17]">
      {/* Background photo: R&D lab bench. Decorative; shipped as AVIF/WebP/JPEG like the brand assets. */}
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <picture>
          <source srcSet="/brand/login-bg.avif" type="image/avif" />
          <source srcSet="/brand/login-bg.webp" type="image/webp" />
          <img
            src="/brand/login-bg.jpg"
            alt=""
            width={1280}
            height={720}
            fetchPriority="high"
            decoding="async"
            className="absolute inset-0 size-full object-cover object-[35%_center] brightness-[1.4] saturate-[1.2]"
          />
        </picture>
        {/* Legibility + mood: darker behind the headline, lighter behind the glass, brand-indigo tint. */}
        <div className="absolute inset-0 bg-[linear-gradient(100deg,rgba(5,11,23,0.82)_0%,rgba(5,11,23,0.5)_42%,rgba(5,11,23,0.3)_100%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_55%_at_12%_-8%,rgba(99,102,241,0.4),transparent_60%),radial-gradient(ellipse_60%_50%_at_92%_108%,rgba(14,165,233,0.28),transparent_55%)]" />
        {/* Colored light behind the glass so the blur has something to refract. */}
        <div className="login-orb login-orb-a absolute -left-24 top-12 size-72 rounded-full bg-indigo-500/25 blur-3xl" />
        <div className="login-orb login-orb-b absolute right-[8%] top-[28%] size-80 rounded-full bg-violet-500/25 blur-3xl" />
        <div className="login-orb login-orb-a absolute -right-16 bottom-4 size-80 rounded-full bg-sky-400/20 blur-3xl" />
      </div>

      {/* Pointer-following particles: drawn above the glass (see component), never blocking input. */}
      <CursorParticles />

      <ThemeToggle className="absolute right-4 top-4 z-20 text-white/80 hover:text-white sm:right-6 sm:top-6" />

      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-6xl flex-col justify-center px-5 py-10 sm:px-8 lg:px-10">
        {/*
          One container on large screens: brand hero and sign-in form share a single frosted surface,
          split by a hairline divider. On phones the two stack, and only the form is a glass card.
        */}
        <div className="login-fade-up login-glass-hero relative flex flex-col gap-8 lg:grid lg:grid-cols-[1.05fr_0.95fr] lg:gap-0 lg:overflow-hidden lg:rounded-[2rem] lg:border lg:border-white/15 lg:bg-slate-950/35 lg:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.22),0_40px_100px_-30px_rgba(2,6,23,0.9)] lg:backdrop-blur-xl lg:backdrop-saturate-150">
          <div
            className="pointer-events-none absolute inset-0 hidden bg-gradient-to-br from-white/[0.1] via-transparent to-transparent lg:block"
            aria-hidden
          />
          <div
            className="pointer-events-none absolute inset-x-12 top-0 z-10 hidden h-px bg-gradient-to-r from-transparent via-white/60 to-transparent lg:block"
            aria-hidden
          />

          {/* Brand hero */}
          <section className="relative text-white lg:p-12 lg:pr-10">
            <BrandLogo className="h-14 w-auto max-w-[16rem] sm:h-[4.5rem] sm:max-w-[20rem]" priority />
            <p className="sr-only">R&amp;D Management</p>

            <h1 className="mt-6 max-w-xl font-display text-[2.25rem] leading-[1.05] tracking-tight drop-shadow-[0_2px_24px_rgba(0,0,0,0.45)] sm:mt-8 sm:text-5xl lg:text-[3.25rem]">
              R&amp;D Management
            </h1>
            <p className="mt-3 max-w-md text-base leading-relaxed text-indigo-50/90 sm:mt-4 sm:text-lg">
              Plan research work, claim open tasks, and ship progress — in one calm workspace for the department.
            </p>

            <ul className="mt-10 hidden max-w-md space-y-3.5 lg:block">
              {HIGHLIGHTS.map(({ icon: Icon, title, text }) => (
                <li
                  key={title}
                  className="flex items-start gap-3.5 rounded-2xl border border-white/12 bg-white/[0.07] px-4 py-3 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.14)]"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-indigo-100">
                    <Icon className="size-[18px]" aria-hidden />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-white">{title}</span>
                    <span className="block text-sm leading-snug text-white/70">{text}</span>
                  </span>
                </li>
              ))}
            </ul>

            <p className="mt-8 hidden text-xs text-white/60 lg:mt-10 lg:block">
              Internal use · Research &amp; Development Department
            </p>
          </section>

          {/* Sign-in panel */}
          <main className="relative mx-auto w-full max-w-md lg:mx-0 lg:flex lg:max-w-none lg:flex-col lg:justify-center lg:border-l lg:border-white/10 lg:px-12 lg:py-14">
            <div className="login-card-mobile relative overflow-hidden rounded-[2rem] border border-white/20 bg-white/[0.09] p-6 text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.3),0_40px_100px_-30px_rgba(2,6,23,0.95)] backdrop-blur-2xl backdrop-saturate-150 [color-scheme:dark] sm:p-9 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none lg:backdrop-blur-none lg:backdrop-filter-none">
              <div
                className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/[0.14] via-transparent to-transparent lg:hidden"
                aria-hidden
              />
              <div
                className="pointer-events-none absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent lg:hidden"
                aria-hidden
              />

              <div className="relative lg:mx-auto lg:w-full lg:max-w-sm">
                <div className="mb-7">
                  <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-indigo-200">
                    <ShieldCheck className="size-4" aria-hidden /> Welcome back
                  </p>
                  <h2 className="mt-3 font-display text-3xl tracking-tight text-white sm:text-[2rem]">Sign in</h2>
                  <p className="mt-2 text-sm leading-relaxed text-white/70">
                    Use your employee ID or Gmail, plus your Kelin Connect password.
                  </p>
                </div>

                <LoginForm next={next} />
              </div>
            </div>

            <p className="mt-6 text-center text-xs text-white/60 lg:hidden">
              Internal use · Research &amp; Development Department
            </p>
          </main>
        </div>
      </div>
    </div>
  );
}
