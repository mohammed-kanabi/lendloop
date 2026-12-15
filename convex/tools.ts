import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { enqueueLoanEvent } from "./lib/automation";
import { requireToolOwner, requireUser } from "./lib/auth";
import { todayUtc } from "./lib/dates";
import { firstName } from "./lib/display";
import {
  declinePendingLoansForTool,
  getOnLoanToolIds,
} from "./lib/loans";
import {
  categoryValidator,
  conditionValidator,
  MAX_DESCRIPTION_LENGTH,
  MAX_TOOL_NAME_LENGTH,
} from "./lib/validators";

function validateToolInput(name: string, description: string): string {
  const trimmedName = name.trim();
  if (trimmedName.length === 0 || trimmedName.length > MAX_TOOL_NAME_LENGTH) {
    throw new ConvexError({ code: "INVALID_TOOL_NAME" });
  }
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    throw new ConvexError({ code: "DESCRIPTION_TOO_LONG" });
  }
  return trimmedName;
}

/**
 * Public, unauthenticated listing of tools available today (not removed, not on loan).
 * Server-projected to the minimum fields:
 * no owner, no description, no condition, no location.
 */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db.query("tools").collect();
    const onLoanToolIds = await getOnLoanToolIds(ctx, todayUtc());
    return tools
      .filter(
        (tool) => tool.removedAt === undefined && !onLoanToolIds.has(tool._id),
      )
      .map((tool) => ({
        _id: tool._id,
        name: tool.name,
        category: tool.category,
      }));
  },
});

export const listBrowse = query({
  args: { category: v.optional(categoryValidator) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const today = todayUtc();

    const tools = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", args.category!))
          .collect()
      : await ctx.db.query("tools").collect();
    const activeTools = tools.filter((tool) => tool.removedAt === undefined);
    const onLoanToolIds = await getOnLoanToolIds(ctx, today);

    const owners = new Map<
      string,
      { firstName: string; trustedLender: boolean }
    >();
    const result = [];
    for (const tool of activeTools) {
      let owner = owners.get(tool.ownerId);
      if (!owner) {
        const ownerDoc = await ctx.db.get(tool.ownerId);
        owner = {
          firstName: ownerDoc ? firstName(ownerDoc.name) : "Neighbor",
          trustedLender: ownerDoc?.trustedLender ?? false,
        };
        owners.set(tool.ownerId, owner);
      }
      result.push({
        _id: tool._id,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        description: tool.description,
        ownerId: tool.ownerId,
        ownerFirstName: owner.firstName,
        ownerTrustedLender: owner.trustedLender,
        availability: onLoanToolIds.has(tool._id)
          ? ("on_loan" as const)
          : ("available" as const),
        isOwner: tool.ownerId === user._id,
      });
    }
    return result.sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const today = todayUtc();
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .collect();

    const result = [];
    for (const tool of tools) {
      if (tool.removedAt !== undefined) continue;
      const pending = await ctx.db
        .query("loans")
        .withIndex("by_tool_status", (q) =>
          q.eq("toolId", tool._id).eq("status", "pending"),
        )
        .collect();
      const approved = await ctx.db
        .query("loans")
        .withIndex("by_tool_status", (q) =>
          q.eq("toolId", tool._id).eq("status", "approved"),
        )
        .collect();
      const currentLoans = approved.filter(
        (loan) => loan.startDate <= today && today <= loan.endDate,
      );
      const upcomingLoans = approved.filter((loan) => loan.startDate > today);
      const current = currentLoans[0];
      result.push({
        _id: tool._id,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        description: tool.description,
        createdAt: tool.createdAt,
        updatedAt: tool.updatedAt,
        availability: current ? ("on_loan" as const) : ("available" as const),
        pendingCount: pending.length,
        upcomingCount: upcomingLoans.length,
        activeLoan: current
          ? {
              _id: current._id,
              startDate: current.startDate,
              endDate: current.endDate,
            }
          : null,
      });
    }
    return result.sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const name = validateToolInput(args.name, args.description);
    const now = Date.now();
    return await ctx.db.insert("tools", {
      ownerId: user._id,
      name,
      category: args.category,
      condition: args.condition,
      description: args.description.trim(),
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const { tool } = await requireToolOwner(ctx, args.toolId);
    if (tool.removedAt !== undefined) {
      throw new ConvexError({ code: "TOOL_REMOVED" });
    }
    const name = validateToolInput(args.name, args.description);
    await ctx.db.patch(tool._id, {
      name,
      category: args.category,
      condition: args.condition,
      description: args.description.trim(),
      updatedAt: Date.now(),
    });
    return null;
  },
});

export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, args) => {
    const { user, tool } = await requireToolOwner(ctx, args.toolId);
    if (tool.removedAt !== undefined) {
      throw new ConvexError({ code: "TOOL_REMOVED" });
    }
    const now = Date.now();
    await ctx.db.patch(tool._id, {
      removedAt: now,
      removedBy: user._id,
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
