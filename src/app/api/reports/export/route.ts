import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { toCsv, type CsvCell } from "@/lib/csv";
import { resolveRange } from "@/lib/date-range";
import { STATUS_LABELS } from "@/lib/constants";
import { getReports } from "@/server/services/metrics-service";

const EXPORT_TYPES = ["department", "employees"] as const;
type ExportType = (typeof EXPORT_TYPES)[number];

const BOM = "\uFEFF";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const params = new URL(request.url).searchParams;
  const type = params.get("type") as ExportType | null;
  if (!type || !EXPORT_TYPES.includes(type)) {
    return NextResponse.json({ error: "Unknown export type." }, { status: 400 });
  }

  const range = resolveRange(params.get("range") ?? undefined, "90d");
  const report = await getReports(range);
  const stamp = new Date().toISOString().slice(0, 10);

  let rows: CsvCell[][];
  if (type === "department") {
    const created = report.createdVsCompleted.reduce((sum, b) => sum + b.created, 0);
    rows = [
      ["Department report"],
      ["Range", range.label],
      ["Generated", new Date().toISOString()],
      [],
      ["Metric", "Value"],
      ["Created", created],
      ["Completed", report.totals.completed],
      ["Completion rate (%)", report.totals.rate ?? ""],
      ["Average completion time (days)", report.averageCompletionDays ?? ""],
      ["Average progress (%)", report.averageProgress ?? ""],
      ["Currently overdue", report.currentOverdue],
      [],
      ["Status (current snapshot)", "Count"],
      ...report.status.map((s) => [STATUS_LABELS[s.status], s.count]),
      [],
      ["Period", "Created", "Completed"],
      ...report.createdVsCompleted.map((b) => [b.label, b.created, b.completed]),
    ];
  } else {
    rows = [
      [
        "Name",
        "Employee ID",
        "Job title",
        "Active",
        "Not started",
        "In progress",
        "In review",
        "On hold",
        "Overdue",
        "Claimed in range",
        "Completed in range",
        "Tasks in period",
        "Completion rate (%)",
        "Average progress (%)",
        "Estimated active minutes",
        "Active without estimate",
      ],
      ...report.byEmployee.map((e) => [
        e.name,
        e.employeeId,
        e.jobTitle,
        e.active,
        e.notStarted,
        e.inProgress,
        e.inReview,
        e.onHold,
        e.overdue,
        e.claimedInRange,
        e.completedInRange,
        e.periodTotal,
        e.completionRate ?? "",
        e.averageProgress ?? "",
        e.estimatedActiveMinutes,
        e.activeWithoutEstimate,
      ]),
    ];
  }

  const filename = `${type}-report-${range.key}-${stamp}.csv`;
  return new NextResponse(BOM + toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
