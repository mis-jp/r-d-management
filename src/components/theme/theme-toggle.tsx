"use client";

import { useSyncExternalStore } from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTheme, type ThemePreference } from "./use-theme";

const OPTIONS: { value: ThemePreference; label: string; Icon: typeof Sun }[] = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
];

/** True only after hydration — avoids theme/localStorage mismatches without setState-in-effect. */
function useHydrated() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

/** Stable SSR placeholder — avoids theme/localStorage mismatches during hydration. */
function ThemeToggleShell({ className }: { className?: string }) {
  return (
    <button
      type="button"
      className={cn("rounded-lg p-2 text-slate-600 hover:bg-slate-100", className)}
      aria-label="Change theme"
      suppressHydrationWarning
    >
      <Sun className="size-5" aria-hidden />
    </button>
  );
}

export function ThemeToggle({ className }: { className?: string }) {
  const { preference, resolved, setPreference } = useTheme();
  const mounted = useHydrated();

  if (!mounted) {
    return <ThemeToggleShell className={className} />;
  }

  const CurrentIcon = resolved === "dark" ? Moon : Sun;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn("rounded-lg p-2 text-slate-600 hover:bg-slate-100", className)}
        aria-label={`Theme: ${resolved === "dark" ? "dark" : "light"}. Change theme`}
        suppressHydrationWarning
      >
        <CurrentIcon className="size-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-40">
        <DropdownMenuLabel>Appearance</DropdownMenuLabel>
        {OPTIONS.map(({ value, label, Icon }) => (
          <DropdownMenuItem key={value} onSelect={() => setPreference(value)}>
            <Icon /> {label}
            {preference === value && <Check className="ml-auto !text-brand-600" aria-label="(selected)" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
