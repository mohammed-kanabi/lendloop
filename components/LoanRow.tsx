import { CalendarDays } from "lucide-react";
import type { ReactNode } from "react";
import type { LoanStatus } from "@/convex/lib/validators";
import { formatDateRange } from "@/lib/format";
import { ActivityLine, type Activity } from "./ActivityLine";
import { StatusBadge } from "./StatusBadge";

export function LoanRow({
  title,
  personLabel,
  personName,
  startDate,
  endDate,
  status,
  activity,
  note,
  actions,
}: {
  title: string;
  personLabel: string;
  personName: string;
  startDate: string;
  endDate: string;
  status: LoanStatus;
  activity: Activity | null;
  note?: string | null;
  actions?: ReactNode;
}) {
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <p className="text-sm text-slate-600">
            {personLabel} {personName}
          </p>
        </div>
        <StatusBadge status={status} />
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-700">
        <CalendarDays className="h-4 w-4 text-slate-400" aria-hidden />
        {formatDateRange(startDate, endDate)}
      </p>
      {note ? <p className="mt-1 text-xs text-amber-700">{note}</p> : null}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <ActivityLine activity={activity} />
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
    </li>
  );
}
