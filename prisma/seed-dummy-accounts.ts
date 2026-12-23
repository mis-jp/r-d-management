/**
 * Upserts dummy test accounts: one member in R&D (`public`), one member in Creatives (`creatives`),
 * and one admin of both departments (for the department picker).
 * Run with: node --import tsx prisma/seed-dummy-accounts.ts
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const DUMMY_PASSWORD = process.env.DUMMY_ACCOUNT_PASSWORD ?? "#Kelin2026";

function withSchema(rawUrl: string, schema: "public" | "creatives"): string {
  const url = new URL(rawUrl);
  url.searchParams.set("schema", schema);
  return url.toString();
}

const ACCOUNTS = [
  {
    schema: "public" as const,
    label: "R&D",
    name: "R&D Dummy User",
    email: "dummy.rd@kelin.local",
    employeeId: "DUMMY-RD",
    role: "EMPLOYEE" as const,
    department: "Research and Development",
    jobTitle: "Dummy Test Account",
    avatarColor: "#4f46e5",
  },
  {
    schema: "creatives" as const,
    label: "Creatives",
    name: "Creatives Dummy User",
    email: "dummy.creatives@kelin.local",
    employeeId: "DUMMY-CREATIVES",
    role: "EMPLOYEE" as const,
    department: "Creatives",
    jobTitle: "Dummy Test Account",
    avatarColor: "#0891b2",
  },
  ...(["public", "creatives"] as const).map((schema) => ({
    schema,
    label: schema === "public" ? "R&D" : "Creatives",
    name: "Dual Admin Dummy",
    email: "dummy.admin@kelin.local",
    employeeId: "DUMMY-ADMIN",
    role: "ADMIN" as const,
    department: schema === "public" ? "Research and Development" : "Creatives",
    jobTitle: "Dummy Admin (both departments)",
    avatarColor: "#7c3aed",
  })),
];

async function main() {
  const rawUrl = process.env.DATABASE_URL?.trim();
  if (!rawUrl) {
    console.error("DATABASE_URL is not set.");
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(DUMMY_PASSWORD, 10);

  for (const account of ACCOUNTS) {
    const client = new PrismaClient({
      datasources: { db: { url: withSchema(rawUrl, account.schema) } },
    });
    try {
      const user = await client.user.upsert({
        where: { email: account.email },
        update: {
          name: account.name,
          employeeId: account.employeeId,
          passwordHash,
          role: account.role,
          department: account.department,
          jobTitle: account.jobTitle,
          avatarColor: account.avatarColor,
          isActive: true,
        },
        create: {
          name: account.name,
          email: account.email,
          employeeId: account.employeeId,
          passwordHash,
          role: account.role,
          department: account.department,
          jobTitle: account.jobTitle,
          avatarColor: account.avatarColor,
          isActive: true,
        },
        select: { id: true, email: true, employeeId: true, role: true },
      });
      console.log(`[${account.label}] Upserted ${user.email} (${user.employeeId}, ${user.role})`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (account.schema === "creatives" && /does not exist|schema/i.test(message)) {
        console.warn(
          `[${account.label}] Skipped: the "creatives" schema/tables do not exist yet. Run Task 3 (prisma migrate deploy with ?schema=creatives) first, then re-run this script.`,
        );
      } else {
        console.error(`[${account.label}] Failed: ${message}`);
        process.exitCode = 1;
      }
    } finally {
      await client.$disconnect();
    }
  }
}

main();
