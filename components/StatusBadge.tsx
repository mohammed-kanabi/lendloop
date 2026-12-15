export type BadgeStatus =
  | "pending"
  | "approved"
  | "declined"
  | "cancelled"
  | "returned"
  | "available"
  | "on_loan"
  | "queued"
  | "sent"
  | "failed"
  | "delivered";

const CONFIG: Record<BadgeStatus, { label: string; className: string }> = {
  pending: {
    label: "Pending",
    className: "bg-amber-50 text-amber-800 ring-amber-600/20",
  },
  approved: {
    label: "Approved",
    className: "bg-brand-50 text-brand-700 ring-brand-600/20",
  },
  declined: {
    label: "Declined",
    className: "bg-rose-50 text-rose-800 ring-rose-600/20",
  },
  cancelled: {
    label: "Cancelled",
    className: "bg-slate-100 text-slate-700 ring-slate-500/20",
  },
  returned: {
    label: "Returned",
    className: "bg-slate-100 text-slate-700 ring-slate-500/20",
  },
  available: {
    label: "Available",
    className: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  },
  on_loan: {
    label: "On loan",
    className: "bg-amber-50 text-amber-800 ring-amber-600/20",
  },
  queued: {
    label: "Queued",
    className: "bg-slate-100 text-slate-700 ring-slate-500/20",
  },
  sent: {
    label: "Sent",
    className: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  },
  failed: {
    label: "Failed",
    className: "bg-rose-50 text-rose-800 ring-rose-600/20",
  },
  delivered: {
    label: "Delivered",
    className: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  },
};

export function StatusBadge({ status }: { status: BadgeStatus }) {
  const config = CONFIG[status];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold leading-none ring-1 ring-inset ${config.className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      {config.label}
    </span>
  );
}
