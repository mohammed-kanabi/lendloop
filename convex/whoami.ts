import { query } from "./_generated/server";
import { getCurrentUserOrNull } from "./lib/auth";

/**
 * Returns the signed-in Clerk identity (sanitized) plus the Convex-side user
 * role, or null when signed out. Handy for verifying the Clerk <-> Convex auth
 * wiring in the dashboard Logs / Functions view.
 */
export const whoami = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const user = await getCurrentUserOrNull(ctx);
    return {
      subject: identity.subject,
      name: identity.name ?? null,
      email: identity.email ?? null,
      role: user?.role ?? null,
      trustedLender: user?.trustedLender ?? false,
    };
  },
});
