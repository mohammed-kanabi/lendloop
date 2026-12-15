"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  Activity,
  AlertTriangle,
  Handshake,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ActivityLine } from "@/components/ActivityLine";
import { Button } from "@/components/Button";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { ListSkeleton, Skeleton } from "@/components/Skeleton";
import { StatusBadge } from "@/components/StatusBadge";
import { api } from "@/convex/_generated/api";
import { CATEGORY_LABELS } from "@/lib/constants";
import { friendlyError } from "@/lib/errors";
import { formatDateRange, formatRelativeTime } from "@/lib/format";

type AdminTool = FunctionReturnType<typeof api.admin.listTools>[number];
type AdminLoan = FunctionReturnType<typeof api.admin.listLoans>[number];
type AdminUser = FunctionReturnType<typeof api.admin.listUsers>[number];
type AdminHealth = FunctionReturnType<typeof api.admin.automationHealth>;

const EVENT_LABELS: Record<AdminHealth["failedEvents"][number]["kind"], string> = {
  request_notification: "Request notification",
  overdue_reminder: "Overdue reminder",
  workflow_error: "Workflow error",
};

const tableClass = "min-w-full divide-y divide-slate-200 text-left text-sm";
const thClass = "whitespace-nowrap bg-slate-50 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500 first:rounded-l-lg last:rounded-r-lg";
const tdClass = "px-4 py-3.5 align-middle text-slate-700";
const rowClass = "transition hover:bg-slate-50/70";

function StatTile({
  icon: Icon,
  label,
  value,
  tone = "brand",
}: {
  icon: LucideIcon;
  label: string;
  value: number | undefined;
  tone?: "brand" | "danger";
}) {
  const iconClass =
    tone === "danger" && value
      ? "bg-rose-50 text-rose-600 ring-rose-100"
      : "bg-brand-50 text-brand-600 ring-brand-100";
  return (
    <div className="flex items-center gap-4 rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <span
        className={`flex h-11 w-11 items-center justify-center rounded-xl ring-1 ring-inset ${iconClass}`}
        aria-hidden
      >
        <Icon className="h-5 w-5" />
      </span>
      <div>
        <p className="text-sm text-slate-500">{label}</p>
        {value === undefined ? (
          <Skeleton className="mt-1 h-7 w-10" />
        ) : (
          <p className="text-2xl font-bold tracking-tight text-slate-900">{value}</p>
        )}
      </div>
    </div>
  );
}

function SectionCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="border-b border-slate-100 px-5 py-4">
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        {description ? (
          <p className="mt-0.5 text-sm text-slate-500">{description}</p>
        ) : null}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function HealthPanel({
  health,
  onDismiss,
  onRetry,
}: {
  health: AdminHealth | undefined;
  onDismiss: (event: AdminHealth["failedEvents"][number]) => void;
  onRetry: (row: AdminHealth["outbox"][number]) => void;
}) {
  if (health === undefined) {
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-40 w-full rounded-lg" />
        <Skeleton className="h-40 w-full rounded-lg" />
      </div>
    );
  }
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <Activity className="h-4 w-4 text-rose-500" aria-hidden />
          Recent failed events ({health.failedEvents.length})
        </h3>
        {health.failedEvents.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">
            No failed automation events. All clear.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {health.failedEvents.map((event) => (
              <li
                key={event._id}
                className="rounded-lg border border-rose-200 bg-rose-50/50 p-3 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-slate-900">
                    {EVENT_LABELS[event.kind]}
                  </span>
                  <StatusBadge status={event.status} />
                </div>
                <p className="mt-1 break-words text-xs text-slate-700">
                  {event.detail}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Attempt {event.attempt} ·{" "}
                  {formatRelativeTime(event.createdAt)} ·{" "}
                  <span className="font-mono">{event.idempotencyKey}</span>
                </p>
                <div className="mt-2 flex justify-end">
                  <Button variant="secondary" size="sm" onClick={() => onDismiss(event)}>
                    Dismiss
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <h3 className="text-sm font-semibold text-slate-800">
          Outbox deliveries ({health.outbox.length})
        </h3>
        {health.outbox.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">
            No pending or failed deliveries.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {health.outbox.map((row) => (
              <li
                key={row._id}
                className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs text-slate-700">
                    {row.eventId.slice(0, 8)}… · loan {row.loanId.slice(0, 6)}…
                  </span>
                  <StatusBadge status={row.status} />
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Attempts: {row.attempts}/5
                  {row.status === "pending"
                    ? ` · next attempt ${formatRelativeTime(row.nextAttemptAt)}`
                    : ""}
                </p>
                {row.lastError ? (
                  <p className="mt-1 break-words text-xs text-rose-700">
                    {row.lastError}
                  </p>
                ) : null}
                {row.status === "failed" ? (
                  <div className="mt-2 flex justify-end">
                    <Button variant="secondary" size="sm" onClick={() => onRetry(row)}>
                      Retry
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function AdminPage() {
  const me = useQuery(api.users.getMe);
  const isAdmin = me?.role === "admin";
  const args = isAdmin ? {} : "skip";
  const loans = useQuery(api.admin.listLoans, args);
  const users = useQuery(api.admin.listUsers, args);
  const tools = useQuery(api.admin.listTools, args);
  const health = useQuery(api.admin.automationHealth, args);
  const removeTool = useMutation(api.admin.removeTool);
  const setTrustedLender = useMutation(api.admin.setTrustedLender);
  const dismissEvent = useMutation(api.admin.dismissEvent);
  const retryDelivery = useMutation(api.admin.retryDelivery);
  const [dismissTarget, setDismissTarget] = useState<
    AdminHealth["failedEvents"][number] | null
  >(null);
  const [removeTarget, setRemoveTarget] = useState<AdminTool | null>(null);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);

  if (me === undefined || me === null) {
    return <ListSkeleton />;
  }

  if (!isAdmin) {
    return (
      <EmptyState
        icon={<ShieldCheck className="h-8 w-8" aria-hidden />}
        title="Admins only"
        description="You don't have access to this page."
      />
    );
  }

  async function toggleTrusted(user: AdminUser) {
    setTogglingUserId(user._id);
    try {
      await setTrustedLender({
        userId: user._id,
        trustedLender: !user.trustedLender,
      });
      toast.success(
        user.trustedLender
          ? `${user.name} is no longer a Trusted Lender.`
          : `${user.name} is now a Trusted Lender.`,
      );
    } catch (error) {
      toast.error(friendlyError(error));
    } finally {
      setTogglingUserId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin"
        description="Moderation, trusted lenders, and automation health. Every action here is enforced in Convex."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          icon={Wrench}
          label="Active listings"
          value={tools?.filter((tool) => tool.removedAt === null).length}
        />
        <StatTile
          icon={Handshake}
          label="Approved loans"
          value={loans?.filter((loan) => loan.status === "approved").length}
        />
        <StatTile icon={Users} label="Users" value={users?.length} />
        <StatTile
          icon={AlertTriangle}
          label="Needs attention"
          tone="danger"
          value={
            health === undefined
              ? undefined
              : health.failedEvents.length +
                health.outbox.filter((row) => row.status === "failed").length
          }
        />
      </div>

      <SectionCard
        title="Automation health"
        description="Failed automation events and webhook outbox deliveries that need attention."
      >
        <HealthPanel
          health={health}
          onDismiss={setDismissTarget}
          onRetry={async (row) => {
            try {
              await retryDelivery({ outboxId: row._id });
              toast.success("Delivery queued for retry.");
            } catch (error) {
              toast.error(friendlyError(error));
            }
          }}
        />
      </SectionCard>

      <SectionCard
        title="Listings"
        description="Admins can remove any listing. Removed listings are hidden and pending requests are declined."
      >
        {tools === undefined ? (
          <ListSkeleton count={3} />
        ) : tools.length === 0 ? (
          <p className="text-sm text-slate-500">No listings yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th className={thClass}>Tool</th>
                  <th className={thClass}>Category</th>
                  <th className={thClass}>Owner</th>
                  <th className={thClass}>Status</th>
                  <th className={thClass}>Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tools.map((tool) => (
                  <tr key={tool._id} className={rowClass}>
                    <td className={`${tdClass} font-medium text-slate-900`}>
                      {tool.name}
                    </td>
                    <td className={tdClass}>{CATEGORY_LABELS[tool.category]}</td>
                    <td className={tdClass}>{tool.ownerFirstName}</td>
                    <td className={tdClass}>
                      {tool.removedAt === null ? (
                        <StatusBadge status="available" />
                      ) : (
                        <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-500/20">
                          Removed
                        </span>
                      )}
                    </td>
                    <td className={tdClass}>
                      {tool.removedAt === null ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                          onClick={() => setRemoveTarget(tool)}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden />
                          Remove
                        </Button>
                      ) : (
                        <span className="text-xs text-slate-500">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <SectionCard title="All loans" description="Every request across the neighborhood.">
        {loans === undefined ? (
          <ListSkeleton count={3} />
        ) : loans.length === 0 ? (
          <p className="text-sm text-slate-500">No loans yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th className={thClass}>Tool</th>
                  <th className={thClass}>Borrower</th>
                  <th className={thClass}>Lender</th>
                  <th className={thClass}>Dates</th>
                  <th className={thClass}>Status</th>
                  <th className={thClass}>Latest automation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(loans as AdminLoan[]).map((loan) => (
                  <tr key={loan._id} className={rowClass}>
                    <td className={`${tdClass} font-medium text-slate-900`}>
                      {loan.toolName}
                    </td>
                    <td className={tdClass}>{loan.borrowerFirstName}</td>
                    <td className={tdClass}>{loan.lenderFirstName}</td>
                    <td className={`${tdClass} whitespace-nowrap`}>
                      {formatDateRange(loan.startDate, loan.endDate)}
                    </td>
                    <td className={tdClass}>
                      <StatusBadge status={loan.status} />
                    </td>
                    <td className={tdClass}>
                      <ActivityLine activity={loan.activity} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Users"
        description="Grant or revoke the Trusted Lender badge."
      >
        {users === undefined ? (
          <ListSkeleton count={3} />
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th className={thClass}>Name</th>
                  <th className={thClass}>Email</th>
                  <th className={thClass}>Role</th>
                  <th className={thClass}>Trusted Lender</th>
                  <th className={thClass}>Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((user) => (
                  <tr key={user._id} className={rowClass}>
                    <td className={`${tdClass} font-medium text-slate-900`}>
                      {user.name}
                    </td>
                    <td className={tdClass}>{user.email || "—"}</td>
                    <td className={tdClass}>
                      <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {user.role === "admin" ? "Admin" : "User"}
                      </span>
                    </td>
                    <td className={tdClass}>
                      {user.trustedLender ? (
                        <StatusBadge status="approved" />
                      ) : (
                        <span className="text-xs text-slate-500">No</span>
                      )}
                    </td>
                    <td className={tdClass}>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={togglingUserId === user._id}
                        onClick={() => toggleTrusted(user)}
                      >
                        {user.trustedLender ? (
                          <>
                            <ShieldOff className="h-3.5 w-3.5" aria-hidden />
                            Revoke
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                            Grant
                          </>
                        )}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {removeTarget ? (
        <ConfirmDialog
          title={`Remove ${removeTarget.name}?`}
          description="The listing is hidden from all views and pending requests are declined. This cannot be undone from the UI."
          confirmLabel="Remove listing"
          tone="danger"
          onClose={() => setRemoveTarget(null)}
          onConfirm={async () => {
            await removeTool({ toolId: removeTarget._id });
            toast.success("Listing removed.");
          }}
        />
      ) : null}

      {dismissTarget ? (
        <ConfirmDialog
          title="Dismiss this failed event?"
          description="The event is deleted from automation health. Do this once the cause is handled; it cannot be undone."
          confirmLabel="Dismiss"
          tone="danger"
          onClose={() => setDismissTarget(null)}
          onConfirm={async () => {
            await dismissEvent({ eventId: dismissTarget._id });
            toast.success("Event dismissed.");
          }}
        />
      ) : null}
    </div>
  );
}
