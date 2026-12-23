"use client";

import { useState, useTransition } from "react";
import { Archive, ArchiveRestore, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { moveTaskToBinAction, setArchivedAction } from "@/server/actions/task-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";

type Props = {
  taskId: string;
  taskKey: string;
  title: string;
  isArchived: boolean;
};

/** Website list/card actions. Swipe is mobile-only; here Archive and Delete are always visible. */
export function TaskListActions({ taskId, taskKey, title, isArchived }: Props) {
  const [dialog, setDialog] = useState<"archive" | "delete" | null>(null);
  const [pending, startTransition] = useTransition();

  function run(fn: () => Promise<{ ok: true; message?: string } | { ok: false; error: string }>) {
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(res.message ?? "Saved.");
        setDialog(null);
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <>
      <div className="flex shrink-0 items-center gap-1">
        {isArchived ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => run(() => setArchivedAction(taskId, false))}
          >
            <ArchiveRestore /> Restore
          </Button>
        ) : (
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setDialog("archive")}>
            <Archive /> Archive
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="border-red-200 text-red-700 hover:bg-red-50 hover:text-red-700"
          disabled={pending}
          onClick={() => setDialog("delete")}
        >
          <Trash2 /> Delete
        </Button>
      </div>

      <Dialog open={dialog === "archive"} onOpenChange={(open) => setDialog(open ? "archive" : null)}>
        <DialogContent
          title={`Archive ${taskKey}?`}
          description="Archived tasks leave boards, lists, and metrics, but keep their history. You can restore them anytime."
        >
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)} disabled={pending}>
              Cancel
            </Button>
            <Button variant="danger" loading={pending} onClick={() => run(() => setArchivedAction(taskId, true))}>
              Archive task
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "delete"} onOpenChange={(open) => setDialog(open ? "delete" : null)}>
        <DialogContent
          title={`Move ${taskKey} to the recycle bin?`}
          description={`“${title}” will leave the task lists. Restore it from Bin within 30 days, or it will be permanently deleted.`}
        >
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)} disabled={pending}>
              Keep task
            </Button>
            <Button variant="danger" loading={pending} onClick={() => run(() => moveTaskToBinAction(taskId))}>
              <Trash2 /> Move to bin
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
