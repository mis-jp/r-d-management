import { Fraunces } from "next/font/google";

const display = Fraunces({
  subsets: ["latin"],
  variable: "--font-login-display",
  display: "swap",
});

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <div className={display.variable}>{children}</div>;
}
