import "server-only";
import { Prisma } from "@prisma/client";

const POOL_TIMEOUT_RE =
  /Timed out fetching a new connection|connection pool|P2024|P2028|Transaction not found|Can't reach database server|P1001|P1002|P1017|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ConnectionReset|Server has gone away|Connection closed|kind: Closed/i;

export function isDbConnectivityError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    // P2024 = pool timeout; P1001/P1002/P1017 = unreachable / closed.
    // P2028 = interactive transaction lost, often after a pooled connection hop.
    return (
      error.code === "P1001" ||
      error.code === "P1002" ||
      error.code === "P1017" ||
      error.code === "P2024" ||
      error.code === "P2028"
    );
  }
  if (error instanceof Prisma.PrismaClientInitializationError) {
    return true;
  }
  const msg = error instanceof Error ? error.message : String(error);
  return POOL_TIMEOUT_RE.test(msg);
}

/** Retries transient Neon/Prisma connectivity, pool-timeout, and dropped-transaction failures. */
export async function withDbRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isDbConnectivityError(error) || i === attempts - 1) throw error;

      // Do not $disconnect the shared client here. That closes in-flight
      // interactive transactions and surfaces as P2028 on create/assign.
      const base = Math.min(200 * 2 ** i, 800);
      const jitter = Math.floor(Math.random() * 120);
      await new Promise((r) => setTimeout(r, base + jitter));
    }
  }
  throw lastError;
}
