"use client";

import { useTransition } from "react";
import { ArchiveRestore } from "lucide-react";
import { toast } from "sonner";
import { restoreTaskFromBinAction } from "@/server/actions/task-actions";
import { Button } from "@/components/ui/button";

export function BinRestoreButton({ taskId, taskKey }: { taskId: string; taskKey: string }) {
  const [pending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      loading={pending}
      onClick={() =>
        startTransition(async () => {
          const res = await restoreTaskFromBinAction(taskId);
          if (res.ok) toast.success(res.message ?? `${taskKey} restored.`);
          else toast.error(res.error);
        })
      }
    >
      <ArchiveRestore /> Restore
    </Button>
  );
}
