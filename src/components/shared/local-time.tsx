"use client";

import { useSyncExternalStore } from "react";
import { formatDateTime, formatRelative } from "@/lib/utils";

const subscribe = () => () => {};

/**
 * Renders timestamps only after mount so server/client timezones and
 * relative "ago" strings cannot cause hydration mismatches.
 */
export function LocalTime({ value, relative = false }: { value: Date | string; relative?: boolean }) {
  const iso = typeof value === "string" ? value : value.toISOString();
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  if (!mounted) {
    // Stable UTC calendar day for SSR; replaced immediately after hydrate.
    return (
      <time dateTime={iso} suppressHydrationWarning className="tabular-nums">
        {iso.slice(0, 10)}
      </time>
    );
  }

  const text = relative ? formatRelative(iso) : formatDateTime(iso);
  return (
    <time dateTime={iso} title={formatDateTime(iso)}>
      {text}
    </time>
  );
}
