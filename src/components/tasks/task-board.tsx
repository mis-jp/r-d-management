"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import type { TaskStatus } from "@prisma/client";
import { CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { STATUS_LABELS, TASK_STATUSES } from "@/lib/constants";
import { canDropOnStatus, canEditOnBoard, canEditProgress } from "@/lib/board-rules";
import { resolveWorkState } from "@/lib/task-rules";
import type { SessionUser } from "@/lib/auth/session";
import type { TaskListItem } from "@/server/repositories/task-repository";
import { updateWorkAction } from "@/server/actions/task-actions";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { DragScroll } from "@/components/ui/drag-scroll";
import { Avatar, ProgressBar } from "@/components/ui/misc";
import { DueDate, OpenBadge, PriorityBadge, TagChip } from "./badges";
import { StatusMenu } from "./status-menu";

type Props = {
  tasks: TaskListItem[];
  viewer: SessionUser;
  groupBy?: "status" | "priority";
  hideCancelled?: boolean;
};

type WorkChange = { status?: TaskStatus; progress?: number };
type OptimisticMove = WorkChange & { id: string };

const PRIORITY_COLUMNS = ["URGENT", "HIGH", "NORMAL", "LOW"] as const;

/** Applies a status/progress change locally with the same rules the server uses, so the card moves instantly. */
function applyMove(tasks: TaskListItem[], move: OptimisticMove): TaskListItem[] {
  return tasks.map((task) => {
    if (task.id !== move.id) return task;
    const next = resolveWorkState(
      { status: task.status, progress: task.progress, completedAt: task.completedAt },
      move,
    );
    return { ...task, status: next.status, progress: next.progress, completedAt: next.completedAt };
  });
}

/**
 * Kanban-style board. Grouped by status, cards can be dragged between columns; the progress slider
 * and the status menu work in either grouping. Every change goes through `updateWorkAction`, which
 * re-checks permissions on the server, and the card reverts if the server rejects it.
 */
export function TaskBoard({ tasks, viewer, groupBy = "status", hideCancelled = true }: Props) {
  const [items, applyOptimistic] = useOptimistic(tasks, applyMove);
  const [, startTransition] = useTransition();
  const [dragId, setDragId] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<TaskListItem | null>(null);

  const byStatus = groupBy === "status";
  const dragging = dragId ? (items.find((task) => task.id === dragId) ?? null) : null;

  const columns = byStatus
    ? TASK_STATUSES.filter((s) => !(hideCancelled && s === "CANCELLED")).map((s) => ({
        key: s as string,
        label: STATUS_LABELS[s],
        items: items.filter((t) => t.status === s),
      }))
    : PRIORITY_COLUMNS.map((p) => ({
        key: p as string,
        label: p.charAt(0) + p.slice(1).toLowerCase(),
        items: items.filter((t) => t.priority === p),
      }));

  function commit(task: TaskListItem, change: WorkChange) {
    const next = resolveWorkState(
      { status: task.status, progress: task.progress, completedAt: task.completedAt },
      change,
    );
    const message =
      next.status !== task.status
        ? `${task.taskKey} moved to ${STATUS_LABELS[next.status]}.`
        : `${task.taskKey} progress set to ${next.progress}%.`;

    startTransition(async () => {
      applyOptimistic({ id: task.id, ...change });
      const res = await updateWorkAction({ taskId: task.id, ...change });
      if (res.ok) toast.success(message);
      else toast.error(res.error);
    });
  }

  function isDropTarget(key: string) {
    return byStatus && dragging !== null && canDropOnStatus(viewer, dragging, key as TaskStatus);
  }

  function endDrag() {
    setDragId(null);
    setOverKey(null);
  }

  function handleDrop(target: TaskStatus) {
    const task = dragging;
    endDrag();
    if (!task || !canDropOnStatus(viewer, task, target)) return;
    if (target === "COMPLETED") setConfirming(task);
    else commit(task, { status: target });
  }

  return (
    <>
      <DragScroll>
        <div className="flex w-max min-w-full gap-4">
          {columns.map((col) => {
            const droppable = isDropTarget(col.key);
            const hovered = overKey === col.key && droppable;
            return (
              <section
                key={col.key}
                className={cn(
                  "flex w-[18.5rem] shrink-0 flex-col rounded-2xl bg-slate-100/70 transition-[box-shadow,background-color] duration-150",
                  droppable && "ring-2 ring-brand-500/25",
                  hovered && "bg-brand-500/10 ring-brand-500/70",
                )}
                aria-label={`${col.label} column`}
                onDragOver={(event) => {
                  if (!droppable) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  if (overKey !== col.key) setOverKey(col.key);
                }}
                onDragLeave={(event) => {
                  if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
                  setOverKey((key) => (key === col.key ? null : key));
                }}
                onDrop={(event) => {
                  if (!droppable) return;
                  event.preventDefault();
                  handleDrop(col.key as TaskStatus);
                }}
              >
                <header className="flex items-center justify-between gap-2 px-3.5 pb-2 pt-3">
                  <h2 className="truncate text-xs font-semibold uppercase tracking-wide text-slate-600">
                    {col.label}
                  </h2>
                  <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-500">
                    {col.items.length}
                  </span>
                </header>
                <ul className="flex-1 space-y-2.5 px-2.5 pb-3">
                  {col.items.length === 0 && (
                    <li className="rounded-xl border border-dashed border-slate-300 px-3 py-8 text-center text-xs text-slate-500">
                      {droppable ? "Drop here" : "No tasks"}
                    </li>
                  )}
                  {col.items.map((task) => (
                    <li key={task.id}>
                      <BoardCard
                        task={task}
                        viewer={viewer}
                        canDrag={byStatus && canEditOnBoard(viewer, task)}
                        isDragging={dragId === task.id}
                        onDragStart={(id) => {
                          // Deferred so the drag image is captured before the card restyles itself.
                          window.setTimeout(() => setDragId(id), 0);
                        }}
                        onDragEnd={endDrag}
                        onProgress={(progress) => commit(task, { progress })}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </DragScroll>

      <Dialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <DialogContent
          title="Mark task as completed?"
          description={
            confirming
              ? `${confirming.taskKey}: ${confirming.title} will be set to 100% progress and its completion time recorded.`
              : undefined
          }
        >
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(null)}>
              Cancel
            </Button>
            <Button
              variant="success"
              onClick={() => {
                const task = confirming;
                setConfirming(null);
                if (task) commit(task, { status: "COMPLETED" });
              }}
            >
              Mark completed
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

type CardProps = {
  task: TaskListItem;
  viewer: SessionUser;
  canDrag: boolean;
  isDragging: boolean;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
  onProgress: (progress: number) => void;
};

function BoardCard({ task, viewer, canDrag, isDragging, onDragStart, onDragEnd, onProgress }: CardProps) {
  const isAdmin = viewer.role === "ADMIN";
  const canUpdate = isAdmin || task.assigneeId === viewer.id;
  // Some browsers start a card drag instead of moving a slider thumb, so drag is off while a slider is held.
  const [sliderHeld, setSliderHeld] = useState(false);

  return (
    <article
      draggable={canDrag && !sliderHeld}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", task.taskKey);
        onDragStart(task.id);
      }}
      onDragEnd={onDragEnd}
      className={cn(
        "rounded-xl border border-slate-200/80 bg-surface p-3.5",
        "shadow-xs transition-[box-shadow,border-color,opacity] duration-150",
        "hover:border-slate-300 hover:shadow-sm",
        "focus-within:border-brand-300 focus-within:ring-2 focus-within:ring-brand-500/15",
        isDragging && "opacity-40",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] font-medium tracking-wide text-slate-500">{task.taskKey}</span>
        <PriorityBadge priority={task.priority} className="shrink-0" />
      </div>

      <Link
        href={`/tasks/${task.taskKey}`}
        draggable={false}
        className="mt-2 block text-sm font-semibold leading-snug text-slate-900 hover:text-brand-700"
      >
        <span className="line-clamp-2">{task.title}</span>
      </Link>

      {task.tags.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1">
          {task.tags.slice(0, 3).map((tag) => (
            <TagChip key={tag.id} name={tag.name} color={tag.color} />
          ))}
          {task.tags.length > 3 && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
              +{task.tags.length - 3}
            </span>
          )}
        </div>
      )}

      <CardProgress
        task={task}
        editable={canEditProgress(viewer, task)}
        onGrab={() => {
          setSliderHeld(true);
          window.addEventListener("pointerup", () => setSliderHeld(false), { once: true });
        }}
        onCommit={onProgress}
      />

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
        <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500">
          <CalendarDays className="size-3.5 shrink-0 text-slate-400" aria-hidden />
          <DueDate date={task.dueDate} status={task.status} className="truncate text-xs" />
        </div>
        {task.assignee ? (
          <div className="flex max-w-[46%] items-center gap-1.5" title={task.assignee.name}>
            <Avatar name={task.assignee.name} color={task.assignee.avatarColor} size="sm" />
            <span className="truncate text-[11px] font-medium text-slate-600">
              {task.assignee.name.split(" ")[0]}
            </span>
          </div>
        ) : (
          <OpenBadge />
        )}
      </div>

      {canUpdate && (
        <div className="mt-2.5">
          <StatusMenu
            taskId={task.id}
            taskKey={task.taskKey}
            title={task.title}
            status={task.status as TaskStatus}
            isAdmin={isAdmin}
          />
        </div>
      )}
    </article>
  );
}

type CardProgressProps = {
  task: TaskListItem;
  editable: boolean;
  onGrab: () => void;
  onCommit: (progress: number) => void;
};

/** Progress bar that becomes a slider for people allowed to edit; the value is saved when they let go. */
function CardProgress({ task, editable, onGrab, onCommit }: CardProgressProps) {
  const [value, setValue] = useState(task.progress);
  const [synced, setSynced] = useState(task.progress);
  // The last value handed to the server, so pointer-up, key-up and blur don't save the same value twice.
  const [sent, setSent] = useState(task.progress);
  if (synced !== task.progress) {
    setSynced(task.progress);
    setValue(task.progress);
    setSent(task.progress);
  }

  function commit() {
    if (value === sent) return;
    setSent(value);
    onCommit(value);
  }

  if (!editable) {
    return (
      <div className="mt-3 flex items-center gap-2">
        <ProgressBar value={task.progress} label={`${task.taskKey} progress`} />
        <span className="shrink-0 text-[11px] tabular-nums text-slate-500">{task.progress}%</span>
      </div>
    );
  }

  return (
    <div className="mt-3 flex items-center gap-2" data-no-drag onPointerDown={onGrab}>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={value}
        onChange={(event) => setValue(Number(event.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        aria-label={`${task.taskKey} progress`}
        aria-valuetext={`${value} percent`}
        className="h-4 min-w-0 flex-1 cursor-pointer"
      />
      <span className="w-8 shrink-0 text-right text-[11px] tabular-nums text-slate-500">{value}%</span>
    </div>
  );
}
