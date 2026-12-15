import { ConvexError } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getCurrentUserOrNull } from "./lib/auth";

/**
 * Upserts the signed-in Clerk user into Convex. Role is always assigned by
 * Convex ("user" on insert) and is never read from client input or Clerk
 * public metadata.
 */
export const store = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new ConvexError({ code: "UNAUTHENTICATED" });
    }

    const email = (identity.email ?? "").trim().toLowerCase();
    const fallbackName = [identity.givenName, identity.familyName]
      .filter((part): part is string => Boolean(part))
      .join(" ")
      .trim();
    const name =
      (identity.name ?? "").trim() ||
      fallbackName ||
      email.split("@")[0] ||
      "Neighbor";
    const clerkUserId = identity.subject;

    const existing = await ctx.db
      .query("users")
      .withIndex("by_token", (q) =>
        q.eq("tokenIdentifier", identity.tokenIdentifier),
      )
      .unique();

    if (existing) {
      if (
        existing.name !== name ||
        existing.email !== email ||
        existing.clerkUserId !== clerkUserId
      ) {
        await ctx.db.patch(existing._id, { name, email, clerkUserId });
      }
      return existing._id;
    }

    return await ctx.db.insert("users", {
      tokenIdentifier: identity.tokenIdentifier,
      clerkUserId,
      name,
      email,
      role: "user",
      trustedLender: false,
      createdAt: Date.now(),
    });
  },
});

export const getMe = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUserOrNull(ctx);
    if (!user) return null;
    return {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      trustedLender: user.trustedLender,
    };
  },
});
