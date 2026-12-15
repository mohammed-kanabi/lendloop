"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Inbox } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { LoanRow } from "@/components/LoanRow";
import { PageHeader } from "@/components/PageHeader";
import { ListSkeleton } from "@/components/Skeleton";
import { buttonClassName } from "@/components/buttonStyles";
import { api } from "@/convex/_generated/api";

type MyRequest = FunctionReturnType<typeof api.loans.listMine>[number];

export default function MyRequestsPage() {
  const loans = useQuery(api.loans.listMine);
  const cancelLoan = useMutation(api.loans.cancel);
  const [cancelTarget, setCancelTarget] = useState<MyRequest | null>(null);

  return (
    <div>
      <PageHeader
        title="My requests"
        description="Tools you've asked to borrow, newest first."
        action={
          <Link href="/dashboard" className={buttonClassName("secondary")}>
            Browse tools
          </Link>
        }
      />

      <div className="mt-6">
        {loans === undefined ? (
          <ListSkeleton />
        ) : loans.length === 0 ? (
          <EmptyState
            icon={<Inbox className="h-8 w-8" aria-hidden />}
            title="No requests yet"
            description="Browse tools and send a request with the dates you need."
            action={
              <Link href="/dashboard" className={buttonClassName()}>
                Browse tools
              </Link>
            }
          />
        ) : (
          <ul className="space-y-3">
            {loans.map((loan) => (
              <LoanRow
                key={loan._id}
                title={loan.toolName}
                personLabel="Lent by"
                personName={loan.lenderFirstName}
                startDate={loan.startDate}
                endDate={loan.endDate}
                status={loan.status}
                activity={loan.activity}
                note={
                  loan.toolRemoved
                    ? "This listing was removed by the owner or an admin."
                    : null
                }
                actions={
                  loan.status === "pending" ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setCancelTarget(loan)}
                    >
                      Cancel request
                    </Button>
                  ) : undefined
                }
              />
            ))}
          </ul>
        )}
      </div>

      {cancelTarget ? (
        <ConfirmDialog
          title={`Cancel request for ${cancelTarget.toolName}?`}
          description="The lender will be notified that you no longer need the tool."
          confirmLabel="Cancel request"
          onClose={() => setCancelTarget(null)}
          onConfirm={async () => {
            await cancelLoan({ loanId: cancelTarget._id });
            toast.success("Request cancelled.");
          }}
        />
      ) : null}
    </div>
  );
}
