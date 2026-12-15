import { CalendarDays, Info } from "lucide-react";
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
    <li className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-slate-300 sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-base font-bold text-brand-700 ring-1 ring-inset ring-brand-100"
            aria-hidden
          >
            {personName.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-base font-semibold text-slate-900">
                {title}
              </h2>
              <StatusBadge status={status} />
            </div>
            <p className="mt-0.5 text-sm text-slate-500">
              {personLabel}{" "}
              <span className="font-medium text-slate-700">{personName}</span>
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200">
                <CalendarDays className="h-3.5 w-3.5 text-slate-400" aria-hidden />
                {formatDateRange(startDate, endDate)}
              </span>
              <ActivityLine activity={activity} />
            </div>
            {note ? (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-700">
                <Info className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {note}
              </p>
            ) : null}
          </div>
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">{actions}</div>
        ) : null}
      </div>
    </li>
  );
}
