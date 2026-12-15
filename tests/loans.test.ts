import { describe, expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import { addDays, todayUtc } from "../convex/lib/dates";
import {
  ALICE,
  BOB,
  CAROL,
  createTest,
  expectConvexErrorCode,
  seedTool,
  signIn,
  userIdFor,
} from "./helpers";

describe("loan request validation", () => {
  test("cannot borrow own tool", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const alice = await signIn(t, ALICE);
    await expectConvexErrorCode(
      alice.mutation(api.loans.request, {
        toolId,
        startDate: todayUtc(),
        endDate: addDays(todayUtc(), 1),
      }),
      "CANNOT_BORROW_OWN_TOOL",
    );
  });

  test("cannot request a removed tool", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const alice = await signIn(t, ALICE);
    const bob = await signIn(t, BOB);
    await alice.mutation(api.tools.remove, { toolId });
    await expectConvexErrorCode(
      bob.mutation(api.loans.request, {
        toolId,
        startDate: todayUtc(),
        endDate: addDays(todayUtc(), 1),
      }),
      "TOOL_UNAVAILABLE",
    );
  });

  test("rejects invalid date ranges", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const bob = await signIn(t, BOB);
    const today = todayUtc();

    await expectConvexErrorCode(
      bob.mutation(api.loans.request, {
        toolId,
        startDate: today,
        endDate: addDays(today, -1),
      }),
      "INVALID_DATE_RANGE",
    );
    await expectConvexErrorCode(
      bob.mutation(api.loans.request, {
        toolId,
        startDate: addDays(today, -1),
        endDate: today,
      }),
      "START_DATE_IN_PAST",
    );
    await expectConvexErrorCode(
      bob.mutation(api.loans.request, {
        toolId,
        startDate: today,
        endDate: addDays(today, 30),
      }),
      "LOAN_TOO_LONG",
    );
    await expectConvexErrorCode(
      bob.mutation(api.loans.request, {
        toolId,
        startDate: "2026-02-30",
        endDate: "2026-03-01",
      }),
      "INVALID_DATES",
    );
  });

  test("allows a 30-day loan and rejects approved date overlap at request time", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const alice = await signIn(t, ALICE);
    const bob = await signIn(t, BOB);
    const carol = await signIn(t, CAROL);
    const today = todayUtc();

    const firstLoanId = await bob.mutation(api.loans.request, {
      toolId,
      startDate: today,
      endDate: addDays(today, 29),
    });
    await alice.mutation(api.loans.approve, { loanId: firstLoanId });

    await expectConvexErrorCode(
      carol.mutation(api.loans.request, {
        toolId,
        startDate: addDays(today, 10),
        endDate: addDays(today, 12),
      }),
      "DATES_UNAVAILABLE",
    );
  });

  test("rejects duplicate overlapping pending request from the same borrower", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const bob = await signIn(t, BOB);
    const today = todayUtc();

    await bob.mutation(api.loans.request, {
      toolId,
      startDate: today,
      endDate: addDays(today, 2),
    });
    await expectConvexErrorCode(
      bob.mutation(api.loans.request, {
        toolId,
        startDate: addDays(today, 1),
        endDate: addDays(today, 3),
      }),
      "DUPLICATE_REQUEST",
    );
  });
});

describe("approval, decline, cancel, return", () => {
  test("approval is rejected if it overlaps an existing approved loan", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const alice = await signIn(t, ALICE);
    await signIn(t, BOB);
    const today = todayUtc();
    const aliceId = await userIdFor(t, ALICE.email);
    const bobId = await userIdFor(t, BOB.email);

    // Seed pending loans directly to exercise the approval-time guard,
    // since the normal request flow already blocks overlapping dates.
    const seededLoanId = await t.run(async (ctx) =>
      ctx.db.insert("loans", {
        toolId,
        lenderId: aliceId,
        borrowerId: bobId,
        startDate: today,
        endDate: addDays(today, 3),
        status: "pending",
        createdAt: Date.now(),
      }),
    );
    await alice.mutation(api.loans.approve, { loanId: seededLoanId });

    const overlappingLoanId = await t.run(async (ctx) =>
      ctx.db.insert("loans", {
        toolId,
        lenderId: aliceId,
        borrowerId: bobId,
        startDate: addDays(today, 2),
        endDate: addDays(today, 5),
        status: "pending",
        createdAt: Date.now(),
      }),
    );

    await expectConvexErrorCode(
      alice.mutation(api.loans.approve, { loanId: overlappingLoanId }),
      "OVERLAPPING_LOAN",
    );
  });

  test("approving a request auto-declines overlapping pending requests", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const alice = await signIn(t, ALICE);
    const bob = await signIn(t, BOB);
    const carol = await signIn(t, CAROL);
    const today = todayUtc();

    const bobLoanId = await bob.mutation(api.loans.request, {
      toolId,
      startDate: today,
      endDate: addDays(today, 3),
    });
    const carolLoanId = await carol.mutation(api.loans.request, {
      toolId,
      startDate: addDays(today, 2),
      endDate: addDays(today, 4),
    });
    const laterLoanId = await carol.mutation(api.loans.request, {
      toolId,
      startDate: addDays(today, 10),
      endDate: addDays(today, 11),
    });

    const result = await alice.mutation(api.loans.approve, {
      loanId: bobLoanId,
    });
    expect(result.autoDeclinedLoanIds).toEqual([carolLoanId]);

    const loans = await t.run(async (ctx) => ({
      bob: await ctx.db.get(bobLoanId),
      carol: await ctx.db.get(carolLoanId),
      later: await ctx.db.get(laterLoanId),
    }));
    expect(loans.bob?.status).toBe("approved");
    expect(loans.carol?.status).toBe("declined");
    expect(loans.later?.status).toBe("pending");
  });

  test("borrower can cancel only their own pending request", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const alice = await signIn(t, ALICE);
    const bob = await signIn(t, BOB);

    const loanId = await bob.mutation(api.loans.request, {
      toolId,
      startDate: todayUtc(),
      endDate: addDays(todayUtc(), 1),
    });
    await bob.mutation(api.loans.cancel, { loanId });
    const loan = await t.run(async (ctx) => ctx.db.get(loanId));
    expect(loan?.status).toBe("cancelled");

    await expectConvexErrorCode(
      bob.mutation(api.loans.cancel, { loanId }),
      "INVALID_STATE",
    );
    await expectConvexErrorCode(
      alice.mutation(api.loans.approve, { loanId }),
      "INVALID_STATE",
    );
  });

  test("lender marks approved loan returned", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const alice = await signIn(t, ALICE);
    const bob = await signIn(t, BOB);

    const loanId = await bob.mutation(api.loans.request, {
      toolId,
      startDate: todayUtc(),
      endDate: addDays(todayUtc(), 1),
    });
    await alice.mutation(api.loans.approve, { loanId });
    await alice.mutation(api.loans.markReturned, { loanId });

    const loan = await t.run(async (ctx) => ctx.db.get(loanId));
    expect(loan?.status).toBe("returned");
    expect(loan?.returnedAt).toBeTypeOf("number");
  });

  test("removing a listing declines pending requests", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const alice = await signIn(t, ALICE);
    const bob = await signIn(t, BOB);

    const loanId = await bob.mutation(api.loans.request, {
      toolId,
      startDate: todayUtc(),
      endDate: addDays(todayUtc(), 1),
    });
    const result = await alice.mutation(api.tools.remove, { toolId });
    expect(result.declinedLoanIds).toEqual([loanId]);
    const loan = await t.run(async (ctx) => ctx.db.get(loanId));
    expect(loan?.status).toBe("declined");
  });
});

describe("public listing projection", () => {
  test("listPublic returns only _id, name and category for active tools", async () => {
    const t = createTest();
    const activeToolId = await seedTool(t, ALICE);
    const removedToolId = await seedTool(t, BOB);
    const bob = await signIn(t, BOB);
    await bob.mutation(api.tools.remove, { toolId: removedToolId });

    const publicTools = await t.query(api.tools.listPublic, {});
    expect(publicTools).toHaveLength(1);
    expect(publicTools[0]).toEqual({
      _id: activeToolId,
      name: "Cordless Drill",
      category: "power_tools",
    });
    expect(Object.keys(publicTools[0]).sort()).toEqual([
      "_id",
      "category",
      "name",
    ]);
  });

  test("listPublic hides tools that are on loan today", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const bob = await signIn(t, BOB);
    const alice = await signIn(t, ALICE);
    const today = todayUtc();
    const loanId = await bob.mutation(api.loans.request, {
      toolId,
      startDate: today,
      endDate: today,
    });
    expect(await t.query(api.tools.listPublic, {})).toHaveLength(1);

    await alice.mutation(api.loans.approve, { loanId });
    expect(await t.query(api.tools.listPublic, {})).toHaveLength(0);

    await alice.mutation(api.loans.markReturned, { loanId });
    expect(await t.query(api.tools.listPublic, {})).toHaveLength(1);
  });
});

describe("browse availability", () => {
  test("tool is on_loan during an approved window and available otherwise", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    const alice = await signIn(t, ALICE);
    const bob = await signIn(t, BOB);
    const today = todayUtc();

    const before = await bob.query(api.tools.listBrowse, {});
    expect(before[0]?.availability).toBe("available");

    const loanId = await bob.mutation(api.loans.request, {
      toolId,
      startDate: today,
      endDate: addDays(today, 2),
    });
    await alice.mutation(api.loans.approve, { loanId });

    const during = await bob.query(api.tools.listBrowse, {});
    expect(during[0]?.availability).toBe("on_loan");
    expect(during[0]?.isOwner).toBe(false);

    const asOwner = await alice.query(api.tools.listBrowse, {});
    expect(asOwner[0]?.isOwner).toBe(true);
  });
});
