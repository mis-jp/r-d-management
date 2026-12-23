"use client";

import { useState } from "react";
import { ArrowRight, CircleAlert, LockKeyhole, TriangleAlert, UserRound } from "lucide-react";
import { loginAction } from "@/server/actions/auth-actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form-controls";
import { PasswordInput } from "@/components/ui/password-input";
import { fieldError } from "@/components/shared/use-action-toast";
import { useFormAction } from "@/components/shared/use-form-action";

// The login card is dark glass over a photo, so it uses fixed light-on-dark colors
// instead of theme tokens (it must look the same in light and dark theme).
const inputClass =
  "h-12 rounded-xl border-white/20 bg-white/10 text-base text-white shadow-none placeholder:text-white/45 focus-visible:border-white/60 focus-visible:bg-white/[0.14] focus-visible:ring-white/20 sm:text-[15px]";
const iconClass =
  "pointer-events-none absolute left-3.5 top-1/2 z-10 size-[18px] -translate-y-1/2 text-white/50 transition-colors group-focus-within:text-white";
const labelClass = "font-medium text-white/85";
const errorClass = "text-red-300";

export function LoginForm({ next }: { next?: string }) {
  const { state, onSubmit, pending } = useFormAction(loginAction);
  const [capsLock, setCapsLock] = useState(false);
  const identifierError = fieldError(state, "identifier") ?? fieldError(state, "email");
  const passwordError = fieldError(state, "password");
  const formError = state && !state.ok && !state.fieldErrors ? state.error : null;

  function trackCapsLock(event: React.KeyboardEvent<HTMLInputElement>) {
    setCapsLock(event.getModifierState("CapsLock"));
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate aria-busy={pending}>
      <input type="hidden" name="next" value={next ?? ""} />

      {formError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-400/40 bg-red-500/15 px-3.5 py-3 text-sm text-[#fee2e2]"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{formError}</p>
        </div>
      )}

      <Field
        label="Employee ID or email"
        htmlFor="identifier"
        error={identifierError}
        labelClassName={labelClass}
        errorClassName={errorClass}
      >
        <div className="group relative">
          <UserRound className={iconClass} aria-hidden />
          <Input
            id="identifier"
            name="identifier"
            type="text"
            inputMode="text"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            required
            autoFocus
            placeholder="KG0751 or you@gmail.com"
            className={`${inputClass} pl-11`}
            aria-invalid={!!identifierError}
            aria-describedby={identifierError ? "identifier-error" : undefined}
            suppressHydrationWarning
          />
        </div>
      </Field>

      <Field
        label="Password"
        htmlFor="password"
        error={passwordError}
        labelClassName={labelClass}
        errorClassName={errorClass}
      >
        <div className="group relative">
          <LockKeyhole className={iconClass} aria-hidden />
          <PasswordInput
            id="password"
            name="password"
            autoComplete="current-password"
            enterKeyHint="go"
            required
            placeholder="Enter your password"
            className={`${inputClass} pl-11`}
            toggleClassName="text-white/70 hover:bg-white/10 hover:text-white focus-visible:ring-white/30"
            aria-invalid={!!passwordError}
            aria-describedby={passwordError ? "password-error" : undefined}
            onKeyDown={trackCapsLock}
            onKeyUp={trackCapsLock}
            onBlur={() => setCapsLock(false)}
          />
        </div>
        {capsLock && (
          <p role="status" className="flex items-center gap-1.5 text-xs font-medium text-amber-300">
            <TriangleAlert className="size-3.5" aria-hidden /> Caps Lock is on
          </p>
        )}
      </Field>

      <Button
        type="submit"
        className="h-12 w-full rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 text-[15px] font-semibold text-white shadow-lg shadow-indigo-500/30 hover:from-indigo-400 hover:to-violet-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent"
        size="lg"
        loading={pending}
      >
        {pending ? (
          "Signing in…"
        ) : (
          <>
            Sign in to workspace <ArrowRight aria-hidden />
          </>
        )}
      </Button>

      <p className="text-center text-xs leading-relaxed text-white/60">
        Use the same password as Kelin Connect. Forgot it? Reset it there, or ask your department administrator.
      </p>
    </form>
  );
}
