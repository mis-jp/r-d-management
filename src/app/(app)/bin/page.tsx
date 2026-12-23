import type { Metadata } from "next";
import { Trash2 } from "lucide-react";
import { requireAdmin } from "@/lib/auth/session";
import { daysLeftInBin } from "@/lib/bin";
import { BIN_RETENTION_DAYS } from "@/lib/constants";
import { listBinTasks } from "@/server/repositories/task-repository";
import { purgeExpiredBinTasks } from "@/server/services/task-service";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { LocalTime } from "@/components/shared/local-time";
import { PriorityBadge, StatusBadge } from "@/components/tasks/badges";
import { BinRestoreButton } from "@/components/tasks/bin-restore-button";

export const metadata: Metadata = { title: "Recycle Bin" };

export default async function BinPage() {
  await requireAdmin();
  await purgeExpiredBinTasks().catch((error) => console.error("[bin-purge]", error));
  const items = await listBinTasks();

  return (
    <>
      <PageHeader
        title="Recycle Bin"
        description={`Deleted tasks stay here for ${BIN_RETENTION_DAYS} days. Restore one to put it back in the task lists, or leave it and it will be permanently deleted.`}
      />
      <Card>
        {items.length === 0 ? (
          <EmptyState
            icon={<Trash2 />}
            title="The bin is empty."
            description="Deleted tasks appear here until they are restored or the 30-day window ends."
          />
        ) : (
          <ul className="divide-y">
            {items.map((task) => {
              const daysLeft = task.deletedAt ? daysLeftInBin(task.deletedAt) : 0;
              return (
                <li key={task.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-slate-500">{task.taskKey}</span>
                      <StatusBadge status={task.status} />
                      <PriorityBadge priority={task.priority} />
                    </div>
                    <p className="mt-1 font-medium text-slate-900">{task.title}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Moved to bin {task.deletedAt ? <LocalTime value={task.deletedAt} /> : "recently"}
                      {task.deletedBy?.name ? ` by ${task.deletedBy.name}` : ""}.{" "}
                      {daysLeft === 0
                        ? "This task is due for permanent deletion."
                        : `${daysLeft} day${daysLeft === 1 ? "" : "s"} left to restore.`}
                    </p>
                  </div>
                  <BinRestoreButton taskId={task.id} taskKey={task.taskKey} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
