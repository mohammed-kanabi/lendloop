import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

type Ctx = QueryCtx | MutationCtx;

async function loadUserForIdentity(
  ctx: Ctx,
): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_token", (q) =>
      q.eq("tokenIdentifier", identity.tokenIdentifier),
    )
    .unique();
}

/** Current user row, or null when signed out / not yet synced. Never throws. */
export async function getCurrentUserOrNull(
  ctx: Ctx,
): Promise<Doc<"users"> | null> {
  return await loadUserForIdentity(ctx);
}

/** Signed-in user row. Throws UNAUTHENTICATED if not authenticated or not synced. */
export async function requireUser(ctx: Ctx): Promise<Doc<"users">> {
  const user = await loadUserForIdentity(ctx);
  if (!user) {
    throw new ConvexError({ code: "UNAUTHENTICATED" });
  }
  return user;
}

/** Admin only. Role comes from the Convex users table, never from client input. */
export async function requireAdmin(ctx: Ctx): Promise<Doc<"users">> {
  const user = await requireUser(ctx);
  if (user.role !== "admin") {
    throw new ConvexError({ code: "FORBIDDEN" });
  }
  return user;
}

/**
 * Tool owner only. Admins do NOT bypass this: admins may remove listings via
 * admin.removeTool but may never edit someone else's listing.
 */
export async function requireToolOwner(
  ctx: Ctx,
  toolId: Id<"tools">,
): Promise<{ user: Doc<"users">; tool: Doc<"tools"> }> {
  const user = await requireUser(ctx);
  const tool = await ctx.db.get(toolId);
  if (!tool) {
    throw new ConvexError({ code: "NOT_FOUND" });
  }
  if (tool.ownerId !== user._id) {
    throw new ConvexError({ code: "FORBIDDEN" });
  }
  return { user, tool };
}
