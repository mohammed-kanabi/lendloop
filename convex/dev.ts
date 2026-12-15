import { ConvexError } from "convex/values";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "./_generated/server";
import { addDays, todayUtc } from "./lib/dates";
import { createLoanRequest } from "./lib/loans";

/**
 * Dev-only helpers for end-to-end verification without a browser.
 * Every function refuses to run unless the Convex deployment has
 * ALLOW_DEV_SEED=true set (remove it right after use).
 * All records created here are marked with the "@lendloop.test" email suffix
 * and E2E-prefixed idempotency keys so cleanup is exact.
 */
const E2E_EMAIL_SUFFIX = "@lendloop.test";
const E2E_KEY_PREFIX = "e2e-";
const E2E_WORKFLOW_KEY_PREFIX = "workflow-error:e2e-";

function assertDevSeedAllowed(): void {
  if (process.env.ALLOW_DEV_SEED !== "true") {
    throw new ConvexError({ code: "DEV_SEED_DISABLED" });
  }
}

async function deleteE2EData(ctx: MutationCtx): Promise<{
  users: number;
  tools: number;
  loans: number;
  automationEvents: number;
  webhookOutbox: number;
}> {
  const users = (await ctx.db.query("users").collect()).filter((user) =>
    user.email.endsWith(E2E_EMAIL_SUFFIX),
  );
  const userIds = new Set(users.map((user) => user._id as string));

  const loans = (await ctx.db.query("loans").collect()).filter(
    (loan) => userIds.has(loan.lenderId) || userIds.has(loan.borrowerId),
  );
  const loanIds = new Set(loans.map((loan) => loan._id as string));

  const tools = (await ctx.db.query("tools").collect()).filter((tool) =>
    userIds.has(tool.ownerId),
  );

  const automationEvents = (await ctx.db.query("automationEvents").collect()).filter(
    (event) =>
      (event.loanId !== undefined && loanIds.has(event.loanId)) ||
      event.idempotencyKey.startsWith(E2E_KEY_PREFIX) ||
      event.idempotencyKey.startsWith(E2E_WORKFLOW_KEY_PREFIX),
  );
  for (const event of automationEvents) {
    await ctx.db.delete(event._id);
  }

  const webhookOutbox = (await ctx.db.query("webhookOutbox").collect()).filter(
    (row) => loanIds.has(row.loanId) || row.eventId.startsWith(E2E_KEY_PREFIX),
  );
  for (const row of webhookOutbox) {
    await ctx.db.delete(row._id);
  }

  for (const loan of loans) await ctx.db.delete(loan._id);
  for (const tool of tools) await ctx.db.delete(tool._id);
  for (const user of users) await ctx.db.delete(user._id);

  return {
    users: users.length,
    tools: tools.length,
    loans: loans.length,
    automationEvents: automationEvents.length,
    webhookOutbox: webhookOutbox.length,
  };
}

/**
 * Replaces any previous E2E data with a fresh fixture:
 * - 2 test users (lender + borrower)
 * - 1 tool owned by the lender
 * - 1 pending loan request created through the same code path as loans.request
 *   (validates, inserts the loan, writes webhookOutbox + automationEvents and
 *   schedules deliverWebhook)
 * - 1 overdue approved loan for the Overdue Reminders workflow
 *
 * Run: npx convex run dev:seedE2E '{}'
 */
export const seedE2E = internalMutation({
  args: {},
  handler: async (ctx) => {
    assertDevSeedAllowed();
    const removed = await deleteE2EData(ctx);

    const now = Date.now();
    const lenderId = await ctx.db.insert("users", {
      tokenIdentifier: "e2e|lender",
      clerkUserId: "e2e_lender",
      name: "E2E Lender",
      email: `e2e-lender${E2E_EMAIL_SUFFIX}`,
      role: "user",
      trustedLender: false,
      createdAt: now,
    });
    const borrowerId = await ctx.db.insert("users", {
      tokenIdentifier: "e2e|borrower",
      clerkUserId: "e2e_borrower",
      name: "E2E Borrower",
      email: `e2e-borrower${E2E_EMAIL_SUFFIX}`,
      role: "user",
      trustedLender: false,
      createdAt: now,
    });
    const toolId = await ctx.db.insert("tools", {
      ownerId: lenderId,
      name: "E2E Cordless Drill",
      category: "power_tools",
      condition: "good",
      description: "Synthetic tool created by internal dev:seedE2E for end-to-end checks.",
      createdAt: now,
      updatedAt: now,
    });

    const tool = await ctx.db.get(toolId);
    const borrower = await ctx.db.get(borrowerId);
    if (!tool || !borrower) {
      throw new Error("E2E seed failed to load inserted records");
    }

    const today = todayUtc(now);
    const loanId = await createLoanRequest(ctx, {
      tool,
      borrower,
      startDate: today,
      endDate: addDays(today, 2),
      now,
    });

    const overdueLoanId = await ctx.db.insert("loans", {
      toolId,
      lenderId,
      borrowerId,
      startDate: addDays(today, -5),
      endDate: addDays(today, -2),
      status: "approved",
      decidedAt: now,
      createdAt: now,
    });

    return {
      removed,
      lenderId,
      borrowerId,
      toolId,
      loanId,
      overdueLoanId,
      today,
    };
  },
});

/** Returns the E2E fixture rows plus related automation/outbox state. */
export const e2eState = internalQuery({
  args: {},
  handler: async (ctx) => {
    assertDevSeedAllowed();
    const users = (await ctx.db.query("users").collect()).filter((user) =>
      user.email.endsWith(E2E_EMAIL_SUFFIX),
    );
    const userIds = new Set(users.map((user) => user._id as string));
    const loans = (await ctx.db.query("loans").collect()).filter(
      (loan) => userIds.has(loan.lenderId) || userIds.has(loan.borrowerId),
    );
    const loanIds = new Set(loans.map((loan) => loan._id as string));

    const outbox = (await ctx.db.query("webhookOutbox").collect()).filter((row) =>
      loanIds.has(row.loanId),
    );
    const events = (await ctx.db.query("automationEvents").collect()).filter(
      (event) =>
        (event.loanId !== undefined && loanIds.has(event.loanId)) ||
        event.idempotencyKey.startsWith(E2E_KEY_PREFIX) ||
        event.idempotencyKey.startsWith(E2E_WORKFLOW_KEY_PREFIX),
    );

    return {
      users: users.map((user) => ({ _id: user._id, name: user.name, email: user.email })),
      loans: loans.map((loan) => ({
        _id: loan._id,
        toolId: loan.toolId,
        status: loan.status,
        startDate: loan.startDate,
        endDate: loan.endDate,
      })),
      outbox: outbox.map((row) => ({
        _id: row._id,
        loanId: row.loanId,
        eventId: row.eventId,
        type: row.payload.type,
        status: row.status,
        attempts: row.attempts,
        nextAttemptAt: row.nextAttemptAt,
        lastError: row.lastError ?? null,
      })),
      events: events.map((event) => ({
        _id: event._id,
        loanId: event.loanId ?? null,
        kind: event.kind,
        status: event.status,
        idempotencyKey: event.idempotencyKey,
        detail: event.detail,
        attempt: event.attempt,
        createdAt: event.createdAt,
      })),
    };
  },
});

/** Deletes all E2E fixture records (users, tools, loans, outbox, events). */
export const cleanupE2E = internalMutation({
  args: {},
  handler: async (ctx) => {
    assertDevSeedAllowed();
    return await deleteE2EData(ctx);
  },
});
