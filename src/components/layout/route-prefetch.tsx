"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Warm the next likely pages so sidebar clicks reuse a ready payload. */
export function RoutePrefetch({ hrefs }: { hrefs: string[] }) {
  const router = useRouter();

  const hrefKey = hrefs.join("|");

  useEffect(() => {
    for (const href of hrefKey.split("|")) {
      if (href) router.prefetch(href);
    }
  }, [hrefKey, router]);

  return null;
}
