import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import { addDays, todayUtc } from "../convex/lib/dates";
import { formatSignatureHeader, signPayload } from "../convex/lib/hmac";
import {
  ALICE,
  BOB,
  createTest,
  expectConvexErrorCode,
  seedTool,
  signIn,
  userIdFor,
} from "./helpers";

const SECRET = "test-n8n-to-convex-secret";

function previousSecret(): string | undefined {
  return process.env.N8N_TO_CONVEX_SECRET;
}

beforeAll(() => {
  process.env.N8N_TO_CONVEX_SECRET = SECRET;
});

afterAll(() => {
  const previous = previousSecret();
  if (previous === undefined) delete process.env.N8N_TO_CONVEX_SECRET;
  else process.env.N8N_TO_CONVEX_SECRET = previous;
});

async function signedHeaders(
  signedContent: string,
  timestamp = Math.floor(Date.now() / 1000),
) {
  const signature = await signPayload(SECRET, timestamp, signedContent);
  return {
    "X-LendLoop-Timestamp": String(timestamp),
    "X-LendLoop-Signature": formatSignatureHeader(signature),
  };
}

describe("HTTP endpoint authentication", () => {
  test("rejects requests without a valid signature", async () => {
    const t = createTest();
    const response = await t.fetch("/n8n/overdue-loans");
    expect(response.status).toBe(401);
    expect(await response.text()).not.toContain("error");
  });

  test("rejects a stale timestamp", async () => {
    const t = createTest();
    const pathAndQuery = "/n8n/overdue-loans";
    const stale = Math.floor(Date.now() / 1000) - 400;
    const response = await t.fetch(pathAndQuery, {
      headers: await signedHeaders(pathAndQuery, stale),
    });
    expect(response.status).toBe(401);
  });

  test("rejects a tampered body on POST", async () => {
    const t = createTest();
    const originalBody = JSON.stringify({
      workflowName: "wf",
      executionId: "1",
      nodeName: "node",
      message: "original",
    });
    const headers = await signedHeaders(originalBody);
    const response = await t.fetch("/n8n/workflow-error", {
      method: "POST",
      headers,
      body: JSON.stringify({
        workflowName: "wf",
        executionId: "1",
        nodeName: "node",
        message: "tampered",
      }),
    });
    expect(response.status).toBe(401);
  });
});

describe("GET /n8n/overdue-loans", () => {
  test("returns overdue loans signed and excludes reminded ones", async () => {
    const t = createTest();
    const toolId = await seedTool(t, ALICE);
    await signIn(t, BOB);
    const aliceId = await userIdFor(t, ALICE.email);
    const bobId = await userIdFor(t, BOB.email);
    const endDate = addDays(todayUtc(), -2);

    const loanId = await t.run(async (ctx) =>
      ctx.db.insert("loans", {
        toolId,
        lenderId: aliceId,
        borrowerId: bobId,
        startDate: addDays(endDate, -1),
        endDate,
        status: "approved",
        createdAt: Date.now(),
      }),
    );

    const pathAndQuery = "/n8n/overdue-loans";
    const response = await t.fetch(pathAndQuery, {
      headers: await signedHeaders(pathAndQuery),
    });
    expect(response.status).toBe(200);
    const loans = await response.json();
    expect(loans).toEqual([
      {
        loanId,
        toolName: "Cordless Drill",
        borrowerFirstName: "Bob",
        borrowerEmail: BOB.email,
        endDate,
        daysOverdue: 2,
        idempotencyKey: `${loanId}:${todayUtc()}`,
      },
    ]);
  });
});

describe("POST /n8n/reminder-status", () => {
  test("stores a reminder once and reports duplicates", async () => {
    const t = createTest();
    await signIn(t, ALICE);
    const toolId = await seedTool(t, ALICE);
    const bob = await signIn(t, BOB);
    const loanId = await bob.mutation(api.loans.request, {
      toolId,
      startDate: todayUtc(),
      endDate: addDays(todayUtc(), 1),
    });
    const idempotencyKey = `${loanId}:${todayUtc()}`;

    const payload = JSON.stringify({
      idempotencyKey,
      loanId,
      status: "sent",
      detail: "Reminder sent to j***@e***.com",
    });

    const send = async () =>
      await t.fetch("/n8n/reminder-status", {
        method: "POST",
        headers: await signedHeaders(payload),
        body: payload,
      });

    const first = await send();
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ ok: true, duplicate: false });

    const second = await send();
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ ok: true, duplicate: true });

    const events = await t.run(async (ctx) =>
      ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("idempotencyKey", idempotencyKey))
        .collect(),
    );
    expect(events).toHaveLength(1);
    expect(events[0]?.kind).toBe("overdue_reminder");
    expect(events[0]?.status).toBe("sent");
  });

  test("rejects unknown fields with 400", async () => {
    const t = createTest();
    await signIn(t, ALICE);
    const toolId = await seedTool(t, ALICE);
    const bob = await signIn(t, BOB);
    const loanId = await bob.mutation(api.loans.request, {
      toolId,
      startDate: todayUtc(),
      endDate: addDays(todayUtc(), 1),
    });
    const payload = JSON.stringify({
      idempotencyKey: `${loanId}:${todayUtc()}`,
      loanId,
      status: "sent",
      extraField: "nope",
    });
    const response = await t.fetch("/n8n/reminder-status", {
      method: "POST",
      headers: await signedHeaders(payload),
      body: payload,
    });
    expect(response.status).toBe(400);
  });
});

describe("POST /n8n/workflow-error", () => {
  test("stores a sanitized workflow_error event", async () => {
    const t = createTest();
    const payload = JSON.stringify({
      workflowName: "LendLoop · Overdue Reminders",
      executionId: "exec-42",
      nodeName: "Send reminder",
      message: "Delivery failed for jane@example.com",
    });
    const response = await t.fetch("/n8n/workflow-error", {
      method: "POST",
      headers: await signedHeaders(payload),
      body: payload,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, duplicate: false });

    const events = await t.run(async (ctx) =>
      ctx.db.query("automationEvents").collect(),
    );
    expect(events).toHaveLength(1);
    expect(events[0]?.kind).toBe("workflow_error");
    expect(events[0]?.status).toBe("failed");
    expect(events[0]?.detail).not.toContain("jane@example.com");
    expect(events[0]?.detail).toContain("[redacted-email]");
  });
});

describe("HTTP error mapping", () => {
  test("malformed loanId fails cleanly with 400", async () => {
    const t = createTest();
    const payload = JSON.stringify({
      idempotencyKey: "k",
      loanId: "not-a-loan-id",
      status: "sent",
    });
    const response = await t.fetch("/n8n/reminder-status", {
      method: "POST",
      headers: await signedHeaders(payload),
      body: payload,
    });
    expect(response.status).toBe(400);
  });

  test("Convex helpers still enforce auth when callers skip the UI", async () => {
    const t = createTest();
    await expectConvexErrorCode(t.query(api.tools.listBrowse, {}), "UNAUTHENTICATED");
  });
});
