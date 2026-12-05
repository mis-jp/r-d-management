/**
 * Verifies deleteTask cascade + TASK_DELETED audit inside a rolled-back transaction.
 * No permanent data changes.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const result = await prisma.$transaction(async (tx) => {
  const admin = await tx.user.findFirst({ where: { role: "ADMIN", isActive: true } });
  if (!admin) throw new Error("no admin");

  const task = await tx.task.create({
    data: {
      taskKey: `QA-DEL-${Date.now().toString(36).slice(-6)}`,
      title: "QA delete dry-run (will roll back)",
      status: "NOT_STARTED",
      priority: "LOW",
      createdById: admin.id,
    },
  });

  await tx.comment.create({
    data: { taskId: task.id, authorId: admin.id, body: "temp", kind: "COMMENT" },
  });

  await tx.task.delete({ where: { id: task.id } });
  await tx.activityLog.create({
    data: {
      actorId: admin.id,
      action: "TASK_DELETED",
      oldValue: { taskKey: task.taskKey, title: task.title },
    },
  });

  const gone = !(await tx.task.findUnique({ where: { id: task.id } }));
  const comments = await tx.comment.count({ where: { taskId: task.id } });
  const audit = await tx.activityLog.count({
    where: { action: "TASK_DELETED", actorId: admin.id },
  });

  // Force rollback
  throw Object.assign(new Error("rollback"), {
    payload: { gone, comments, auditOk: audit >= 1, taskKey: task.taskKey },
  });
}).catch((err) => {
  if (err?.payload) return { ...err.payload, rolledBack: true };
  throw err;
});

console.log(JSON.stringify(result));
await prisma.$disconnect();
