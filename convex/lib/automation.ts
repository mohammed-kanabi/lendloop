import type { Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import type { MutationCtx } from "../_generated/server";
import { firstName } from "./display";
import { sanitizeDetail } from "./sanitize";
import {
  MAX_WEBHOOK_ATTEMPTS,
  type AutomationKind,
  type AutomationStatus,
  type EventType,
  type LoanStatus,
} from "./validators";

/** Exponential backoff between webhook attempts: 30s, 2m, 10m, 30m, 2h. */
export const WEBHOOK_BACKOFF_MS = [
  30_000,
  2 * 60_000,
  10 * 60_000,
  30 * 60_000,
  2 * 60 * 60_000,
] as const;

export function backoffDelayMs(attemptsMade: number): number {
  const index = Math.min(Math.max(attemptsMade - 1, 0), WEBHOOK_BACKOFF_MS.length - 1);
  return WEBHOOK_BACKOFF_MS[index];
}

export function loanStatusForEvent(type: EventType): LoanStatus {
  switch (type) {
    case "loan.requested":
      return "pending";
    case "loan.approved":
      return "approved";
    case "loan.declined":
      return "declined";
    case "loan.cancelled":
      return "cancelled";
    case "loan.returned":
      return "returned";
  }
}

/** Who needs to act or know about each event. */
export function recipientIdForEvent(
  type: EventType,
  loan: Pick<Doc<"loans">, "lenderId" | "borrowerId">,
): Id<"users"> {
  switch (type) {
    case "loan.requested":
    case "loan.cancelled":
      return loan.lenderId;
    case "loan.approved":
    case "loan.declined":
    case "loan.returned":
      return loan.borrowerId;
  }
}

/**
 * Records a loan event in the transactional outbox and schedules immediate
 * delivery. Call from inside the mutation that changed the loan so the event
 * and the state change commit or roll back together.
 */
export async function enqueueLoanEvent(
  ctx: MutationCtx,
  options: {
    loan: Doc<"loans">;
    toolName: string;
    type: EventType;
    now: number;
  },
): Promise<{ eventId: string; automationEventId: Id<"automationEvents"> }> {
  const { loan, toolName, type, now } = options;
  const recipientId = recipientIdForEvent(type, loan);
  const recipient = await ctx.db.get(recipientId);
  if (!recipient) {
    throw new Error("Loan recipient not found");
  }

  const eventId = crypto.randomUUID();
  const payload = {
    eventId,
    type,
    occurredAt: now,
    loan: {
      id: loan._id,
      status: loanStatusForEvent(type),
      startDate: loan.startDate,
      endDate: loan.endDate,
    },
    tool: { name: toolName },
    recipient: {
      firstName: firstName(recipient.name),
      email: recipient.email,
    },
  };

  const outboxId = await ctx.db.insert("webhookOutbox", {
    eventId,
    loanId: loan._id,
    payload,
    status: "pending",
    attempts: 0,
    nextAttemptAt: now,
  });

  const automationEventId = await ctx.db.insert("automationEvents", {
    loanId: loan._id,
    kind: "request_notification",
    status: "queued",
    idempotencyKey: eventId,
    detail: `${type} queued for delivery`,
    attempt: 0,
    createdAt: now,
  });

  await ctx.scheduler.runAfter(0, internal.automation.deliverWebhook, {
    outboxId,
  });

  return { eventId, automationEventId };
}

/**
 * Inserts an automationEvent once per idempotency key; returns the existing
 * row id and `created: false` when the key was already recorded.
 */
export async function upsertAutomationEvent(
  ctx: MutationCtx,
  input: {
    loanId?: Id<"loans">;
    kind: AutomationKind;
    status: AutomationStatus;
    idempotencyKey: string;
    detail: string;
    attempt: number;
    now: number;
  },
): Promise<{ id: Id<"automationEvents">; created: boolean }> {
  const existing = await ctx.db
    .query("automationEvents")
    .withIndex("by_key", (q) => q.eq("idempotencyKey", input.idempotencyKey))
    .first();
  if (existing) {
    return { id: existing._id, created: false };
  }
  const id = await ctx.db.insert("automationEvents", {
    loanId: input.loanId,
    kind: input.kind,
    status: input.status,
    idempotencyKey: input.idempotencyKey,
    detail: sanitizeDetail(input.detail),
    attempt: input.attempt,
    createdAt: input.now,
  });
  return { id, created: true };
}

export function canRetryWebhook(attempts: number): boolean {
  return attempts < MAX_WEBHOOK_ATTEMPTS;
}
