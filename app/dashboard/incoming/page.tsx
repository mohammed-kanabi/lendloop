"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ClipboardList } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { LoanRow } from "@/components/LoanRow";
import { PageHeader } from "@/components/PageHeader";
import { ListSkeleton } from "@/components/Skeleton";
import { api } from "@/convex/_generated/api";

type IncomingLoan = FunctionReturnType<typeof api.loans.listIncoming>[number];
type ActionKind = "approve" | "decline" | "return";
type PendingAction = { loan: IncomingLoan; kind: ActionKind } | null;

const ACTION_COPY: Record<
  ActionKind,
  { title: (tool: string) => string; description: string; confirmLabel: string }
> = {
  approve: {
    title: (tool) => `Approve request for ${tool}?`,
    description:
      "The borrower will be notified. Any overlapping pending requests on this tool are declined automatically.",
    confirmLabel: "Approve request",
  },
  decline: {
    title: (tool) => `Decline request for ${tool}?`,
    description: "The borrower will be notified that this request was declined.",
    confirmLabel: "Decline request",
  },
  return: {
    title: (tool) => `Mark ${tool} as returned?`,
    description:
      "Use this once you have the tool back. The borrower will be notified.",
    confirmLabel: "Mark returned",
  },
};

export default function IncomingPage() {
  const loans = useQuery(api.loans.listIncoming);
  const approveLoan = useMutation(api.loans.approve);
  const declineLoan = useMutation(api.loans.decline);
  const markReturned = useMutation(api.loans.markReturned);
  const [action, setAction] = useState<PendingAction>(null);

  async function runAction() {
    if (!action) return;
    const { loan, kind } = action;
    if (kind === "approve") {
      const result = await approveLoan({ loanId: loan._id });
      toast.success(
        result.autoDeclinedLoanIds.length > 0
          ? `Request approved. ${result.autoDeclinedLoanIds.length} overlapping pending request(s) were declined.`
          : "Request approved.",
      );
    } else if (kind === "decline") {
      await declineLoan({ loanId: loan._id });
      toast.success("Request declined.");
    } else {
      await markReturned({ loanId: loan._id });
      toast.success("Loan marked as returned.");
    }
  }

  const copy = action ? ACTION_COPY[action.kind] : null;

  return (
    <div>
      <PageHeader
        title="Incoming requests"
        description="Requests for tools you own. Approve or decline, then mark returned when the tool is back."
      />

      <div className="mt-6">
        {loans === undefined ? (
          <ListSkeleton />
        ) : loans.length === 0 ? (
          <EmptyState
            icon={<ClipboardList className="h-8 w-8" aria-hidden />}
            title="No incoming requests yet"
            description="When a neighbor asks to borrow one of your tools, it will show up here."
          />
        ) : (
          <ul className="space-y-3">
            {/* Requests waiting for an answer first; otherwise newest first, as the query returns. */}
            {[...loans]
              .sort(
                (a, b) =>
                  Number(b.status === "pending") - Number(a.status === "pending"),
              )
              .map((loan) => (
              <LoanRow
                key={loan._id}
                title={loan.toolName}
                personLabel="Requested by"
                personName={loan.borrowerFirstName}
                startDate={loan.startDate}
                endDate={loan.endDate}
                status={loan.status}
                activity={loan.activity}
                note={
                  loan.toolRemoved
                    ? "This listing was removed. You can still mark an approved loan as returned."
                    : null
                }
                actions={
                  loan.status === "pending" ? (
                    <>
                      <Button
                        size="sm"
                        onClick={() => setAction({ loan, kind: "approve" })}
                      >
                        Approve
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setAction({ loan, kind: "decline" })}
                      >
                        Decline
                      </Button>
                    </>
                  ) : loan.status === "approved" ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setAction({ loan, kind: "return" })}
                    >
                      Mark returned
                    </Button>
                  ) : undefined
                }
              />
            ))}
          </ul>
        )}
      </div>

      {action && copy ? (
        <ConfirmDialog
          title={copy.title(action.loan.toolName)}
          description={copy.description}
          confirmLabel={copy.confirmLabel}
          tone={action.kind === "decline" ? "danger" : "primary"}
          onClose={() => setAction(null)}
          onConfirm={runAction}
        />
      ) : null}
    </div>
  );
}
