import { ConvexError, v } from "convex/values";
import {
  internalMutation,
  mutation,
  query,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { enqueueLoanEvent } from "./lib/automation";
import { requireAdmin } from "./lib/auth";
import { firstName } from "./lib/display";
import {
  declinePendingLoansForTool,
  getLatestActivity,
} from "./lib/loans";

/**
 * Grants the first admin. Run once with:
 *   npx convex run admin:grantAdmin '{"email":"you@example.com"}'
 * The user must have signed in once so their row exists.
 */
export const grantAdmin = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase();
    if (!email) throw new Error("Email is required");
    const users = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .collect();
    if (users.length === 0) {
      throw new Error(
        `No user with email ${email} has signed in yet. Ask them to sign in once, then retry.`,
      );
    }
    for (const user of users) {
      await ctx.db.patch(user._id, { role: "admin" });
    }
    return { updated: users.length };
  },
});

export const listUsers = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").collect();
    return users
      .map((user) => ({
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        trustedLender: user.trustedLender,
        createdAt: user.createdAt,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trustedLender: v.boolean() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const user = await ctx.db.get(args.userId);
    if (!user) throw new ConvexError({ code: "NOT_FOUND" });
    await ctx.db.patch(user._id, { trustedLender: args.trustedLender });
    return null;
  },
});

export const listTools = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const tools = await ctx.db.query("tools").collect();
    const owners = new Map<string, string>();
    const result = [];
    for (const tool of tools) {
      let ownerName = owners.get(tool.ownerId);
      if (ownerName === undefined) {
        const owner = await ctx.db.get(tool.ownerId);
        ownerName = owner ? firstName(owner.name) : "Neighbor";
        owners.set(tool.ownerId, ownerName);
      }
      result.push({
        _id: tool._id,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        ownerFirstName: ownerName,
        removedAt: tool.removedAt ?? null,
        createdAt: tool.createdAt,
      });
    }
    return result.sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const removeTool = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) throw new ConvexError({ code: "NOT_FOUND" });
    if (tool.removedAt !== undefined) {
      return { declinedLoanIds: [] };
    }
    const now = Date.now();
    await ctx.db.patch(tool._id, {
      removedAt: now,
      removedBy: admin._id,
      updatedAt: now,
    });
    const declined = await declinePendingLoansForTool(ctx, tool._id, now);
    for (const loan of declined) {
      await enqueueLoanEvent(ctx, {
        loan,
        toolName: tool.name,
        type: "loan.declined",
        now,
      });
    }
    return { declinedLoanIds: declined.map((loan) => loan._id) };
  },
});

/** Sends a webhook that gave up after all attempts again, starting a fresh retry cycle. */
export const retryDelivery = mutation({
  args: { outboxId: v.id("webhookOutbox") },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const row = await ctx.db.get(args.outboxId);
    if (!row) throw new ConvexError({ code: "NOT_FOUND" });
    if (row.status !== "failed") {
      throw new ConvexError({ code: "INVALID_STATE" });
    }
    const now = Date.now();
    await ctx.db.patch(row._id, {
      status: "pending",
      attempts: 0,
      nextAttemptAt: now,
      lastError: undefined,
    });
    const event = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", row.eventId))
      .first();
    if (event) {
      await ctx.db.patch(event._id, {
        status: "queued",
        attempt: 0,
        detail: "Retry requested by admin",
      });
    }
    await ctx.scheduler.runAfter(0, internal.automation.deliverWebhook, {
      outboxId: row._id,
    });
    return null;
  },
});

export const listLoans = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const loans = await ctx.db.query("loans").collect();
    const people = new Map<string, string>();
    const loadName = async (id: (typeof loans)[number]["borrowerId"]) => {
      const cached = people.get(id);
      if (cached !== undefined) return cached;
      const person = await ctx.db.get(id);
      const name = person ? firstName(person.name) : "Neighbor";
      people.set(id, name);
      return name;
    };

    const result = [];
    for (const loan of loans) {
      const tool = await ctx.db.get(loan.toolId);
      result.push({
        _id: loan._id,
        toolName: tool?.name ?? "Removed tool",
        borrowerFirstName: await loadName(loan.borrowerId),
        lenderFirstName: await loadName(loan.lenderId),
        startDate: loan.startDate,
        endDate: loan.endDate,
        status: loan.status,
        createdAt: loan.createdAt,
        activity: await getLatestActivity(ctx, loan._id),
      });
    }
    return result.sort((a, b) => b.createdAt - a.createdAt);
  },
});

/** Deletes one failed automation event; other statuses are delivery history and stay. */
export const dismissEvent = mutation({
  args: { eventId: v.id("automationEvents") },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const event = await ctx.db.get(args.eventId);
    if (!event) throw new ConvexError({ code: "NOT_FOUND" });
    if (event.status !== "failed") {
      throw new ConvexError({ code: "INVALID_STATE" });
    }
    await ctx.db.delete(event._id);
    return null;
  },
});

export const automationHealth = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const failedEvents = await ctx.db
      .query("automationEvents")
      .withIndex("by_status_createdAt", (q) => q.eq("status", "failed"))
      .order("desc")
      .take(25);
    const pendingOutbox = await ctx.db
      .query("webhookOutbox")
      .withIndex("by_status_nextAttemptAt", (q) => q.eq("status", "pending"))
      .order("asc")
      .take(25);
    const failedOutbox = await ctx.db
      .query("webhookOutbox")
      .withIndex("by_status_nextAttemptAt", (q) => q.eq("status", "failed"))
      .order("desc")
      .take(25);

    return {
      failedEvents: failedEvents.map((event) => ({
        _id: event._id,
        loanId: event.loanId ?? null,
        kind: event.kind,
        status: event.status,
        idempotencyKey: event.idempotencyKey,
        detail: event.detail,
        attempt: event.attempt,
        createdAt: event.createdAt,
      })),
      outbox: [...pendingOutbox, ...failedOutbox].map((row) => ({
        _id: row._id,
        eventId: row.eventId,
        loanId: row.loanId,
        status: row.status,
        attempts: row.attempts,
        nextAttemptAt: row.nextAttemptAt,
        lastError: row.lastError ?? null,
      })),
    };
  },
});
