import { cn } from "@/lib/utils";

type Props = {
  className?: string;
  /** Compact mark for the collapsed sidebar; full banner everywhere else. */
  mark?: boolean;
  priority?: boolean;
  /** Soft rainbow glow in dark theme (CSS-gated; off in light / reduced-motion). */
  glow?: boolean;
};

/**
 * Kelin Graphics System logo. Ships as AVIF + WebP under `/public/brand`.
 * The UI uses WebP for broad browser support; the AVIF copy is kept for the
 * smallest asset size. Transparent variants knock out the original black
 * matte so the mark sits cleanly on colored panels.
 */
export function BrandLogo({ className, mark = false, priority = false, glow = true }: Props) {
  const base = mark ? "/brand/kelin-mark-transparent" : "/brand/kelin-logo-transparent";
  const size = mark
    ? {
        width: 256,
        height: 214,
        className: cn("h-10 w-auto object-contain", glow && "brand-logo-glow", className),
      }
    : {
        // Intrinsic pixel size of the transparent banner asset (keeps CSS aspect-ratio honest).
        width: 1002,
        height: 838,
        className: cn("h-auto w-40 max-w-full object-contain object-left", glow && "brand-logo-glow", className),
      };

  return (
    // eslint-disable-next-line @next/next/no-img-element -- static brand asset
    <img
      src={`${base}.webp`}
      alt="Kelin Graphics System"
      width={size.width}
      height={size.height}
      className={size.className}
      decoding="async"
      fetchPriority={priority ? "high" : "auto"}
    />
  );
}
