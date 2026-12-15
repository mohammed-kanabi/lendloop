import { describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { addDays, todayUtc } from "../convex/lib/dates";
import {
  ALICE,
  BOB,
  CAROL,
  DANA,
  TOOL_INPUT,
  createTest,
  expectConvexErrorCode,
  seedTool,
  signIn,
} from "./helpers";

describe("authentication and tool ownership", () => {
  test("unauthenticated user cannot create a tool", async () => {
    const t = createTest();
    await expectConvexErrorCode(
      t.mutation(api.tools.create, TOOL_INPUT),
      "UNAUTHENTICATED",
    );
  });

  test("unauthenticated user cannot request a loan", async () => {
    const t = createTest();
    const toolId = await seedTool(t);
    await expectConvexErrorCode(
      t.mutation(api.loans.request, {
        toolId,
        startDate: todayUtc(),
        endDate: addDays(todayUtc(), 1),
      }),
      "UNAUTHENTICATED",
    );
  });

  test("user cannot edit or delete another user's tool", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const bob = await signIn(t, BOB);

    await expectConvexErrorCode(
      bob.mutation(api.tools.update, { toolId, ...TOOL_INPUT, name: "Hijacked" }),
      "FORBIDDEN",
    );
    await expectConvexErrorCode(
      bob.mutation(api.tools.remove, { toolId }),
      "FORBIDDEN",
    );
  });

  test("user cannot approve or decline a request on a tool they do not own", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const bob = await signIn(t, BOB);
    const carol = await signIn(t, CAROL);

    const loanId = await bob.mutation(api.loans.request, {
      toolId,
      startDate: todayUtc(),
      endDate: addDays(todayUtc(), 2),
    });

    await expectConvexErrorCode(
      bob.mutation(api.loans.approve, { loanId }),
      "FORBIDDEN",
    );
    await expectConvexErrorCode(
      carol.mutation(api.loans.decline, { loanId }),
      "FORBIDDEN",
    );
    await expectConvexErrorCode(
      carol.mutation(api.loans.markReturned, { loanId }),
      "FORBIDDEN",
    );
  });

  test("user cannot mark returned on a loan they are not the lender of", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const bob = await signIn(t, BOB);
    const alice = await signIn(t, ALICE);

    const loanId = await bob.mutation(api.loans.request, {
      toolId,
      startDate: todayUtc(),
      endDate: addDays(todayUtc(), 1),
    });
    await alice.mutation(api.loans.approve, { loanId });

    await expectConvexErrorCode(
      bob.mutation(api.loans.markReturned, { loanId }),
      "FORBIDDEN",
    );
  });

  test("borrower cannot cancel someone else's request", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const bob = await signIn(t, BOB);
    const carol = await signIn(t, CAROL);

    const loanId = await bob.mutation(api.loans.request, {
      toolId,
      startDate: todayUtc(),
      endDate: addDays(todayUtc(), 1),
    });
    await expectConvexErrorCode(
      carol.mutation(api.loans.cancel, { loanId }),
      "FORBIDDEN",
    );
  });
});

describe("admin permissions", () => {
  async function setupWithAdmin() {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    await signIn(t, DANA);
    await t.mutation(internal.admin.grantAdmin, { email: DANA.email });
    const admin = await signIn(t, DANA);
    return { t, toolId, admin };
  }

  test("grantAdmin is internal and only grants existing users", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const bob = await signIn(t, BOB);
    await expectConvexErrorCode(
      bob.mutation(api.admin.removeTool, { toolId }),
      "FORBIDDEN",
    );
    await expect(
      t.mutation(internal.admin.grantAdmin, { email: "nobody@example.com" }),
    ).rejects.toThrow(/signed in/i);
  });

  test("admin can remove any listing and the removal is recorded", async () => {
    const { t, toolId, admin } = await setupWithAdmin();
    await admin.mutation(api.admin.removeTool, { toolId });

    const tool = await t.run(async (ctx) => ctx.db.get(toolId));
    expect(tool?.removedAt).toBeTypeOf("number");
    expect(tool?.removedBy).toBeDefined();

    const publicTools = await t.query(api.tools.listPublic, {});
    expect(publicTools).toHaveLength(0);
  });

  test("admin cannot edit another user's tool", async () => {
    const { toolId, admin } = await setupWithAdmin();
    await expectConvexErrorCode(
      admin.mutation(api.tools.update, {
        toolId,
        ...TOOL_INPUT,
        name: "Edited by admin",
      }),
      "FORBIDDEN",
    );
  });

  test("non-admin cannot remove another user's listing or toggle trustedLender", async () => {
    const { t, toolId } = await setupWithAdmin();
    const bob = await signIn(t, BOB);
    const alice = await t.run(async (ctx) =>
      ctx.db
        .query("users")
        .withIndex("by_email", (q) => q.eq("email", ALICE.email))
        .unique(),
    );
    if (!alice) throw new Error("alice missing");

    await expectConvexErrorCode(
      bob.mutation(api.admin.removeTool, { toolId }),
      "FORBIDDEN",
    );
    await expectConvexErrorCode(
      bob.mutation(api.admin.setTrustedLender, {
        userId: alice._id,
        trustedLender: true,
      }),
      "FORBIDDEN",
    );
  });

  test("admin can toggle trustedLender", async () => {
    const { t, admin } = await setupWithAdmin();
    const alice = await t.run(async (ctx) =>
      ctx.db
        .query("users")
        .withIndex("by_email", (q) => q.eq("email", ALICE.email))
        .unique(),
    );
    if (!alice) throw new Error("alice missing");
    await admin.mutation(api.admin.setTrustedLender, {
      userId: alice._id,
      trustedLender: true,
    });
    const updated = await t.run(async (ctx) => ctx.db.get(alice._id));
    expect(updated?.trustedLender).toBe(true);
  });

  test("admin queries reject non-admins", async () => {
    const { t } = await setupWithAdmin();
    const bob = await signIn(t, BOB);
    await expectConvexErrorCode(bob.query(api.admin.listLoans, {}), "FORBIDDEN");
    await expectConvexErrorCode(bob.query(api.admin.listUsers, {}), "FORBIDDEN");
    await expectConvexErrorCode(
      bob.query(api.admin.automationHealth, {}),
      "FORBIDDEN",
    );
  });

  test("admin can retry a failed delivery, and only a failed one", async () => {
    const { t, toolId, admin } = await setupWithAdmin();
    const bob = await signIn(t, BOB);
    const today = todayUtc();
    await bob.mutation(api.loans.request, {
      toolId,
      startDate: today,
      endDate: today,
    });
    const row = await t.run(async (ctx) => ctx.db.query("webhookOutbox").first());
    if (!row) throw new Error("outbox row missing");

    await expectConvexErrorCode(
      admin.mutation(api.admin.retryDelivery, { outboxId: row._id }),
      "INVALID_STATE",
    );
    await t.run(async (ctx) =>
      ctx.db.patch(row._id, { status: "failed", attempts: 5, lastError: "HTTP 502" }),
    );
    await admin.mutation(api.admin.retryDelivery, { outboxId: row._id });

    const retried = await t.run(async (ctx) => ctx.db.get(row._id));
    expect(retried).toMatchObject({ status: "pending", attempts: 0 });
    expect(retried?.lastError).toBeUndefined();
  });

  test("only admins can dismiss, and only failed events", async () => {
    const { t, admin } = await setupWithAdmin();
    const [failedId, sentId] = await t.run(async (ctx) => {
      const base = { detail: "x", attempt: 1, createdAt: Date.now() };
      return [
        await ctx.db.insert("automationEvents", {
          ...base,
          kind: "workflow_error",
          status: "failed",
          idempotencyKey: "workflow-error:test",
        }),
        await ctx.db.insert("automationEvents", {
          ...base,
          kind: "request_notification",
          status: "sent",
          idempotencyKey: "sent-event",
        }),
      ];
    });
    const bob = await signIn(t, BOB);

    await expectConvexErrorCode(
      bob.mutation(api.admin.dismissEvent, { eventId: failedId }),
      "FORBIDDEN",
    );
    await expectConvexErrorCode(
      admin.mutation(api.admin.dismissEvent, { eventId: sentId }),
      "INVALID_STATE",
    );
    await admin.mutation(api.admin.dismissEvent, { eventId: failedId });

    const health = await admin.query(api.admin.automationHealth, {});
    expect(health.failedEvents).toHaveLength(0);
    expect(await t.run(async (ctx) => ctx.db.get(sentId))).not.toBeNull();
  });
});
