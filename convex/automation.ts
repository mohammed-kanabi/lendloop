import { v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { internal } from "./_generated/api";
import {
  backoffDelayMs,
  canRetryWebhook,
  upsertAutomationEvent,
} from "./lib/automation";
import {
  compareDateStrings,
  daysOverdue,
  todayUtc,
} from "./lib/dates";
import { firstName } from "./lib/display";
import { formatSignatureHeader, signPayload } from "./lib/hmac";
import { sanitizeDetail } from "./lib/sanitize";
import { MAX_WEBHOOK_ATTEMPTS } from "./lib/validators";

const DELIVERY_TIMEOUT_MS = 10_000;

/**
 * Loads an outbox row for the action plus the attempt count of its matching
 * automation event, so delivery results can update the same event row.
 */
export const getOutboxForDelivery = internalQuery({
  args: { outboxId: v.id("webhookOutbox") },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.outboxId);
    if (!row) return null;
    return {
      _id: row._id,
      eventId: row.eventId,
      status: row.status,
      attempts: row.attempts,
      payload: row.payload,
    };
  },
});

export const markOutboxDelivered = internalMutation({
  args: {
    outboxId: v.id("webhookOutbox"),
    attempt: v.number(),
    detail: v.string(),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.outboxId);
    if (!row) return;
    await ctx.db.patch(row._id, {
      status: "delivered",
      attempts: args.attempt,
      lastError: undefined,
    });
    const event = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", row.eventId))
      .first();
    if (event) {
      await ctx.db.patch(event._id, {
        status: "sent",
        attempt: args.attempt,
        detail: sanitizeDetail(args.detail),
      });
    }
  },
});

export const markOutboxAttemptFailed = internalMutation({
  args: {
    outboxId: v.id("webhookOutbox"),
    attempt: v.number(),
    error: v.string(),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.outboxId);
    if (!row) return;
    const now = Date.now();
    const detail = sanitizeDetail(args.error);
    const retryable = canRetryWebhook(args.attempt);

    if (retryable) {
      const delay = backoffDelayMs(args.attempt);
      await ctx.db.patch(row._id, {
        attempts: args.attempt,
        status: "pending",
        nextAttemptAt: now + delay,
        lastError: detail,
      });
      const event = await ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("idempotencyKey", row.eventId))
        .first();
      if (event) {
        await ctx.db.patch(event._id, {
          status: "queued",
          attempt: args.attempt,
          detail: sanitizeDetail(`Retrying delivery: ${detail}`),
        });
      }
      await ctx.scheduler.runAfter(delay, internal.automation.deliverWebhook, {
        outboxId: row._id,
      });
      return;
    }

    await ctx.db.patch(row._id, {
      attempts: args.attempt,
      status: "failed",
      lastError: detail,
    });
    const event = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", row.eventId))
      .first();
    if (event) {
      await ctx.db.patch(event._id, {
        status: "failed",
        attempt: args.attempt,
        detail: sanitizeDetail(
          `Delivery failed after ${args.attempt} attempts: ${detail}`,
        ),
      });
    }
    await upsertAutomationEvent(ctx, {
      loanId: row.loanId,
      kind: "workflow_error",
      status: "failed",
      idempotencyKey: `webhook-error:${row.eventId}`,
      detail: `Outbound webhook failed after ${MAX_WEBHOOK_ATTEMPTS} attempts (${row.payload.type}): ${detail}`,
      attempt: args.attempt,
      now,
    });
  },
});

function buildAbortSignal(): AbortSignal | undefined {
  if (typeof AbortSignal !== "undefined" && "timeout" in AbortSignal) {
    return AbortSignal.timeout(DELIVERY_TIMEOUT_MS);
  }
  return undefined;
}

/**
 * Approved loans whose end date is before today, excluding those already
 * reminded today (an overdue_reminder event with key `<loanId>:<today>` that
 * was successfully delivered).
 */
export const getOverdueLoans = internalQuery({
  args: {},
  handler: async (ctx) => {
    const today = todayUtc();
    const approved = await ctx.db
      .query("loans")
      .withIndex("by_status_endDate", (q) =>
        q.eq("status", "approved").lt("endDate", today),
      )
      .collect();

    const result = [];
    for (const loan of approved) {
      const idempotencyKey = `${loan._id}:${today}`;
      const alreadyReminded = await ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("idempotencyKey", idempotencyKey))
        .first();
      if (alreadyReminded && alreadyReminded.status === "sent") {
        continue;
      }
      const tool = await ctx.db.get(loan.toolId);
      const borrower = await ctx.db.get(loan.borrowerId);
      if (!tool || !borrower) continue;
      result.push({
        loanId: loan._id,
        toolName: tool.name,
        borrowerFirstName: firstName(borrower.name),
        borrowerEmail: borrower.email,
        endDate: loan.endDate,
        daysOverdue: daysOverdue(loan.endDate, today),
        idempotencyKey,
      });
    }
    return result.sort(
      (a, b) =>
        compareDateStrings(a.endDate, b.endDate) ||
        a.loanId.localeCompare(b.loanId),
    );
  },
});

/**
 * Idempotent upsert for overdue reminder outcomes. Existing rows (same
 * idempotency key) are updated in place; duplicates are never inserted.
 */
export const upsertReminderStatus = internalMutation({
  args: {
    idempotencyKey: v.string(),
    loanId: v.id("loans"),
    status: v.union(v.literal("sent"), v.literal("failed")),
    detail: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      return { ok: false as const, duplicate: false as const };
    }
    const now = Date.now();
    const detail = sanitizeDetail(
      args.detail ?? `Overdue reminder ${args.status}`,
    );
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", args.idempotencyKey))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        status: args.status,
        detail,
        attempt: existing.attempt + 1,
      });
      return { ok: true as const, duplicate: true as const };
    }
    await ctx.db.insert("automationEvents", {
      loanId: args.loanId,
      kind: "overdue_reminder",
      status: args.status,
      idempotencyKey: args.idempotencyKey,
      detail,
      attempt: 1,
      createdAt: now,
    });
    return { ok: true as const, duplicate: false as const };
  },
});

export const recordWorkflowError = internalMutation({
  args: {
    idempotencyKey: v.string(),
    workflowName: v.string(),
    executionId: v.string(),
    nodeName: v.string(),
    message: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const detail = sanitizeDetail(
      `${args.workflowName} · ${args.nodeName}: ${args.message}`,
    );
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", args.idempotencyKey))
      .first();
    if (existing) {
      return { ok: true as const, duplicate: true as const };
    }
    await ctx.db.insert("automationEvents", {
      kind: "workflow_error",
      status: "failed",
      idempotencyKey: args.idempotencyKey,
      detail,
      attempt: 1,
      createdAt: now,
    });
    return { ok: true as const, duplicate: false as const };
  },
});

/**
 * Delivers one outbox row to the n8n request-notification webhook.
 * Body is the JSON string; headers carry the timestamp, event id and
 * `sha256=<hex HMAC-SHA256(secret, timestamp + "." + body)>`.
 */
export const deliverWebhook = internalAction({
  args: { outboxId: v.id("webhookOutbox") },
  handler: async (ctx, args) => {
    const row = await ctx.runQuery(internal.automation.getOutboxForDelivery, {
      outboxId: args.outboxId,
    });
    if (!row || row.status === "delivered" || row.status === "failed") {
      return;
    }

    const attempt = row.attempts + 1;
    const fail = async (error: string) => {
      await ctx.runMutation(internal.automation.markOutboxAttemptFailed, {
        outboxId: row._id,
        attempt,
        error,
      });
    };

    const url = process.env.N8N_REQUEST_WEBHOOK_URL;
    const secret = process.env.CONVEX_TO_N8N_SECRET;
    if (!url || !secret) {
      await fail("Missing N8N_REQUEST_WEBHOOK_URL or CONVEX_TO_N8N_SECRET");
      return;
    }

    const body = JSON.stringify(row.payload);
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = await signPayload(secret, timestamp, body);

    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-LendLoop-Timestamp": String(timestamp),
          "X-LendLoop-Signature": formatSignatureHeader(signature),
          "X-LendLoop-Event-Id": row.eventId,
        },
        body,
        signal: buildAbortSignal(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Network error";
      await fail(`Request error: ${message}`);
      return;
    }

    const responseText = await response.text().catch(() => "");
    if (response.ok) {
      await ctx.runMutation(internal.automation.markOutboxDelivered, {
        outboxId: row._id,
        attempt,
        detail: `Delivered (HTTP ${response.status}) for ${row.payload.type}`,
      });
      return;
    }

    const snippet = responseText.slice(0, 120).replace(/\s+/g, " ").trim();
    await fail(
      snippet
        ? `HTTP ${response.status}: ${snippet}`
        : `HTTP ${response.status}`,
    );
  },
});
