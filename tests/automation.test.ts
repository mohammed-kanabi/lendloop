import { describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { addDays, todayUtc } from "../convex/lib/dates";
import {
  ALICE,
  BOB,
  createTest,
  seedTool,
  signIn,
  userIdFor,
} from "./helpers";

describe("webhook outbox", () => {
  test("requesting a loan enqueues a minimal, lender-addressed payload", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    await signIn(t, BOB);
    const bob = await signIn(t, BOB);
    const today = todayUtc();

    const loanId = await bob.mutation(api.loans.request, {
      toolId,
      startDate: today,
      endDate: addDays(today, 2),
    });

    const { outboxRows, events } = await t.run(async (ctx) => ({
      outboxRows: await ctx.db.query("webhookOutbox").collect(),
      events: await ctx.db.query("automationEvents").collect(),
    }));

    expect(outboxRows).toHaveLength(1);
    const row = outboxRows[0]!;
    expect(row.loanId).toBe(loanId);
    expect(row.status).toBe("pending");
    expect(row.attempts).toBe(0);
    expect(Object.keys(row.payload).sort()).toEqual([
      "eventId",
      "loan",
      "occurredAt",
      "recipient",
      "tool",
      "type",
    ]);
    expect(row.payload.type).toBe("loan.requested");
    expect(row.payload.loan).toEqual({
      id: loanId,
      status: "pending",
      startDate: today,
      endDate: addDays(today, 2),
    });
    expect(row.payload.tool).toEqual({ name: "Cordless Drill" });
    // Requested → recipient is the lender (Alice), not the borrower.
    expect(row.payload.recipient).toEqual({
      firstName: "Alice",
      email: ALICE.email,
    });

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      loanId,
      kind: "request_notification",
      status: "queued",
      idempotencyKey: row.eventId,
    });
  });

  test("each status change enqueues an event addressed to the right party", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const alice = await signIn(t, ALICE);
    const bob = await signIn(t, BOB);
    const today = todayUtc();

    const loanId = await bob.mutation(api.loans.request, {
      toolId,
      startDate: today,
      endDate: addDays(today, 1),
    });
    await alice.mutation(api.loans.approve, { loanId });
    await alice.mutation(api.loans.markReturned, { loanId });

    const rows = await t.run(async (ctx) =>
      ctx.db.query("webhookOutbox").collect(),
    );
    expect(rows.map((row) => row.payload.type)).toEqual([
      "loan.requested",
      "loan.approved",
      "loan.returned",
    ]);
    expect(rows[1]!.payload.recipient.email).toBe(BOB.email);
    expect(rows[2]!.payload.recipient.email).toBe(BOB.email);
    expect(new Set(rows.map((row) => row.eventId)).size).toBe(3);
  });

  test("cancellation notifies the lender and auto-declined requests notify their borrower", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const alice = await signIn(t, ALICE);
    const bob = await signIn(t, BOB);
    const carol = await signIn(t, (await import("./helpers")).CAROL);
    const today = todayUtc();

    const cancelId = await bob.mutation(api.loans.request, {
      toolId,
      startDate: today,
      endDate: addDays(today, 1),
    });
    await bob.mutation(api.loans.cancel, { loanId: cancelId });

    const bobLoanId = await bob.mutation(api.loans.request, {
      toolId,
      startDate: today,
      endDate: addDays(today, 3),
    });
    await carol.mutation(api.loans.request, {
      toolId,
      startDate: addDays(today, 2),
      endDate: addDays(today, 4),
    });
    await alice.mutation(api.loans.approve, { loanId: bobLoanId });

    const rows = await t.run(async (ctx) =>
      ctx.db.query("webhookOutbox").collect(),
    );
    const types = rows.map((row) => row.payload.type);
    expect(types).toContain("loan.cancelled");
    expect(types.filter((type) => type === "loan.declined")).toHaveLength(1);

    const cancelled = rows.find((row) => row.payload.type === "loan.cancelled");
    expect(cancelled?.payload.recipient.email).toBe(ALICE.email);
    const declined = rows.find((row) => row.payload.type === "loan.declined");
    expect(declined?.payload.recipient.email).toBe("carol@example.com");
  });
});

describe("overdue reminders", () => {
  async function seedOverdueLoan(t: ReturnType<typeof createTest>, endDate: string) {
    const toolId = await seedTool(t, ALICE);
    const aliceId = await userIdFor(t, ALICE.email);
    const bobId = await userIdFor(t, BOB.email);
    return await t.run(async (ctx) =>
      ctx.db.insert("loans", {
        toolId,
        lenderId: aliceId,
        borrowerId: bobId,
        startDate: addDays(endDate, -2),
        endDate,
        status: "approved",
        decidedAt: Date.now(),
        createdAt: Date.now(),
      }),
    );
  }

  test("getOverdueLoans returns approved loans past endDate with minimal fields", async () => {
    const t = createTest();
    await signIn(t, ALICE);
    await signIn(t, BOB);
    const today = todayUtc();
    const overdueId = await seedOverdueLoan(t, addDays(today, -3));

    const overdue = await t.query(internal.automation.getOverdueLoans, {});
    expect(overdue).toHaveLength(1);
    expect(overdue[0]).toEqual({
      loanId: overdueId,
      toolName: "Cordless Drill",
      borrowerFirstName: "Bob",
      borrowerEmail: BOB.email,
      endDate: addDays(today, -3),
      daysOverdue: 3,
      idempotencyKey: `${overdueId}:${today}`,
    });
  });

  test("upsertReminderStatus is idempotent per idempotency key", async () => {
    const t = createTest();
    await signIn(t, ALICE);
    await signIn(t, BOB);
    const loanId = await seedOverdueLoan(t, addDays(todayUtc(), -1));
    const idempotencyKey = `${loanId}:${todayUtc()}`;

    const first = await t.mutation(internal.automation.upsertReminderStatus, {
      idempotencyKey,
      loanId,
      status: "sent",
      detail: "Reminder delivered to j***@e***.com",
    });
    expect(first).toEqual({ ok: true, duplicate: false });

    const second = await t.mutation(internal.automation.upsertReminderStatus, {
      idempotencyKey,
      loanId,
      status: "sent",
    });
    expect(second).toEqual({ ok: true, duplicate: true });

    const events = await t.run(async (ctx) =>
      ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("idempotencyKey", idempotencyKey))
        .collect(),
    );
    expect(events).toHaveLength(1);
    expect(events[0]?.kind).toBe("overdue_reminder");

    // Once reminded (sent), the loan is excluded from the overdue query.
    const remaining = await t.query(internal.automation.getOverdueLoans, {});
    expect(remaining).toHaveLength(0);
  });
});
