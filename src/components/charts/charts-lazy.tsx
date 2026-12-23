"use client";

import dynamic from "next/dynamic";

function ChartFallback({ height }: { height: number }) {
  return (
    <div
      className="animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800"
      style={{ height }}
      aria-hidden
    />
  );
}

export const DonutChart = dynamic(() => import("./charts").then((mod) => mod.DonutChart), {
  loading: () => <ChartFallback height={220} />,
});

export const TrendChart = dynamic(() => import("./charts").then((mod) => mod.TrendChart), {
  loading: () => <ChartFallback height={260} />,
});

export const HorizontalBars = dynamic(() => import("./charts").then((mod) => mod.HorizontalBars), {
  loading: () => <ChartFallback height={200} />,
});

export type { SeriesDef } from "./charts";
