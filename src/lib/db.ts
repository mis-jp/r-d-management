import "server-only";
import { PrismaClient } from "@prisma/client";
import { withDbRetry } from "@/lib/db-retry";
import type { Department } from "@/lib/departments";
import { currentDepartment } from "@/lib/department-context";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaTx?: PrismaClient;
  prismaCreatives?: PrismaClient;
  prismaCreativesTx?: PrismaClient;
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
function datasourceUrl(department: Department = "rd"): string | undefined {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) return undefined;

  let pooled: string;
  try {
    const url = new URL(raw);
    if (!url.searchParams.has("pgbouncer")) url.searchParams.set("pgbouncer", "true");
    // PgBouncer transaction pooling cannot reuse prepared statements across clients.
    if (!url.searchParams.has("statement_cache_size")) url.searchParams.set("statement_cache_size", "0");
    // Moderate pool per Next server instance — lets Promise.all queries run in parallel on Neon PgBouncer.
    if (!url.searchParams.has("connection_limit")) url.searchParams.set("connection_limit", "10");
    applyCommonParams(url);
    pooled = url.toString();
  } catch {
    pooled = raw;
  }
  // Creatives must never fall back to the public schema, so an unparseable URL throws here.
  return department === "creatives" ? creativesDatasourceUrl(pooled) : pooled;
}

/** Same Neon URL, pointed at the creatives schema. */
export function creativesDatasourceUrl(raw: string): string {
  const url = new URL(raw);
  url.searchParams.set("schema", "creatives");
  return url.toString();
}

/** Interactive transactions need a direct Neon connection, not the transaction pooler. */
function transactionDatasourceUrl(department: Department = "rd"): string | undefined {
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
    const direct = url.toString();
    return department === "creatives" ? creativesDatasourceUrl(direct) : direct;
  } catch (error) {
    if (department === "creatives") throw error;
    return raw;
  }
}

function createClient(url: string | undefined) {
  return new PrismaClient({
    datasources: url ? { db: { url } } : undefined,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

const rdDb = globalForPrisma.prisma ?? createClient(datasourceUrl());
const rdDbTx = globalForPrisma.prismaTx ?? createClient(transactionDatasourceUrl());

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = rdDb;
  globalForPrisma.prismaTx = rdDbTx;
}

/** Returns the Prisma client for one department. */
export function dbFor(department: Department): PrismaClient {
  if (department === "rd") return rdDb;
  if (!globalForPrisma.prismaCreatives) {
    const url = datasourceUrl("creatives");
    if (!url) throw new Error("DATABASE_URL is not set");
    globalForPrisma.prismaCreatives = createClient(url);
  }
  return globalForPrisma.prismaCreatives;
}

function dbTxFor(department: Department): PrismaClient {
  if (department === "rd") return rdDbTx;
  if (!globalForPrisma.prismaCreativesTx) {
    const url = transactionDatasourceUrl("creatives");
    if (!url) throw new Error("DATABASE_URL is not set");
    globalForPrisma.prismaCreativesTx = createClient(url);
  }
  return globalForPrisma.prismaCreativesTx;
}

/**
 * Department-routed client: every call resolves the current department (session cookie or
 * `runInDepartment` scope) and runs on that department's schema. Calls return plain promises,
 * so do not pass them to batch `$transaction([...])`; use `dbTransaction` instead.
 */
type AnyFn = (...args: unknown[]) => unknown;
const asRecord = (client: PrismaClient) => client as unknown as Record<string, unknown>;

export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    if (typeof prop !== "string") return undefined;
    const rdMember = asRecord(rdDb)[prop];
    if (typeof rdMember === "function" && prop.startsWith("$")) {
      return (...args: unknown[]) =>
        currentDepartment().then((dept) => (asRecord(dbFor(dept))[prop] as AnyFn)(...args));
    }
    if (!rdMember || typeof rdMember !== "object" || prop.startsWith("$") || prop.startsWith("_")) {
      return undefined;
    }
    const routed: Record<string, AnyFn> = {};
    for (const method of Object.keys(rdMember)) {
      if (typeof (rdMember as Record<string, unknown>)[method] !== "function") continue;
      routed[method] = (...args: unknown[]) =>
        currentDepartment().then((dept) => {
          const model = asRecord(dbFor(dept))[prop] as Record<string, AnyFn>;
          return model[method](...args);
        });
    }
    return routed;
  },
});

export type TxClient = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

/** Run an interactive transaction on the direct connection and retry dropped transactions. */
export async function dbTransaction<T>(fn: (tx: TxClient) => Promise<T>): Promise<T> {
  const department = await currentDepartment();
  return withDbRetry(
    () =>
      dbTxFor(department).$transaction(fn, {
        maxWait: 15_000,
        timeout: 20_000,
      }),
    5,
  );
}
