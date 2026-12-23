import "server-only";
import { PrismaClient } from "@prisma/client";
import { withDbRetry } from "@/lib/db-retry";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaTx?: PrismaClient;
};

function applyCommonParams(url: URL) {
  if (!url.searchParams.has("pool_timeout")) url.searchParams.set("pool_timeout", "30");
  if (!url.searchParams.has("connect_timeout")) url.searchParams.set("connect_timeout", "30");
  if (url.searchParams.get("channel_binding") === "require") {
    url.searchParams.set("channel_binding", "prefer");
  }
}

/**
 * Neon pooler + Prisma: keep the client pool small so we don't exhaust
 * the remote pool (default Prisma limit is ~num_cpus*2+1 ≈ 17).
 * Prefer pooler host + pgbouncer; allow cold-start headroom via connect_timeout.
 */
function datasourceUrl(): string | undefined {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) return undefined;

  try {
    const url = new URL(raw);
    if (!url.searchParams.has("pgbouncer")) url.searchParams.set("pgbouncer", "true");
    // PgBouncer transaction pooling cannot reuse prepared statements across clients.
    if (!url.searchParams.has("statement_cache_size")) url.searchParams.set("statement_cache_size", "0");
    // Moderate pool per Next server instance — lets Promise.all queries run in parallel on Neon PgBouncer.
    if (!url.searchParams.has("connection_limit")) url.searchParams.set("connection_limit", "10");
    applyCommonParams(url);
    return url.toString();
  } catch {
    return raw;
  }
}

/** Interactive transactions need a direct Neon connection, not the transaction pooler. */
function transactionDatasourceUrl(): string | undefined {
  const explicit =
    process.env.DIRECT_URL?.trim() ||
    process.env.DATABASE_URL_UNPOOLED?.trim() ||
    process.env.POSTGRES_URL_NON_POOLING?.trim();
  const raw = explicit || process.env.DATABASE_URL?.trim();
  if (!raw) return undefined;

  try {
    const url = new URL(raw);
    if (!explicit && url.hostname.includes("-pooler.")) {
      url.hostname = url.hostname.replace("-pooler.", ".");
    }
    url.searchParams.delete("pgbouncer");
    if (!url.searchParams.has("connection_limit")) url.searchParams.set("connection_limit", "5");
    applyCommonParams(url);
    return url.toString();
  } catch {
    return raw;
  }
}

function createClient(url: string | undefined) {
  return new PrismaClient({
    datasources: url ? { db: { url } } : undefined,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export const db = globalForPrisma.prisma ?? createClient(datasourceUrl());
const dbTx = globalForPrisma.prismaTx ?? createClient(transactionDatasourceUrl());

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
  globalForPrisma.prismaTx = dbTx;
}

export type TxClient = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

/** Run an interactive transaction on the direct connection and retry dropped transactions. */
export async function dbTransaction<T>(fn: (tx: TxClient) => Promise<T>): Promise<T> {
  return withDbRetry(
    () =>
      dbTx.$transaction(fn, {
        maxWait: 15_000,
        timeout: 20_000,
      }),
    5,
  );
}
