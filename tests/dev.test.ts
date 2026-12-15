import { afterEach, describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import {
  ALICE,
  createTest,
  expectConvexErrorCode,
  seedTool,
  signIn,
} from "./helpers";

const originalFlag = process.env.ALLOW_DEV_SEED;

afterEach(() => {
  if (originalFlag === undefined) delete process.env.ALLOW_DEV_SEED;
  else process.env.ALLOW_DEV_SEED = originalFlag;
});

describe("dev seed helpers", () => {
  test("refuse to run unless ALLOW_DEV_SEED=true", async () => {
    delete process.env.ALLOW_DEV_SEED;
    const t = createTest();
    await expectConvexErrorCode(
      t.mutation(internal.dev.seedE2E, {}),
      "DEV_SEED_DISABLED",
    );
    await expectConvexErrorCode(
      t.query(internal.dev.e2eState, {}),
      "DEV_SEED_DISABLED",
    );
    await expectConvexErrorCode(
      t.mutation(internal.dev.cleanupE2E, {}),
      "DEV_SEED_DISABLED",
    );
  });

  test("seedE2E creates fixture and enqueues the outbox through the shared request path", async () => {
    process.env.ALLOW_DEV_SEED = "true";
    const t = createTest();
    const seeded = await t.mutation(internal.dev.seedE2E, {});

    const state = await t.query(internal.dev.e2eState, {});
    expect(state.users).toHaveLength(2);
    expect(state.loans).toHaveLength(2);
    const pending = state.loans.find((loan) => loan._id === seeded.loanId);
    expect(pending?.status).toBe("pending");
    expect(state.outbox).toHaveLength(1);
    expect(state.outbox[0]).toMatchObject({
      loanId: seeded.loanId,
      type: "loan.requested",
      status: "pending",
      attempts: 0,
    });
    expect(state.events).toHaveLength(1);
    expect(state.events[0]).toMatchObject({
      loanId: seeded.loanId,
      kind: "request_notification",
      status: "queued",
    });
    const overdue = state.loans.find((loan) => loan._id === seeded.overdueLoanId);
    expect(overdue?.status).toBe("approved");
    expect(overdue && overdue.endDate < seeded.today).toBe(true);
  });

  test("seedE2E replaces prior E2E data on re-run", async () => {
    process.env.ALLOW_DEV_SEED = "true";
    const t = createTest();
    const first = await t.mutation(internal.dev.seedE2E, {});
    const second = await t.mutation(internal.dev.seedE2E, {});
    expect(second.removed.users).toBe(2);
    expect(second.loanId).not.toBe(first.loanId);

    const state = await t.query(internal.dev.e2eState, {});
    expect(state.users).toHaveLength(2);
    expect(state.loans).toHaveLength(2);
    expect(state.outbox).toHaveLength(1);
  });

  test("cleanupE2E removes E2E records but leaves real data intact", async () => {
    process.env.ALLOW_DEV_SEED = "true";
    const t = createTest();
    const alice = await signIn(t, ALICE);
    const realToolId = await seedTool(t, ALICE);
    await t.mutation(internal.dev.seedE2E, {});

    const removed = await t.mutation(internal.dev.cleanupE2E, {});
    expect(removed.users).toBe(2);
    expect(removed.loans).toBe(2);
    expect(removed.webhookOutbox).toBe(1);

    const state = await t.query(internal.dev.e2eState, {});
    expect(state.users).toHaveLength(0);
    expect(state.loans).toHaveLength(0);
    expect(state.outbox).toHaveLength(0);
    expect(state.events).toHaveLength(0);

    // Real data untouched
    const me = await alice.query(api.users.getMe, {});
    expect(me?.email).toBe(ALICE.email);
    const publicTools = await t.query(api.tools.listPublic, {});
    expect(publicTools.map((tool) => tool._id)).toEqual([realToolId]);
  });
});
