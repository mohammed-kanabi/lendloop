import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import {
  compareDateStrings,
  isValidDateString,
  daysBetweenInclusive,
  rangesOverlap,
  todayUtc,
} from "./dates";
import { MAX_LOAN_DAYS } from "./validators";

type Ctx = QueryCtx | MutationCtx;

export type ToolAvailability = "available" | "on_loan";

export function validateLoanDates(
  startDate: string,
  endDate: string,
  now: number = Date.now(),
): void {
  if (!isValidDateString(startDate) || !isValidDateString(endDate)) {
    throw new ConvexError({ code: "INVALID_DATES" });
  }
  if (compareDateStrings(endDate, startDate) < 0) {
    throw new ConvexError({ code: "INVALID_DATE_RANGE" });
  }
  if (compareDateStrings(startDate, todayUtc(now)) < 0) {
    throw new ConvexError({ code: "START_DATE_IN_PAST" });
  }
  if (daysBetweenInclusive(startDate, endDate) > MAX_LOAN_DAYS) {
    throw new ConvexError({ code: "LOAN_TOO_LONG" });
  }
}

export async function findOverlappingLoan(
  ctx: Ctx,
  options: {
    toolId: Id<"tools">;
    startDate: string;
    endDate: string;
    status: "pending" | "approved";
    excludeLoanId?: Id<"loans">;
  },
): Promise<Doc<"loans"> | null> {
  const candidates = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) =>
      q.eq("toolId", options.toolId).eq("status", options.status),
    )
    .collect();
  return (
    candidates.find(
      (loan) =>
        loan._id !== options.excludeLoanId &&
        rangesOverlap(loan.startDate, loan.endDate, options.startDate, options.endDate),
    ) ?? null
  );
}

/** Approved loans that cover `today` across all tools, in one indexed query. */
export async function getOnLoanToolIds(
  ctx: Ctx,
  today: string,
): Promise<Set<string>> {
  const approved = await ctx.db
    .query("loans")
    .withIndex("by_status_endDate", (q) =>
      q.eq("status", "approved").gte("endDate", today),
    )
    .collect();
  return new Set(
    approved.filter((loan) => loan.startDate <= today).map((loan) => loan.toolId),
  );
}

export async function getToolAvailability(
  ctx: Ctx,
  toolId: Id<"tools">,
  today: string,
): Promise<ToolAvailability> {
  const approved = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) =>
      q.eq("toolId", toolId).eq("status", "approved"),
    )
    .collect();
  const onLoan = approved.some(
    (loan) => loan.startDate <= today && today <= loan.endDate,
  );
  return onLoan ? "on_loan" : "available";
}

/** Declines every pending loan on a tool (used when a listing is removed). */
export async function declinePendingLoansForTool(
  ctx: MutationCtx,
  toolId: Id<"tools">,
  now: number,
): Promise<Doc<"loans">[]> {
  const pending = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) =>
      q.eq("toolId", toolId).eq("status", "pending"),
    )
    .collect();
  const declined: Doc<"loans">[] = [];
  for (const loan of pending) {
    await ctx.db.patch(loan._id, { status: "declined", decidedAt: now });
    declined.push({ ...loan, status: "declined" as const, decidedAt: now });
  }
  return declined;
}

export async function getLatestActivity(
  ctx: Ctx,
  loanId: Id<"loans">,
): Promise<{
  kind: Doc<"automationEvents">["kind"];
  status: Doc<"automationEvents">["status"];
  createdAt: number;
} | null> {
  const event = await ctx.db
    .query("automationEvents")
    .withIndex("by_loan", (q) => q.eq("loanId", loanId))
    .order("desc")
    .first();
  if (!event) return null;
  return { kind: event.kind, status: event.status, createdAt: event.createdAt };
}
