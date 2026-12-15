import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { enqueueLoanEvent } from "./lib/automation";
import { requireUser } from "./lib/auth";
import { rangesOverlap } from "./lib/dates";
import { firstName } from "./lib/display";
import {
  findOverlappingLoan,
  getLatestActivity,
  validateLoanDates,
} from "./lib/loans";

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .collect();

    const result = [];
    for (const loan of loans) {
      const tool = await ctx.db.get(loan.toolId);
      const lender = await ctx.db.get(loan.lenderId);
      result.push({
        _id: loan._id,
        toolName: tool?.name ?? "Removed tool",
        toolRemoved: tool?.removedAt !== undefined,
        lenderFirstName: lender ? firstName(lender.name) : "Neighbor",
        startDate: loan.startDate,
        endDate: loan.endDate,
        status: loan.status,
        createdAt: loan.createdAt,
        decidedAt: loan.decidedAt ?? null,
        returnedAt: loan.returnedAt ?? null,
        activity: await getLatestActivity(ctx, loan._id),
      });
    }
    return result.sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const listIncoming = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_lender", (q) => q.eq("lenderId", user._id))
      .collect();

    const result = [];
    for (const loan of loans) {
      const tool = await ctx.db.get(loan.toolId);
      const borrower = await ctx.db.get(loan.borrowerId);
      result.push({
        _id: loan._id,
        toolName: tool?.name ?? "Removed tool",
        toolRemoved: tool?.removedAt !== undefined,
        borrowerFirstName: borrower ? firstName(borrower.name) : "Neighbor",
        startDate: loan.startDate,
        endDate: loan.endDate,
        status: loan.status,
        createdAt: loan.createdAt,
        decidedAt: loan.decidedAt ?? null,
        returnedAt: loan.returnedAt ?? null,
        activity: await getLatestActivity(ctx, loan._id),
      });
    }
    return result.sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const request = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool || tool.removedAt !== undefined) {
      throw new ConvexError({ code: "TOOL_UNAVAILABLE" });
    }
    if (tool.ownerId === user._id) {
      throw new ConvexError({ code: "CANNOT_BORROW_OWN_TOOL" });
    }
    validateLoanDates(args.startDate, args.endDate);

    const approvedOverlap = await findOverlappingLoan(ctx, {
      toolId: tool._id,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "approved",
    });
    if (approvedOverlap) {
      throw new ConvexError({ code: "DATES_UNAVAILABLE" });
    }

    const pending = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", tool._id).eq("status", "pending"),
      )
      .collect();
    const duplicate = pending.some(
      (loan) =>
        loan.borrowerId === user._id &&
        rangesOverlap(loan.startDate, loan.endDate, args.startDate, args.endDate),
    );
    if (duplicate) {
      throw new ConvexError({ code: "DUPLICATE_REQUEST" });
    }

    const now = Date.now();
    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      lenderId: tool.ownerId,
      borrowerId: user._id,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "pending",
      createdAt: now,
    });
    const loan = await ctx.db.get(loanId);
    if (loan) {
      await enqueueLoanEvent(ctx, {
        loan,
        toolName: tool.name,
        type: "loan.requested",
        now,
      });
    }
    return loanId;
  },
});

export const approve = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) throw new ConvexError({ code: "NOT_FOUND" });
    if (loan.lenderId !== user._id) {
      throw new ConvexError({ code: "FORBIDDEN" });
    }
    const tool = await ctx.db.get(loan.toolId);
    if (!tool || tool.removedAt !== undefined) {
      throw new ConvexError({ code: "TOOL_UNAVAILABLE" });
    }
    if (tool.ownerId !== user._id) {
      throw new ConvexError({ code: "FORBIDDEN" });
    }
    if (loan.status !== "pending") {
      throw new ConvexError({ code: "INVALID_STATE" });
    }
    validateLoanDates(loan.startDate, loan.endDate);

    const overlapping = await findOverlappingLoan(ctx, {
      toolId: loan.toolId,
      startDate: loan.startDate,
      endDate: loan.endDate,
      status: "approved",
      excludeLoanId: loan._id,
    });
    if (overlapping) {
      throw new ConvexError({ code: "OVERLAPPING_LOAN" });
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, { status: "approved", decidedAt: now });
    await enqueueLoanEvent(ctx, {
      loan: { ...loan, status: "approved", decidedAt: now },
      toolName: tool.name,
      type: "loan.approved",
      now,
    });

    const pendingOnTool = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", loan.toolId).eq("status", "pending"),
      )
      .collect();
    const autoDeclined = pendingOnTool.filter(
      (other) =>
        other._id !== loan._id &&
        rangesOverlap(other.startDate, other.endDate, loan.startDate, loan.endDate),
    );
    for (const other of autoDeclined) {
      await ctx.db.patch(other._id, { status: "declined", decidedAt: now });
      await enqueueLoanEvent(ctx, {
        loan: { ...other, status: "declined", decidedAt: now },
        toolName: tool.name,
        type: "loan.declined",
        now,
      });
    }

    return {
      loanId: loan._id,
      autoDeclinedLoanIds: autoDeclined.map((other) => other._id),
    };
  },
});

export const decline = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) throw new ConvexError({ code: "NOT_FOUND" });
    if (loan.lenderId !== user._id) {
      throw new ConvexError({ code: "FORBIDDEN" });
    }
    if (loan.status !== "pending") {
      throw new ConvexError({ code: "INVALID_STATE" });
    }
    const tool = await ctx.db.get(loan.toolId);
    const now = Date.now();
    await ctx.db.patch(loan._id, { status: "declined", decidedAt: now });
    await enqueueLoanEvent(ctx, {
      loan: { ...loan, status: "declined", decidedAt: now },
      toolName: tool?.name ?? "Removed tool",
      type: "loan.declined",
      now,
    });
    return null;
  },
});

export const cancel = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) throw new ConvexError({ code: "NOT_FOUND" });
    if (loan.borrowerId !== user._id) {
      throw new ConvexError({ code: "FORBIDDEN" });
    }
    if (loan.status !== "pending") {
      throw new ConvexError({ code: "INVALID_STATE" });
    }
    const tool = await ctx.db.get(loan.toolId);
    const now = Date.now();
    await ctx.db.patch(loan._id, { status: "cancelled", decidedAt: now });
    await enqueueLoanEvent(ctx, {
      loan: { ...loan, status: "cancelled", decidedAt: now },
      toolName: tool?.name ?? "Removed tool",
      type: "loan.cancelled",
      now,
    });
    return null;
  },
});

export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) throw new ConvexError({ code: "NOT_FOUND" });
    if (loan.lenderId !== user._id) {
      throw new ConvexError({ code: "FORBIDDEN" });
    }
    const tool = await ctx.db.get(loan.toolId);
    if (tool && tool.ownerId !== user._id) {
      throw new ConvexError({ code: "FORBIDDEN" });
    }
    if (loan.status !== "approved") {
      throw new ConvexError({ code: "INVALID_STATE" });
    }
    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "returned",
      returnedAt: now,
    });
    await enqueueLoanEvent(ctx, {
      loan: { ...loan, status: "returned", returnedAt: now },
      toolName: tool?.name ?? "Removed tool",
      type: "loan.returned",
      now,
    });
    return null;
  },
});
