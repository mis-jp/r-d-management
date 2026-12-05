/**
 * Confirms the TASK_DELETED enum value exists (applied earlier via db push).
 * Prints only boolean/count data — never connection strings.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const enums = await prisma.$queryRawUnsafe(
  `SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'ActivityAction' ORDER BY e.enumsortorder`,
);
const hasTaskDeleted = enums.some((r) => r.enumlabel === "TASK_DELETED");
const taskCount = await prisma.task.count();
console.log(JSON.stringify({ hasTaskDeleted, taskCount, enumCount: enums.length }));
await prisma.$disconnect();
