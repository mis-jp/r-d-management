import type { Metadata } from "next";
import Script from "next/script";
import { Manrope } from "next/font/google";
import { ThemeToaster } from "@/components/theme/theme-toaster";
import { THEME_INIT_SCRIPT } from "@/components/theme/theme-script";
import "./globals.css";

const sans = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  display: "swap",
});

export const preferredRegion = "sin1";

export const metadata: Metadata = {
  title: { default: "Project Monitoring", template: "%s · Project Monitoring" },
  description: "Project monitoring for the R&D and Creatives departments.",
  icons: { icon: "/brand/kelin-mark.webp" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={sans.variable}>
      <body className="font-sans">
        {/* beforeInteractive injects into <head> and runs before hydration to avoid a theme flash. */}
        <Script id="theme-init" strategy="beforeInteractive">
          {THEME_INIT_SCRIPT}
        </Script>
        {children}
        <ThemeToaster />
      </body>
    </html>
  );
}
