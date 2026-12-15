import type {
  AutomationKind,
  AutomationStatus,
} from "@/convex/lib/validators";
import { formatRelativeTime } from "@/lib/format";
import { BellRing } from "lucide-react";

export interface Activity {
  kind: AutomationKind;
  status: AutomationStatus;
  createdAt: number;
}

function describeActivity(kind: AutomationKind, status: AutomationStatus): string {
  if (kind === "request_notification") {
    if (status === "queued") return "Notification queued";
    if (status === "sent") return "Notification sent";
    return "Notification failed";
  }
  if (kind === "overdue_reminder") {
    if (status === "queued") return "Reminder queued";
    if (status === "sent") return "Reminder sent";
    return "Reminder failed";
  }
  return "Workflow error logged";
}

export function ActivityLine({
  activity,
  className = "",
}: {
  activity: Activity | null;
  className?: string;
}) {
  if (!activity) {
    return (
      <p className={`text-xs text-slate-500 ${className}`}>
        No automation activity yet.
      </p>
    );
  }
  const isFailure = activity.status === "failed";
  return (
    <p
      className={`flex items-center gap-1.5 text-xs ${
        isFailure ? "text-rose-700" : "text-slate-600"
      } ${className}`}
    >
      <BellRing className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>
        {describeActivity(activity.kind, activity.status)}{" "}
        <time
          dateTime={new Date(activity.createdAt).toISOString()}
          title={new Date(activity.createdAt).toLocaleString()}
          className="text-slate-500"
        >
          {formatRelativeTime(activity.createdAt)}
        </time>
      </span>
    </p>
  );
}
